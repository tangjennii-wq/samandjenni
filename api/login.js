// Gate: passphrase + guest allowlist.
//
// The allowlist lives in Supabase, never in this repo (the repo is public).
// We call a security-definer function that answers a bare true/false — it can
// tell us "yes, that's a guest" without ever handing over the guest list.
//
// sj_guest = the guest's normalised full name, last name or email (readable by
//            page JS). Its presence is what middleware.js treats as "signed
//            in"; its value drives the tier lookup and prefills the RSVP.
// There is no shared passphrase any more — being on the list IS the key.

const SB_URL = 'https://aybkcrmbdvuxenljqkab.supabase.co';
const SB_KEY = 'sb_publishable_RzS1uAPwarXf0b7S-uB-1w_4fHKWgIX';

// key -> is this person on the list?
// Returns true on an infrastructure failure: a Supabase outage should never
// lock every guest out of the site. A clean "false" is still a hard no.
async function rpc(fn, key) {
  const r = await fetch(SB_URL + '/rest/v1/rpc/' + fn, {
    method: 'POST',
    headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY,
               'Content-Type': 'application/json' },
    body: JSON.stringify({ p_key: key }),
  });
  if (!r.ok) throw new Error(fn + ' ' + r.status);
  return r.json();
}

// Is this a guest, and which tier are they?
// Returns tier 4 when the lookup succeeds but the key has no tier (an
// ambiguous shared surname) — they see the wedding and nothing else.
async function lookUp(key) {
  // `ambiguous` is the important addition: a shared surname such as "lee" or
  // "tang" is on the list but carries no tier, because several households
  // answer to it. Collapsing that to 3 (which `Number(null) || 3` does) hides
  // the distinction, and a tier-1 guest who typed only their surname quietly
  // lost the Thursday dinner, the rehearsal and the brunch.
  const settle = (allowed, tier) => ({
    allowed: allowed === true,
    tier: Number(tier) || 4,   // 4, not 3: least permissive, see below
    ambiguous: allowed === true && (tier === null || tier === undefined),
    degraded: false,
  });
  try {
    const [allowed, tier] = await Promise.all([rpc('guest_allowed', key), rpc('guest_tier', key)]);
    return settle(allowed, tier);
  } catch (e) {
    // One retry — a single blip shouldn't lock a guest out.
    try {
      const [allowed, tier] = await Promise.all([rpc('guest_allowed', key), rpc('guest_tier', key)]);
      return settle(allowed, tier);
    } catch (e2) {
      // Still down: let them in, but at the LEAST PERMISSIVE tier, so an outage
      // never exposes a private event. This said 3 until 22 Aug 2026, which meant
      // a Supabase outage handed every guest -- including Saturday-only ones --
      // the Friday welcome party and Chinese Tuxedo's address. 4 is wedding-only,
      // which is the correct thing to fail to. Never ask for a first name on a
      // failure — we cannot tell whether it would help.
      return { allowed: true, tier: 4, ambiguous: false, degraded: true };
    }
  }
}

/* Call a Postgres function with named arguments. rpc() above only ever sends
   {p_key}; household_for takes two. */
