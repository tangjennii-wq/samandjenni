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

  /* Email only.
     Surname keys were the weak point: "lee" and "tang" are guessable by
     anyone, and a correct guess handed over the weekend's addresses and times.
     Full names are little better if you know who was invited. Everyone we
     have written to has an email, so that is now the key.

     EMAIL_ONLY = false restores name and surname sign-in. Nothing was deleted
     from the database; those keys still exist and still carry their tiers, so
     this is a one-word revert. Eight households have no email on file and
     cannot sign in while this is true -- they text us and we add one. */
  /* Dec 2026: back to names. The invitation carries a QR code that opens the
     site, and guests sign in with their first and last name. Every household
     has full-name keys in wedding_guest_names and no name is shared between
     households, so a full name lands on exactly one invitation. Bare surnames
     are refused below rather than looked up. Email still works if typed. */
  const EMAIL_ONLY = false;
  if (EMAIL_ONLY && !email) {
    res.writeHead(302, { Location: gate('e=email') });
    return res.end();
  }

  const key = email ? email.replace(/[.,;]+$/, '') : asName(ln);
  // A name needs a first AND a last. A lone surname is guessable and shared.
  if (!email && key && !key.includes(' ')) {
    res.writeHead(302, { Location: gate('e=name') });
    return res.end();
  }
  if (!key) {
    res.writeHead(302, { Location: gate('e=name') });
    return res.end();
  }

  // Try the name as typed, then fall back to the last word alone — someone who
  // types a full name we only hold a surname for still gets in.
  let { allowed, tier, ambiguous, degraded } = await lookUp(key);
  let matched = key;
  // Surname fallback off: with first + last required, falling back to the
  // surname alone would let "Anyone Tang" in. Flip to true to restore it.
  const SURNAME_FALLBACK = false;
  if (SURNAME_FALLBACK && !allowed && !email && key.includes(' ')) {
    // apostrophes are stripped from stored surnames ("obrien", not "o'brien"),
    // so strip them here too or O'Brien never matches the fallback
    const surname = key.split(' ').pop().replace(/'/g, '');
    const alt = await lookUp(surname);
    if (alt.allowed) {
      allowed = true; tier = alt.tier; degraded = alt.degraded; matched = surname;
      // They gave a full name and we only hold the surname. Do NOT ask for a
      // first name here — they already gave one, and asking again would loop.
      ambiguous = false;
    }
  }
  // "Tang Alan" / "Tang, Alan": two words the wrong way round.
  if (!allowed && !email && key.split(' ').length === 2) {
    const flipped = key.split(' ').reverse().join(' ');
    const alt = await lookUp(flipped);
    if (alt.allowed && !alt.degraded) {
      allowed = true; tier = alt.tier; ambiguous = alt.ambiguous; degraded = false; matched = flipped;
    }
  }
  if (!allowed) {
    res.writeHead(302, { Location: gate(email ? 'e=nomail' : 'e=list') });
    return res.end();
  }

  /* ── one bare surname, several people ───────────────────────────────────
     "tang" is six people and "lee" is ten. Signing them in at the fallback
     tier is a silent downgrade: Jenni typing her own surname was shown two
     events instead of five, and nothing on screen explained why.

     So ask for the first name instead — once. `retry=1` comes back on the
     second attempt and lets them through at the fallback tier, so a guest we
     genuinely only hold a surname for can never be locked in a loop.

     The surname is echoed into the query string so the gate can name it in
     the prompt. It is matched against /^[a-z' ]{1,40}$/ before being sent and
     re-checked on arrival: it originates from user input, and reflecting that
     into a page unchecked is how you get an injection. */
  const retried = /[?&]retry=1/.test(req.url || '');
  if (ambiguous && !email && !key.includes(' ') && !retried) {
    const safe = /^[a-z' ]{1,40}$/.test(key) ? encodeURIComponent(key) : '';
    res.writeHead(302, { Location: gate('e=first' + (safe ? '&s=' + safe : '')) });
    return res.end();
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