async function rpcArgs(fn, args) {
  const r = await fetch(SB_URL + '/rest/v1/rpc/' + fn, {
    method: 'POST',
    headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY,
               'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!r.ok) throw new Error(fn + ' ' + r.status);
  return r.json();
}

export default async function handler(req, res) {
  /* ── Signing in by invitation link: /api/login?k=TOKEN ──────────────────
     The token identifies the household on its own, so there is nothing to
     type and nothing to get wrong — and, unlike an email, knowing somebody
     else's does not help you, because we never publish them.

     It sets a third cookie, sj_tok. That is what the RSVP form presents when
     it files a reply, and what lets the database work out whose reply it is
     rather than believing the browser. Email sign-in stays exactly as it was,
     so the five households with no email, and anyone who mislays their link,
     are never stranded. */
  const tokMatch = (req.url || '').match(/[?&]k=([^&]+)/);
  if (tokMatch) {
    const tok = decodeURIComponent(tokMatch[1]).trim();
    // A token is 12 url-safe characters. Anything else is not worth a lookup.
    if (/^[A-Za-z0-9_-]{8,64}$/.test(tok)) {
      try {
        const rows = await rpcArgs('household_for', { p_token: tok, p_email: null });
        const hh = Array.isArray(rows) ? rows[0] : rows;
        if (hh && hh.hid) {
          const maxAgeTok = 60 * 60 * 24 * 400;
          res.setHeader('Set-Cookie', [
            `sj_guest=${encodeURIComponent(hh.hid)}; Path=/; Max-Age=${maxAgeTok}; SameSite=Lax; Secure`,
            `sj_tier=${hh.tier}; Path=/; Max-Age=${maxAgeTok}; SameSite=Lax; Secure`,
            /* Deliberately NOT HttpOnly: the RSVP form reads this from
               document.cookie and sends it to submit_rsvp(). Making it
               HttpOnly would mean routing every reply through a server
               endpoint holding a service-role key — which is the stronger
               design, and the one to move to if this ever guards anything
               beyond a wedding. Here the token is a capability for one
               household and grants nothing else. */
            `sj_tok=${encodeURIComponent(tok)}; Path=/; Max-Age=${maxAgeTok}; SameSite=Lax; Secure`,
          ]);
          res.writeHead(302, { Location: '/' });
          return res.end();
        }
      } catch (e) { /* fall through to the ordinary gate */ }
    }
    res.writeHead(302, { Location: '/gate?e=link' });
    return res.end();
  }

  // Every bounce back to the gate keeps ?next=, so a typo doesn't cost the
  // guest the page they were heading for. Allow-listed, as below.
  const NEXT_OK = new Set(['weekend','recommendations','travel','faq','rsvp','over-under','stay']);
  const nm = (req.url || '').match(/[?&]next=([^&]*)/);
  const nwant = nm ? decodeURIComponent(nm[1]).replace(/\.html$/, '') : '';
  const gate = (q) => '/gate?' + q + (NEXT_OK.has(nwant) ? '&next=' + nwant : '');

  let lastname = '';
  if (req.method === 'POST') {
    const body = req.body || {};
    if (typeof body === 'string') {
      const p = new URLSearchParams(body);
      lastname = p.get('lastname') || [p.get('first'), p.get('last')].filter(Boolean).join(' ');
    } else {
      lastname = body.lastname || [body.first, body.last].filter(Boolean).join(' ');
    }
  }

  const ln = String(lastname).trim().toLowerCase();

  if (!ln) {
    res.writeHead(302, { Location: gate('e=name') });
    return res.end();
  }

  // Two shapes of key, normalised the same way they were written to Supabase.
  // Emails keep their @ and dots; names are stripped to plain lowercase letters
  // so "Dr. Eric Tang", "eric  tang" and "ERIC TANG" all land on "eric tang".
  const asName = (v) => v
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')   // é -> e
    .toLowerCase()
    .replace(/\b(dr|mr|mrs|ms|prof|rev)\.?\s+/g, ' ')   // drop titles
    .replace(/[^a-z' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // An email may be typed as "First Last <a@b.com>" or with stray punctuation.
  const email = (ln.match(/[^\s<>,;]+@[^\s<>,;]+/) || [])[0];

  /* Name or email, Dec 2026.
     The printed invitation carries one QR code for everybody, so guests type
     their first and last name; an email works in the same box.

     Names are matched inside Postgres by guest_find(), against
     wedding_guest_names (every spelling we hold, each pointing at a
     household). It forgives case, accents, titles, nicknames (Alex/Alexander),
     word order, "La Borde"/"Laborde" and a slipped letter, and answers with
     the household's tier, so a couple always sees the same events whichever
     of them signs in. It never returns anyone else's name or email.

     A bare surname is not enough: "lee" and "tang" are ten and six people,
     and a surname is easy to guess. */
  let matched, tier, degraded = false;

  if (email) {
    matched = email.replace(/[.,;]+$/, '');
    const r = await lookUp(matched);
    if (!r.allowed) {
      res.writeHead(302, { Location: gate('e=nomail') });
      return res.end();
    }
    tier = r.tier; degraded = r.degraded;
  } else {
    const typed = asName(ln);
    if (!typed.includes(' ')) {
      res.writeHead(302, { Location: gate('e=name') });
      return res.end();
    }
    let rows;
    try {
      rows = await rpcArgs('guest_find', { p_name: typed });
    } catch (e) {
      try { rows = await rpcArgs('guest_find', { p_name: typed }); }
      catch (e2) {
        // Unlike the email path, an outage does NOT let a name in: anyone can
        // type a name, so failing open would open the site to everyone.
        console.error('[login] guest_find failed:', String((e2 && e2.message) || e2));
        res.writeHead(302, { Location: gate('e=down') });
        return res.end();
      }
    }
    const hit = Array.isArray(rows) ? rows[0] : rows;
    const t = hit && Number(hit.tier);
    if (!hit || !hit.key || !(t >= 1 && t <= 6)) {
      res.writeHead(302, { Location: gate('e=list') });
      return res.end();
    }
    matched = hit.key; tier = t;
  }

  const maxAge = 60 * 60 * 24 * 400;
  /* No token cookie is issued on the email path, deliberately.
     Handing the browser a token here would require a function that turns an
     email into that household's token — and this server authenticates to
     Supabase with the same publishable key the browser holds, so any function
     it can call, an attacker can call too. That would turn "knows an invited
     email" into "can harvest that household's permanent link", which is worse
     than the gap it was meant to close.
     Instead /api/rsvp resolves the household from this cookie server-side on
     every submission. The browser never supplies guest_key or tier. */
  res.setHeader('Set-Cookie', [
    `sj_guest=${encodeURIComponent(matched)}; Path=/; Max-Age=${maxAge}; SameSite=Lax; Secure`,
    `sj_tier=${tier}; Path=/; Max-Age=${maxAge}; SameSite=Lax; Secure`,
    /* Expire any token left by a previous occupant of this browser. /api/rsvp
       prefers sj_tok over sj_guest, so without this an email sign-in on a
       device that once opened someone else's invitation link would file the
       reply under that household. Signing in is the right moment to say who
       this browser is now. */
    `sj_tok=; Path=/; Max-Age=0; SameSite=Lax; Secure`,
  ]);
  // Send them back where they were headed. This only understood next=rsvp
  // before, which was fine when /rsvp was the only gated page — now that every
  // page but the home page is gated, a guest who clicked "hotels" would have
  // been dumped on the home page instead.
  //
  // Allow-list rather than pattern-match: `next` comes off the query string,
  // and echoing an arbitrary value into a Location header is an open redirect.
  const NEXT_ALLOWED = new Set(['index','weekend','recommendations','travel','faq',
                                'rsvp','over-under','stay']);
  const m = (req.url || '').match(/[?&]next=([^&]*)/);
  const want = m ? decodeURIComponent(m[1]).replace(/\.html$/, '') : '';
  let next = (want && want !== 'index' && NEXT_ALLOWED.has(want)) ? '/' + want + '.html' : '/';
  if (next === '/rsvp.html') next = '/';   // the RSVP is a sheet over the home page now

  /* Ask here, not in the browser.
     account.js used to decide whether to show the details panel by making two
     Supabase calls after the page had already painted — so a first-time guest
     watched the home page and the hero film load, and the panel appeared a
     beat later, on top. It read as a glitch.
     We are already talking to Supabase on this request, so one more call costs
     nothing and lets the client open the panel on the very first frame.
     Failure is silent: no flag, and account.js falls back to its own lookup. */
  /* RSVP first. Signing in with nowhere particular to go lands on the RSVP
     until someone in the household has replied (under any of its names or
     emails -- household_rsvped answers a bare true/false); the thank-you
     screen then sends them on to the home page. A lookup failure falls back
     to the home page: never trap a guest on a form because a check blipped.
     The details panel is skipped on this path -- the RSVP's own thank-you
     chain leads to it, and two sheets at once is a wall. */
  /* A household that HAS replied is asked once, on its first sign-in after
     replying, whether anything has changed (/rsvp.html?revisit=1 shows
     "change my RSVP" / "no changes"). sj_asked remembers that this guest was
     asked on this device, so later sign-ins go straight to the home page. */
  let toRsvp = false;
  let asked = null;
  if (next === '/') {
    let replied = null;
    try { replied = await rpc('household_rsvped', matched); } catch (e) {}
    if (replied === false) { toRsvp = true; next = '/?rsvp=1'; }
    else if (replied === true) {
      const had = ((req.headers && req.headers.cookie) || '').match(/(?:^|;\s*)sj_asked=([^;]*)/);
      if (!had || decodeURIComponent(had[1]) !== matched) {
        toRsvp = true; next = '/?revisit=1'; asked = matched;
      }
    }
  }

  if (!toRsvp) try {
    const detailed = await rpc('guest_detailed', matched);
    if (detailed !== true) next += (next.includes('?') ? '&' : '?') + 'details=1';
  } catch (e) { /* leave it to the client */ }

  if (asked) {
    res.setHeader('Set-Cookie', [].concat(res.getHeader('Set-Cookie') || [],
      `sj_asked=${encodeURIComponent(asked)}; Path=/; Max-Age=${maxAge}; SameSite=Lax; Secure`));
  }
  res.writeHead(302, { Location: next });
  return res.end();
}
