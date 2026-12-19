// rsvpform.js — tier-aware single-page RSVP.
//
// One screen: who's coming (name / email / dietary, plus an optional +1), then
// yes-or-no for each event this tier can see, then Send. A second screen thanks
// them, offers calendar links and an inline note form.
//
// This was a three-step wizard until 30 Jul 2026. The form is short — a tier-4
// guest answers one event, a tier-1 guest answers five — so paging it hid how
// small the ask was and cost an extra tap for everyone. One screen shows the
// whole thing, and it removes step state, the back button, and split validation.
//
// Opens in the shared drawer from any [data-rsvp-open] trigger (the nav button),
// and renders inline if a <div id="sjrsvp"> exists (the RSVP page).
(function () {
  var inline = document.getElementById('sjrsvp');
  var triggers = document.querySelectorAll('[data-rsvp-open]');
  if (!inline && !triggers.length) return;

  /* ── tier + prefill ──────────────────────────────────────────────── */
  var rawTier = (document.documentElement.getAttribute('data-tier') || '').trim();
  /* 0-5, and unknown falls to 4, not 3.
     Tier 0 -- signed out -- used to fail this test and land on the old default of
     3, which rendered the Friday row complete with a visible "Chinese Tuxedo"
     link and a map href to 5 Doyers St. personalize.js fixed exactly this bug for
     the rest of the site and this file never got the same treatment.
     Unknown now falls to 4 (wedding only) because 4 is the least permissive tier
     that exists; 3 was never a safe default once 4 was introduced. */
  var tier = /^[0-7]$/.test(rawTier) ? parseInt(rawTier, 10) : 4;
  // Tier 5 sits outside the 1>2>3>4 nesting -- everything except the
  // rehearsal dinner -- so these are membership tests, not `<=`.
  function seesEv(list){ return list.indexOf(tier) > -1; }

  function cookie(name){
    var m = document.cookie.split('; ').find(function(r){ return r.indexOf(name + '=') === 0; });
    return m ? decodeURIComponent(m.split('=').slice(1).join('=')) : '';
  }
  function titleCase(x){ return x.replace(/\b[a-z]/g, function(c){ return c.toUpperCase(); }); }

  var who = cookie('sj_guest').trim().toLowerCase();

  // How this page was reached from sign-in, if it was. See the foot of the file.
  var ENTRY = /[?&]revisit=1\b/.test(location.search) ? 'revisit'
            : /[?&]rsvp=1\b/.test(location.search)    ? 'rsvp' : '';
  if (ENTRY) {
    try {
      history.replaceState(null, '', location.pathname +
        location.search.replace(/([?&])(revisit|rsvp)=1&?/g, '$1').replace(/[?&]$/, '') + location.hash);
    } catch(e){}
  }

  /* ── per-guest browser keys ───────────────────────────────────────────
     Everything this file writes to localStorage is namespaced by the signed-in
     guest. Global keys meant the NEXT person to use the same browser inherited
     the previous guest's RSVP: their answers, their party size, and the
     thank-you screen instead of a blank form. A shared laptop or a couple on
     one phone is enough.

     Defined once, here, above every use. There used to be a second identical
     definition ~600 lines down, which is why 'sj-rsvp-done' was WRITTEN bare on
     submit and READ namespaced by the prompt — two different keys for one flag,
     so the prompt kept firing at guests who had already replied. */
  function nskey(base){
    return base + (who ? ':' + who : '');
  }
  var DATA_KEY  = nskey('sj-rsvp-data');
  var DRAFT_KEY = nskey('sj-rsvp-draft');
  var DONE_KEY  = nskey('sj-rsvp-done');

  /* One-time migration off the old global keys.
     Legacy data records no owner in the key, so it is kept only when the stored
     payload's guest_key matches whoever is signed in now. If it belonged to
     someone else it is discarded rather than handed over — the reply is safe in
     Supabase either way, so the worst case is a blank form, never a stranger's
     answers. The bare keys are removed unconditionally so this runs once. */
  (function migrateLegacyKeys(){
    try {
      var raw = localStorage.getItem('sj-rsvp-data');
      var mine = false;
      if (raw && who) {
        try {
          mine = (JSON.parse(raw).guest_key || '').trim().toLowerCase() === who;
        } catch (e) {}
        if (mine && !localStorage.getItem(DATA_KEY)) {
          localStorage.setItem(DATA_KEY, raw);
          if (localStorage.getItem('sj-rsvp-done') === '1') {
            localStorage.setItem(DONE_KEY, '1');
          }
        }
      }
      /* The half-typed draft moves too. It was being deleted outright, and the
         "it's safe in Supabase either way" reasoning does NOT hold for a draft
         — by definition it was never sent anywhere. Carried across only when
         the submitted payload proved this browser's data belongs to the guest
         signing in, or when there is no submitted payload to judge by and the
         draft is all there is. */
      var d = localStorage.getItem('sj-rsvp-draft');
      if (d && who && !localStorage.getItem(DRAFT_KEY) && (mine || !raw)) {
        localStorage.setItem(DRAFT_KEY, d);
      }
      ['sj-rsvp-data', 'sj-rsvp-draft', 'sj-rsvp-done'].forEach(function (k) {
        localStorage.removeItem(k);
      });
    } catch (e) {}
  })();

  // A bare surname is not a name. "tang" is five households and "lee" is more,
  // so echoing it into the name field reads as already-correct and the guest
  // sends it back unchanged — same reasoning as the details panel. Only a
  // multi-word sign-in is treated as a name; the profile lookup fills the rest.
  var isSurname = who && who.indexOf('@') === -1 && who.split(/\s+/).length === 1;
  var PRE = {
    email: who.indexOf('@') > -1 ? who : '',
    name:  (who && who.indexOf('@') === -1 && !isSurname) ? titleCase(who) : '',
    party: 1,
    partnerName:  '',
    partnerEmail: ''
  };

  /* ── who is this, really? ─────────────────────────────────────────────
     The cookie is whatever the guest typed at the gate, so it filled in ONE
     field: an email login gave us an email and no name, a name login gave us a
     name and no email. Everyone else retyped what we already had on the list.

     guest_profile(key) closes that gap. It returns at most one row — the person
     holding that key, and the address we have for them — so an email login now
     fills the name too, and vice versa.

     Two things it deliberately will not do:
       · Surname keys ("lee", "tang") have no profile row at all. Several
         households share those keys, so prefilling would hand one family
         another family's name and address.
       · An address we could not confidently attribute inside a shared
         household returns no name rather than a guess.

     Cached in localStorage because it never changes for a given key, and
     because the cache means the fields are already filled on the second open
     instead of arriving a beat late. The network call is best-effort: if it
     fails, the form behaves exactly as it did before. */
  var PROFILE_KEY = 'sj-profile';
  var profileTried = false;

  /* v:2 or nothing. The first version of this cache -- written here AND by
     account.js, which runs earlier -- held only key + person_name. Since
     loadProfile() skips the network whenever a cache exists, party_size never
     arrived on any visit after the first, PRE.party fell back to 1, and every
     couple was shown a single name row. Treating a pre-v2 cache as a miss
     forces one refetch and then the shape is right forever. */
  function cachedProfile(){
    try {
      var c = JSON.parse(localStorage.getItem(PROFILE_KEY));
      if (!c || c.key !== who) return null;
      if (c.v !== 2) return null;                 // thin legacy cache — refetch
      return c;
    } catch(e){ return null; }
  }

  function applyProfile(pr){
    if (!pr) return false;
    var moved = false;
    if (pr.person_name && !PRE.name)  { PRE.name  = pr.person_name; moved = true; }
    if (pr.email       && !PRE.email) { PRE.email = pr.email;       moved = true; }
    /* How many seats this household actually has, straight from the guest list.
       It decides how many name rows to draw, which is why there is no "Plus
       one?" question any more: asking was always redundant. A household of one
       -- Jenni's dad, Ann, thirteen others -- was being offered a plus one that
       does not exist, and a couple was being asked to confirm something the
       invitation already stated. Whoever is coming gets typed into the second
       row regardless, so the answer arrives without the question. */
    if (pr.party_size) { PRE.party = pr.party_size; moved = true; }
    /* The partner's real name, resolved server-side through the household --
       never parsed out of the household label, so it is "Hana Bendy" or it is
       nothing. Ten households have both people on file; the rest get an empty
       second row exactly as before. Prefilled, not required: whoever is coming
       gets named, and anyone coming alone clears it. */
    /* ...unless the "partner" is the guest themselves. A second address on
       file for one person comes back as their own partner ("Dr. Andrew Lee"
       twice), which prefilled the +1 row with the guest's own name and their
       other email. Compared with titles stripped; a match drops both. */
    var bare = function(x){ return String(x || '').toLowerCase()
      .replace(/\b(dr|mr|mrs|ms|prof|rev)\.?\s+/g, '').replace(/[^a-z]+/g, ''); };
    if (pr.partner_name && (bare(pr.partner_name) === bare(pr.person_name) ||
                            bare(pr.partner_name) === bare(who))) {
      pr = Object.assign({}, pr, { partner_name: '', partner_email: '' });
    }
    if (pr.partner_name  && !PRE.partnerName)  { PRE.partnerName  = pr.partner_name;  moved = true; }
    if (pr.partner_email && !PRE.partnerEmail) { PRE.partnerEmail = pr.partner_email; moved = true; }
    return moved;
  }

  applyProfile(cachedProfile());

  // Fills any field the guest hasn't already typed into. Never overwrites.
  function fillBlanks(root){
    if (!root) return;
    var row = root.querySelector('.guest-row[data-guest="0"]');
    if (row) {
      var n = row.querySelector('.gname'), e = row.querySelector('.gemail');
      if (n && !n.value && PRE.name)  n.value = PRE.name;
      if (e && !e.value && PRE.email) e.value = PRE.email;
    }
    var row2 = root.querySelector('.guest-row[data-guest="1"]');
    if (row2) {
      var n2 = row2.querySelector('.gname'), e2 = row2.querySelector('.gemail');
      if (n2 && !n2.value && PRE.partnerName)  n2.value = PRE.partnerName;
      if (e2 && !e2.value && PRE.partnerEmail) e2.value = PRE.partnerEmail;
    }
  }

  /* The profile can land AFTER the form has rendered -- account.js writes the
     cache late on a first visit, and the network call is slower still. Filling
     blanks isn't enough in that case: if party_size arrives as 2 the second row
     does not exist yet and has to be drawn. wire() hands us its renderGuests so
     we can redraw from out here; if it hasn't mounted yet, fall back to filling
     what's on screen. */
  function syncGuestRows(root){
    if (!root) return;
    /* The seat count is the guest's own answer to "bringing a guest?" now
       (everyone may bring one), so a late profile only fills blanks. */
    if (typeof root.__sjRenderGuests === 'function') root.__sjRenderGuests();
    else fillBlanks(root);
  }

  function loadProfile(root){
    if (!who) return;

    /* Re-apply the cache on every mount, not just at module load.
       This used to `return` as soon as a cache existed, on the assumption that
       the copy taken at module load was current. It isn't any more: account.js
       runs its first-visit lookup and writes sj-profile AFTER this file has
       already computed PRE, so on the very visit where we finally know the
       guest's name and email, the RSVP skipped them and opened with an empty
       email field. Applying first, then deciding whether to fetch, costs
       nothing and fixes it. */
    if (applyProfile(cachedProfile())) syncGuestRows(root);

    if (profileTried) return;
    profileTried = true;
    if (cachedProfile()) return;                 // have it, no need to fetch
    if (!(window.SJUpload && window.SJUpload.rpc)) return;
    window.SJUpload.rpc('guest_profile', who).then(function(rows){
      var pr = Array.isArray(rows) ? rows[0] : rows;
      if (!pr) return;
      try { localStorage.setItem(PROFILE_KEY, JSON.stringify({
        v: 2,
        key: who,
        person_name:   pr.person_name   || '',
        email:         pr.email         || '',
        party_size:    pr.party_size    || 1,
        partner_name:  pr.partner_name  || '',
        partner_email: pr.partner_email || ''
      })); } catch(e){}
      if (applyProfile(pr)) syncGuestRows(root);
    }).catch(function(){ /* offline, or nothing on file — type it as before */ });
  }

  // Try to restore a previous submission so guests can edit & resubmit.
  var prev = null;
  try { prev = JSON.parse(localStorage.getItem(DATA_KEY)); } catch(e){}

  /* ── in-progress draft ───────────────────────────────────────────────
     Nothing was saved until Send, so closing the drawer by accident — a tap
     on the backdrop, a swipe, the back button — threw away everything typed.
     The drawer makes that easy to do, which is exactly why it needs this.
     Written on every keystroke and every yes/no, cleared once a reply is
     actually recorded. Separate from DATA_KEY, which is the submitted
     answer and drives edit mode. Both are namespaced per guest above. */
  function loadDraft(){
    try { return JSON.parse(localStorage.getItem(DRAFT_KEY)); } catch(e){ return null; }
  }
  function clearDraft(){
    try { localStorage.removeItem(DRAFT_KEY); } catch(e){}
  }
  if (prev) {
    if (prev.guests && prev.guests[0]) {
      PRE.name  = prev.guests[0].name  || PRE.name;
      PRE.email = prev.guests[0].email || PRE.email;
    }
    PRE.party = prev.party_size || 1;
  }

  /* ── events ──────────────────────────────────────────────────────── */
  var CT  = 'https://www.google.com/maps/search/?api=1&query=Chinese+Tuxedo+5+Doyers+St+New+York';
  var PIE = 'https://www.google.com/maps/search/?api=1&query=The+Pierre+Hotel+2+E+61st+St+New+York';
  var CT_ADDR  = 'Chinese Tuxedo, 5 Doyers St, New York, NY 10013';
  var PIE_ADDR = 'The Pierre, 2 E 61st St, New York, NY 10065';
  var EVENTS = [
    { k:'thursday',  name:'welcome hang',     when:'Thu Mar 18', where:'time + place TBD — something casual', show: seesEv([1, 5]),
      cal:'20270318/20270319', at:'New York, NY' },
    { k:'rehearsal', name:'rehearsal dinner', when:'Fri Mar 19 · 6:00 pm', where:'Chinese Tuxedo', url:CT,  show: seesEv([1, 2, 6]),
      cal:'20270319T220000Z/20270320T003000Z', at:CT_ADDR },
    { k:'friday',    name:'welcome party',    when:'Fri Mar 19 · 8:30 pm', where:'Chinese Tuxedo', url:CT,  show: seesEv([1, 2, 3, 5, 6, 7]),
      cal:'20270320T003000Z/20270320T030000Z', at:CT_ADDR },
    { k:'saturday',  name:'The Wedding',      when:'Sat Mar 20 · 6:00 pm', where:'The Pierre',     url:PIE, show: true,
      cal:'20270320T220000Z/20270321T034500Z', at:PIE_ADDR },
    { k:'sunday',    name:'farewell brunch',  when:'Sun Mar 21', where:'Tartine, tentatively', show: seesEv([1, 5, 6, 7]),
      cal:'20270321/20270322', at:'New York, NY' }
  ].filter(function(e){ return e.show; });

  function calLink(e){
    return 'https://www.google.com/calendar/render?action=TEMPLATE' +
      '&text=' + encodeURIComponent('Sam + Jenni · ' + e.name) +
      '&dates=' + e.cal +
      '&location=' + encodeURIComponent(e.at) +
      '&details=' + encodeURIComponent('samandjenni.com');
  }

  /* ── HTML generators ─────────────────────────────────────────────── */

  function guestRow(p, i){
    var whose = i === 0 ? 'your' : '+1’s';
    var prevGuest = prev && prev.guests && prev.guests[i];
    var vName  = prevGuest ? prevGuest.name  : (i === 0 ? PRE.name  : '');
    var vEmail = prevGuest ? prevGuest.email : (i === 0 ? PRE.email : '');
    var vDiet  = prevGuest ? prevGuest.dietary : '';
    // Label left, value right — the same shape as the "Bringing a +1?" row
    // directly beneath, so the whole section reads as one column of questions
    // with one column of answers. Stacking the label above cost vertical space
    // AND still read as two separate things; side by side costs no extra height
    // at all, because the label shares the input's row.
    //
    // Visible label is aria-hidden and the input carries the fuller aria-label,
    // so a screen reader hears "your email" / "+1's email" rather than a bare
    // "email" repeated twice down the form.
    var lab = function(text){
      return '<span class="note-l note-l--side" aria-hidden="true">' + text + '</span>';
    };
    var A = function(text){ return 'aria-label="' + text + '" '; };
    var nId = p + 'GN' + i, eId = p + 'GE' + i, dId = p + 'GD' + i;
    return '<div class="guest-row" data-guest="' + i + '">' +
      '<div class="guest-fields">' +
        '<div class="note-field">' + lab(i === 0 ? 'Name' : 'Guest name') +
          '<input id="' + nId + '" class="note-f gname" type="text" ' + A(whose + ' name') +
            'placeholder="" value="' + vName.replace(/"/g,'&quot;') + '"></div>' +
        '<div class="note-field">' + lab(i === 0 ? 'Email' : 'Guest email') +
          '<input id="' + eId + '" class="note-f gemail" type="email" ' + A(whose + ' email') +
            'placeholder="" value="' +
            vEmail.replace(/"/g,'&quot;') + '"></div>' +
        '<div class="note-field span2">' + lab('Dietary') +
          '<input id="' + dId + '" class="note-f gdiet" type="text" ' + A('dietary or allergies') +
            'placeholder="none" value="' + vDiet.replace(/"/g,'&quot;') + '"></div>' +
      '</div></div>';
  }

  function eventRows(){
    return EVENTS.map(function(e){
      var loc = e.url
        ? '<a href="' + e.url + '" target="_blank" rel="noopener" class="ev-loc">' + e.where + ' ↗</a>'
        : '<span class="ev-tbd">' + e.where + '</span>';
      return '<div class="rsvp-ev" data-ev="' + e.k + '">' +
        '<div class="rsvp-evname"><b>' + e.name + '</b>' +
          '<span class="ev-meta">(' + e.when + ', ' + loc + ')</span></div>' +
        // Three answers, not two. "Maybe" is a real reply — it stops guests who
        // aren't sure yet from either guessing "yes" (and inflating a count we
        // have to buy food against) or abandoning the form entirely. It is
        // stored like the others and simply never counts as attending.
        '<div class="rsvp-yn">' +
          '<button type="button" class="yn yes" data-k="' + e.k + '" data-v="yes" aria-label="Accepts">Yes</button>' +
          '<button type="button" class="yn maybe" data-k="' + e.k + '" data-v="maybe" aria-label="Not sure yet">Maybe</button>' +
          '<button type="button" class="yn no"  data-k="' + e.k + '" data-v="no" aria-label="Declines">No</button>' +
        '</div></div>';
    }).join('');
  }

  /* The form, in three steps: you -> your guest -> events.
     It was one long screen, and the guest row sat between the guest's own
     details and the events, where it was easy to miss (Dec 2026: a friend
     could not see how to add their +1). Everyone may bring a guest, so step 2
     always asks, and the answer -- not the guest list -- decides whether a
     second row exists. */
  function formHTML(p){
    var nav = function(back, fwd){
      return '<div class="rsvp-nav">' +
        (back ? '<button class="rsvp-back" type="button" data-back>\u2190 Back</button>' : '') +
        fwd + '</div>';
    };
    var next = '<button class="note-btn rsvp-send rsvp-next" type="button" data-next>Next \u2192</button>';
    return '' +
      '<div class="rsvp-head">' +
        '<div class="rsvp-title">R S V P</div>' +
        '<div class="rsvp-sub">reply by 10 January 2027</div>' +
      '</div>' +
      '<div class="rsvp-body">' +
        '<div class="rsvp-prog" data-prog aria-live="polite"></div>' +

        '<div class="rsvp-step" data-step="1">' +
          '<div class="rsvp-guests" data-guests></div>' +
          nav(false, next) +
        '</div>' +

        '<div class="rsvp-step" data-step="2" hidden>' +
          '<div class="rsvp-ev rsvp-bring-q">' +
            '<div class="rsvp-evname"><b>Bringing a guest?</b></div>' +
            '<div class="rsvp-yn">' +
              '<button type="button" class="yn p1 yes" data-bring="yes">Yes</button>' +
              '<button type="button" class="yn p1 no" data-bring="no">No</button>' +
            '</div></div>' +
          '<div class="rsvp-guests rsvp-guests--plus" data-guests-plus></div>' +
          '<input id="' + p + 'Count" type="hidden" value="1">' +
          nav(true, next) +
        '</div>' +

        '<div class="rsvp-step" data-step="3" hidden>' +
          '<div class="rsvp-sect-h">Which events' +
            '<span class="rsvp-sect-n">' + EVENTS.length + '</span></div>' +
          '<div class="rsvp-list">' + eventRows() + '</div>' +
          nav(true, '<button class="note-btn rsvp-send" type="button" data-send>Send RSVP</button>') +
        '</div>' +
      '</div>';
  }

  // Thank-you + inline notes
  /* Step 1 of 3. The reply is in; now hand them on to the note, and the note
     hands them on to their details so the mailing address is confirmed.

     The whole note form used to be inlined here, duplicating notes.js. It isn't
     any more — this button carries data-note-open, which notes.js already
     listens for on document, and SJSheet replaces whatever sheet is live. So the
     hand-off costs one attribute rather than a second copy of the form. */
  function thanksHTML(calHtml, coming){
    return '' +
      '<div class="note-thanks">' +
        // Edit is a quiet text link after the sentence: a pill beside the
        // heading crowded the top of the screen.
        '<div class="note-h">Thank you \u2661</div>' +
        '<p class="note-sub">your reply is in \u2014 ' + (coming === false ? 'we\u2019ll miss you.' : 'we can\u2019t wait.') + '</p>' +
        // Two quiet links. The calendar buttons stay folded away until asked
        // for; five pills between the thank-you and the note crowded the screen.
        '<p class="thanks-links">' +
          '<button class="thanks-editlink" type="button" data-edit-rsvp>edit RSVP</button>' +
          (calHtml ? '<span aria-hidden="true">\u00b7</span>' +
            '<button class="thanks-editlink" type="button" data-cal-toggle aria-expanded="false">add to calendar</button>' : '') +
        '</p>' +
        (calHtml ? '<div data-cal-wrap hidden>' + calHtml + '</div>' : '') +
      '</div>' +
      // The note form itself, on the same screen: notes.js fills this in.
      // If it is not loaded, a button that opens the note sheet stands in.
      '<div class="thanks-note" data-thanks-note>' +
        '<div class="note-row3"><button class="note-btn" type="button" data-note-open>Leave a note \u2192</button></div>' +
      '</div>' +
      '<button class="thanks-skip" type="button" data-close>skip \u2014 all done</button>';
  }

  /* ── wiring ──────────────────────────────────────────────────────── */

  function wire(root, p, onSent){
    var answers = {};
    var guestData = [];
    // Kept only so an old saved draft still parses; nothing sets it any more.
    var plusOneVal = PRE.party > 1 ? 'yes' : 'no';
    // "Bringing a guest?" -- '' until answered. An earlier reply or draft
    // answers it already.
    var bringing = (prev && prev.guests) ? (prev.guests.length > 1 ? 'yes' : 'no') : '';
    var step = 1;
    var formShown = false;   // first paint must not scroll the page
    var uploader = null;
    var card = root.querySelector('.note-card') || root;

    // Restore previous answers for edit mode
    if (prev && prev.events) answers = Object.assign({}, prev.events);

    function g(k){ return root.querySelector('#' + p + k); }

    // Merges into guestData; never shrinks it.
    //
    // This used to be a straight `guestData = rows.map(...)`, which quietly
    // deleted the +1 whenever it ran while only one row was on screen — and
    // setPlusOne calls it BEFORE renderGuests, so that was every toggle.
    // Answering "yes", typing the +1's name, tapping "no" and "yes" again lost
    // the name. It also broke draft restore, since setPlusOne runs during the
    // first render and truncated the restored array before it was ever drawn.
    // Extra entries are trimmed at send time from the row count instead.
    function saveGuestFields(){
      var rows = [].slice.call(root.querySelectorAll('.guest-row'));
      if (!rows.length) return;
      rows.forEach(function(r){
        // Indexed by data-guest, not DOM position — the two rows now live in
        // separate containers with the +1 toggle between them.
        guestData[Number(r.getAttribute('data-guest'))] = {
          name:r.querySelector('.gname').value,
          email:r.querySelector('.gemail').value,
          dietary:r.querySelector('.gdiet').value };
      });
    }

    // The guests actually being reported for: as many as there are rows.
    function activeGuests(){
      return guestData.slice(0, root.querySelectorAll('.guest-row').length);
    }

    // Reads the DOM first so it can't persist a stale copy of the fields.
    function saveDraft(){
      if (!root.querySelector('[data-send]')) return;   // thank-you screen, nothing to draft
      saveGuestFields();
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({
          guests: guestData, events: answers, plusOne: plusOneVal, bringing: bringing
        }));
      } catch(e){}   // private mode / quota — a lost draft must never break Send
    }

    // Only replaces the guest block, so the event answers rendered elsewhere
    // on the page survive a +1 toggle untouched.
    function renderGuests(){
      var box  = root.querySelector('[data-guests]');
      var plus = root.querySelector('[data-guests-plus]');
      if (!box) return;
      var n = Math.max(1, Math.min(2, parseInt(g('Count').value, 10) || 1));
      box.innerHTML = guestRow(p, 0);
      if (plus) plus.innerHTML = n > 1 ? guestRow(p, 1) : '';

      [].forEach.call(root.querySelectorAll('.guest-row'), function(r){
        var i = Number(r.getAttribute('data-guest'));
        if (guestData[i]) {
          r.querySelector('.gname').value  = guestData[i].name;
          r.querySelector('.gemail').value = guestData[i].email;
          r.querySelector('.gdiet').value  = guestData[i].dietary;
        }
        // Rows are rebuilt whenever the +1 toggles, so the listeners go on here
        // rather than once in renderForm.
        r.addEventListener('input', saveDraft);
      });

      /* After the rows exist, not before. renderGuests() replaces the markup,
         so anything prefilled earlier is gone -- and the second row does not
         exist at all until n > 1. A saved draft still wins: fillBlanks only
         touches empty fields, and guestData was already applied above. */
      fillBlanks(root);
    }

    function showErr(msg){
      var box = root.querySelector('.form-err');
      if (!box) {
        box = document.createElement('p');
        box.className = 'form-err';
        box.setAttribute('role', 'alert');
        var nav = root.querySelector('.rsvp-step:not([hidden]) .rsvp-nav');
        if (nav) nav.parentNode.insertBefore(box, nav);
      }
      box.textContent = msg;
    }
    function clearErr(){ var box = root.querySelector('.form-err'); if (box) box.remove(); }

    // On one long screen an error message above Send isn't enough — mark the
    // rows that still need an answer and scroll the first one into view.
    function flagMissing(){
      var first = null;
      root.querySelectorAll('.rsvp-ev').forEach(function(row){
        var need = !answers[row.dataset.ev];
        row.classList.toggle('miss', need);
        if (need && !first) first = row;
      });
      if (first && first.scrollIntoView) {
        try { first.scrollIntoView({ behavior:'smooth', block:'center' }); }
        catch(e){ first.scrollIntoView(); }
      }
    }

    function calBlock(){
      var yes = EVENTS.filter(function(e){ return answers[e.k] === 'yes'; });
      if (!yes.length) return '';
      return '<div class="thanks-cal">' +
        yes.map(function(e){
          return '<a class="cal-chip" href="' + calLink(e) + '" target="_blank" rel="noopener">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
            'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '<rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/>' +
            '<line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>' +
            e.name + '</a>';
        }).join('') +
      '</div>';
    }

    /* ── the form ────────────────────────────────────────────────── */
    function renderForm(){
      card.innerHTML = formHTML(p);
      clearErr();

      // The hidden count drives how many rows render: two once they say
      // they're bringing a guest.
      var countEl = g('Count');
      if (countEl) countEl.value = bringing === 'yes' ? '2' : '1';
      // Let loadProfile() redraw the rows if the profile lands after this point.
      root.__sjRenderGuests = renderGuests;
      renderGuests();

      function setBringing(v){
        saveGuestFields();
        bringing = v;
        if (countEl) countEl.value = v === 'yes' ? '2' : '1';
        root.querySelectorAll('[data-bring]').forEach(function(x){
          x.classList.toggle('on', x.dataset.bring === v);
        });
        renderGuests();
        clearErr();
        saveDraft();
        if (v === 'yes') {
          var gn = root.querySelector('.guest-row[data-guest="1"] .gname');
          if (gn && !gn.value) { try { gn.focus({ preventScroll:true }); } catch(e){ gn.focus(); } }
        }
      }
      root.querySelectorAll('[data-bring]').forEach(function(b){
        if (b.dataset.bring === bringing) b.classList.add('on');
        b.addEventListener('click', function(){ setBringing(b.dataset.bring); });
      });

      var STEP_NAMES = ['', 'you', 'your guest', 'events'];
      function go(n, quiet){
        saveGuestFields();
        step = n;
        clearErr();
        root.querySelectorAll('.rsvp-step').forEach(function(el){
          el.hidden = Number(el.dataset.step) !== n;
        });
        var prog = root.querySelector('[data-prog]');
        if (prog) prog.textContent = 'step ' + n + ' of 3 \u00b7 ' + STEP_NAMES[n];
        var top = card;
        if (!quiet && top.scrollIntoView) {
          try { top.scrollIntoView({ behavior:'smooth', block:'start' }); } catch(e){}
        }
      }

      // Each step checks its own fields before moving on, so a problem is
      // shown on the screen where it can be fixed.
      function stepOk(n){
        var rows = [].slice.call(root.querySelectorAll('.guest-row'));
        if (n === 1) {
          var missing = [];
          if (!rows.length || !rows[0].querySelector('.gname').value.trim()) missing.push('your name');
          var em = rows.length ? rows[0].querySelector('.gemail').value.trim() : '';
          if (!em) missing.push('your email');
          else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) missing.push('a valid email');
          if (missing.length) { showErr('We still need ' + missing.join(' and ') + '.'); return false; }
        }
        if (n === 2) {
          if (!bringing) { showErr('Let us know if you\u2019re bringing a guest.'); return false; }
          if (bringing === 'yes') {
            var r2 = root.querySelector('.guest-row[data-guest="1"] .gname');
            if (!r2 || !r2.value.trim()) { showErr('What\u2019s your guest\u2019s name?'); return false; }
            var e2 = root.querySelector('.guest-row[data-guest="1"] .gemail');
            var v2 = e2 ? e2.value.trim() : '';
            if (v2 && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v2)) {
              showErr('That guest email doesn\u2019t look right \u2014 fix it or leave it blank.'); return false;
            }
          }
        }
        return true;
      }
      root.querySelectorAll('[data-next]').forEach(function(b){
        b.addEventListener('click', function(){ if (stepOk(step)) go(step + 1); });
      });
      root.querySelectorAll('[data-back]').forEach(function(b){
        b.addEventListener('click', function(){ go(step - 1); });
      });
      go(1, !formShown);
      formShown = true;

      root.querySelectorAll('.yn:not(.p1)').forEach(function(b){
        if (answers[b.dataset.k] === b.dataset.v) b.classList.add('on');
        b.addEventListener('click', function(){
          var k = b.dataset.k;
          answers[k] = b.dataset.v;
          root.querySelectorAll('.yn[data-k="' + k + '"]').forEach(function(x){ x.classList.remove('on'); });
          b.classList.add('on');
          var row = b.closest('.rsvp-ev');
          if (row) row.classList.remove('miss');
          if (!EVENTS.some(function(e){ return !answers[e.k]; })) clearErr();
          saveDraft();
        });
      });

      root.querySelector('[data-send]').addEventListener('click', function(){
        var btn = this;

        // Belt and braces: steps 1 and 2 were checked on the way here, but a
        // restored draft can land someone on step 3 with a gap behind them.
        if (!stepOk(1)) { var m1 = root.querySelector('.form-err'); var t1 = m1 && m1.textContent; go(1); if (t1) showErr(t1); return; }
        if (!stepOk(2)) { var m2 = root.querySelector('.form-err'); var t2 = m2 && m2.textContent; go(2); if (t2) showErr(t2); return; }

        if (EVENTS.some(function(e){ return !answers[e.k]; })){
          showErr('Please pick an answer for every event.');
          flagMissing();
          return;
        }
        clearErr();
        saveGuestFields();

        var evAnswers = {};
        EVENTS.forEach(function(e){ evAnswers[e.k] = answers[e.k]; });

        var label = btn.textContent;
        btn.disabled = true; btn.textContent = 'Sending…';

        var guests = activeGuests();
        /* Answers only. Who this is gets decided by the server.
           This used to POST straight into wedding_rsvps with a guest_key the
           page chose — so the publishable key that ships in every page was
           enough for anyone to file a reply as anybody on the list. Now the
           only thing crossing the wire is what was answered; /api/rsvp reads
           the sign-in cookie, resolves the household in Postgres, and writes
           guest_key and tier from that. There is nothing here to falsify. */
        var saving = fetch('/api/rsvp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',        // the sign-in cookies ride along
          body: JSON.stringify({
            events: evAnswers,
            guests: guests,
            photo_path: uploader ? uploader.getPath() : null
          })
        }).then(function(r){
          if (!r.ok) return r.json().catch(function(){ return {}; }).then(function(j){
            throw new Error((j && j.error) || ('rsvp ' + r.status));
          });
          return r.json();
        });

        saving.then(function(){
          // Only once the row is actually recorded. Clearing on click would
          // lose the draft on a failed send, which is when it matters most.
          clearDraft();
          /* A local copy purely so "edit your reply" reopens filled in. It is
             not what was stored — the server decided guest_key and tier — so
             it deliberately holds only what the guest themselves answered. */
          var localCopy = {
            tier: tier,
            party_size: guests.length,
            events: evAnswers,
            guests: guests,
            photo_path: uploader ? uploader.getPath() : ''
          };
          try {
            localStorage.setItem(DONE_KEY, '1');
            localStorage.setItem(DATA_KEY, JSON.stringify(localCopy));
          } catch(e){}
          document.dispatchEvent(new CustomEvent('sj:rsvped'));
          prev = localCopy;
          renderThanks();
        }).catch(function(err){
          btn.disabled = false; btn.textContent = label;
          /* Use the message the server actually sent. The old handler took no
             argument and always blamed the connection, so when /api/rsvp was
             calling a Postgres function that did not exist, every guest was
             told to check their wifi — and retried, on a perfectly good one. */
          var msg = (err && err.message) || '';
          showErr(
            /not signed in/i.test(msg)
              ? 'Your sign-in expired — please sign in again. We’ve kept what you typed.'
            : /guest list/i.test(msg)
              ? 'We couldn’t match you to the guest list. Text us and we’ll add you by hand.'
              : 'That didn’t send — check your connection and try again. ' +
                'Still stuck? Text us and we’ll add you by hand.'
          );
        });
      });

    }

    /* ── the thank-you ───────────────────────────────────────────── */
    function renderThanks(){
      var anyYes = EVENTS.some(function(e){ return answers[e.k] === 'yes' || answers[e.k] === 'maybe'; });
      card.innerHTML = thanksHTML(calBlock(), anyYes);

      // No inline note form to wire any more — the button above opens the
      // note sheet, which notes.js owns.
      var skip = root.querySelector('[data-close]');
      /* onSent is only passed by the sheet mount. The inline mount on rsvp.html
         passed nothing, so this button was rendered and never bound — the same
         dead-control bug as the details panel's "skip for now". Fall back to
         simply hiding the thank-you block. */
      /* On the RSVP page itself (no onSent) "done" means on to the home page:
         sign-in lands new guests here first, so this is how they reach the
         site. In the sheet it closes the sheet, as before. */
      if (skip && !onSent) skip.textContent = 'all done \u2014 to the site \u2192';
      if (skip) skip.addEventListener('click', onSent || function(){
        location.href = '/';
      });

      var editBtn = root.querySelector('[data-edit-rsvp]');
      if (editBtn) editBtn.addEventListener('click', renderForm);

      var calT = root.querySelector('[data-cal-toggle]'), calW = root.querySelector('[data-cal-wrap]');
      if (calT && calW) calT.addEventListener('click', function(){
        calW.hidden = !calW.hidden;
        calT.setAttribute('aria-expanded', String(!calW.hidden));
      });

      var noteSlot = root.querySelector('[data-thanks-note]');
      if (noteSlot && window.SJNotes && window.SJNotes.mount) {
        window.SJNotes.mount(noteSlot, onSent || function(){ location.href = '/'; });
      }
    }

    /* ── initial render ──────────────────────────────────────────── */
    var alreadyDone = false;
    try { alreadyDone = localStorage.getItem(DONE_KEY) === '1'; } catch(e){}

    /* Welcome back. login.js sends a household that has already replied here
       with ?revisit=1, once per device, to ask whether anything has changed.
       Yes opens the form (filled in if the reply was made on this device);
       no goes on to the home page. The flag is stripped from the address so a
       refresh or a shared link does not ask again. */
    // ENTRY is read (and stripped from the address) once, at the foot of this
    // file; it applies to the first mount only, so reopening the sheet later
    // shows the ordinary form or thank-you.
    var revisit = ENTRY === 'revisit';
    ENTRY = '';

    function startForm(){
      var draft = loadDraft();
      if (draft) {
        if (draft.guests && draft.guests.length) guestData = draft.guests;
        if (draft.events) answers = Object.assign(answers, draft.events);
        if (draft.bringing === 'yes' || draft.bringing === 'no') bringing = draft.bringing;
      }
      renderForm();
      loadProfile(root);
      fillBlanks(root);
    }

    if (revisit) {
      card.innerHTML =
        '<div class="note-thanks rsvp-revisit">' +
          '<div class="note-h">Welcome back \u2661</div>' +
          '<p class="note-sub">we already have your RSVP. Has anything changed?</p>' +
          '<div class="note-row3">' +
            '<button class="note-btn" type="button" data-revisit-edit>Change my RSVP</button>' +
          '</div>' +
          '<button class="thanks-skip" type="button" data-revisit-home>no changes \u2014 take me to the site \u2192</button>' +
        '</div>';
      root.querySelector('[data-revisit-edit]').addEventListener('click', startForm);
      // In the sheet (onSent closes it) the home page is already underneath.
      root.querySelector('[data-revisit-home]').addEventListener('click', onSent || function(){ location.href = '/'; });
    } else if (alreadyDone && prev) {
      renderThanks();
    } else {
      // Pick up anything typed before the drawer was closed. Seeding guestData
      // is enough for the fields — renderGuests writes it back over the markup.
      var draft = loadDraft();
      if (draft) {
        if (draft.guests && draft.guests.length) guestData = draft.guests;
        if (draft.events) answers = Object.assign(answers, draft.events);
        if (draft.bringing === 'yes' || draft.bringing === 'no') bringing = draft.bringing;
        // Old drafts carry a plusOne flag. Ignore it: the seat count now comes
        // from the guest list, so a stale draft must not resurrect a second row
        // for a household that only has one seat.
      }
      renderForm();
      // After the first paint, so an empty name/email field is filled the moment
      // the lookup lands rather than the form waiting on the network to appear.
      loadProfile(root);
      fillBlanks(root);
    }
  }

  /* ── mount ───────────────────────────────────────────────────────────
     The drawer and the page are both wanted — the drawer so a guest can reply
     without losing their place, the page so the reply has a URL to put in a
     reminder email. What was wrong is that rsvp.html mounted BOTH: the inline
     form, plus a second live copy in the drawer stacked over it, each with its
     own fields and its own Send. Two drafts, two submissions, one guest.

     So: where the form is already on the page, the nav button scrolls to it.
     Everywhere else, the drawer. Never both.

     Delegated from document because mobilenav.js builds its RSVP link at
     runtime — a NodeList captured here can miss it depending on script order. */
  function firstEmptyField(scope){
    var f = [].slice.call(scope.querySelectorAll('.note-f'));
    for (var i = 0; i < f.length; i++) if (!f[i].value.trim()) return f[i];
    return f[0] || null;
  }

  if (inline) {
    inline.innerHTML = '<div class="note-card">' + formHTML('r') + '</div>';
    wire(inline, 'r');

    document.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('[data-rsvp-open]');
      if (!t || inline.contains(t)) return;
      e.preventDefault();
      try { inline.scrollIntoView({ behavior:'smooth', block:'start' }); }
      catch(err){ inline.scrollIntoView(true); }
      var f = firstEmptyField(inline);
      // Deliberately not focused on touch: it throws up the keyboard and hides
      // the form the tap was meant to reveal.
      if (f && !window.matchMedia('(hover:none)').matches) {
        setTimeout(function(){ f.focus({ preventScroll:true }); }, 400);
      }
    });
  }

  /* ── the sheet ─────────────────────────────────────────────────────────
     A full-screen presentation built in the same language as the phone menu:
     flat, no card, wordmark top-left, ✕ top-right. Used for the one-time
     prompt on a guest's first visit. Styling lives under .sjsheet in site.css,
     including the red skin — flip SHEET_RED to try it.                    */
  var SHEET_RED = false;

  // The sheet itself now lives in drawer.js, shared with the note form — it
  // gained a focus trap, focus restore and a scroll lock that this one-off
  // version never had.
  /* A reply made on another device, or before this browser was cleared, is
     not in localStorage, so "Change my RSVP" opened an empty form and the RSVP
     button behaved as if nothing had been sent. Ask the database for the
     household's latest reply first. Skipped when sign-in has just told us there
     is none (?rsvp=1), and a "none" answer is remembered for the session, so a
     new guest never waits on it. A failure or a slow answer falls through to
     the plain form. */
  var NONE_KEY = nskey('sj-rsvp-none');
  function loadServerReply(skip){
    if (prev || skip || !who || !window.SJUpload || !window.SJUpload.rpc) return Promise.resolve();
    try { if (sessionStorage.getItem(NONE_KEY) === '1') return Promise.resolve(); } catch(e){}
    var ask = window.SJUpload.rpc('household_rsvp_latest', window.SJUpload.guestKey()).then(function(r){
      if (prev) return;
      if (!r || !r.events || !Array.isArray(r.guests) || !r.guests.length) {
        try { sessionStorage.setItem(NONE_KEY, '1'); } catch(e){}
        return;
      }
      prev = { tier: tier, party_size: r.guests.length, events: r.events, guests: r.guests, photo_path: '' };
      PRE.name  = (r.guests[0] && r.guests[0].name)  || PRE.name;
      PRE.email = (r.guests[0] && r.guests[0].email) || PRE.email;
      PRE.party = r.guests.length;
      try {
        localStorage.setItem(DONE_KEY, '1');
        localStorage.setItem(DATA_KEY, JSON.stringify(prev));
      } catch(e){}
    }).catch(function(){});
    var giveUp = new Promise(function(res){ setTimeout(res, 2500); });
    return Promise.race([ask, giveUp]);
  }

  function openSheet(){
    if (!window.SJSheet) return;
    var skip = ENTRY === 'rsvp';
    return window.SJSheet.open({
      label: 'RSVP',
      className: SHEET_RED ? 'sjsheet--red' : '',
      // no html: wire() renders into the body itself, as it does inline
      onMount: function(api){
        loadServerReply(skip).then(function(){
          if (!api.body.isConnected) return;     // closed while we waited
          wire(api.body, 's', api.close);
        });
      }
    }).close;
  }

  /* ── one-time prompt ───────────────────────────────────────────────────
     Opens the sheet once, on a signed-in guest's first visit, and never
     nags again. Deliberately NOT a wall: the ✕ is the first thing your eye
     lands on, and the reply-by date is January 2027 — most guests genuinely
     cannot answer yet, and a forced answer now is a worse number than a
     blank one.

     Whether they've already replied is asked of the database, not just
     localStorage: localStorage is per-device, so a guest who replied on a
     laptop would otherwise be prompted again on their phone. The RPC is
     security-definer and answers a bare true/false, so it reveals nothing
     about anyone else. localStorage still short-circuits it, so the common
     case costs no request.

     To make this a hard block nearer the date, gate the ✕ and skip the
     dismissed check — the plumbing is already here.                       */
  /* One switch. RSVP is voluntary until this is turned on: nothing opens the
     form by itself, guests reach it from the nav, the phone menu or the link in
     the email. The prompt plumbing below is intact so a later date can flip it
     without hunting through the file. */
  var AUTO_PROMPT_RSVP = false;

  /* nskey() is defined once at the top of this file, alongside DATA_KEY /
     DRAFT_KEY / DONE_KEY. A second copy used to live here, which is how the
     done flag ended up written under one key and read under another. */
  var PROMPT_KEY = nskey('sj-rsvp-prompted');

  function alreadyReplied(){
    var done = false;
    try { done = localStorage.getItem(DONE_KEY) === '1'; } catch(e){}
    if (done) return Promise.resolve(true);
    if (!window.SJUpload || !window.SJUpload.rpc) return Promise.resolve(false);
    return window.SJUpload.rpc('guest_rsvped', window.SJUpload.guestKey())
      .then(function(yes){
        // Cache a true so later pages skip the round trip.
        if (yes) { try { localStorage.setItem(nskey('sj-rsvp-done'),'1'); } catch(e){} }
        return !!yes;
      })
      .catch(function(){ return true; });   // never prompt on an error
  }

  function maybePrompt(){
    if (!AUTO_PROMPT_RSVP) return;          // voluntary for now — see the flag above
    if (!who) return;                       // signed out — the gate has them
    if (inline) return;                     // already looking at the form

    // The details panel now takes the first visit — it is the only screen that
    // collects a mailing address, and the invitations cannot go out without
    // one. Two forced sheets back to back would be a wall, so the RSVP waits
    // its turn: it prompts on a later visit, and the details panel offers an
    // "RSVP now" button the moment it's submitted.
    try {
      if (localStorage.getItem(nskey('sj-details-prompted')) === '1' &&
          localStorage.getItem(nskey('sj-details-done'))     !== '1') return;
    } catch(e){}

    var seen = true;
    try { seen = localStorage.getItem(PROMPT_KEY) === '1'; } catch(e){ return; }
    if (seen) return;
    alreadyReplied().then(function(replied){
      if (replied) return;
      try { localStorage.setItem(PROMPT_KEY, '1'); } catch(e){}
      openSheet();
    });
  }

  // expose for the nav / console: SJRsvp.sheet() opens it on demand
  window.SJRsvp = { sheet: openSheet, red: function(v){ SHEET_RED = v !== false; } };

  // Every RSVP now opens the sheet — the nav button, the phone menu, the pill
  // on the note thank-you, and the one-time prompt. One presentation at one
  // width, rather than a side drawer on the button and a sheet on the prompt.
  //
  // The side drawer is no longer created for the RSVP at all. That also retires
  // the duplicate-form problem by construction: there is only ever one RSVP in
  // the document, because openSheet() refuses to build a second.
  //
  // SJDrawer is still used by the note form — untouched.
  //
  // The `!inline` guard stays: on rsvp.html the form is already on the page, so
  // the button scrolls to it instead of opening anything.
  if (!inline && triggers.length) {
    document.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('[data-rsvp-open]');
      if (!t) return;
      e.preventDefault();
      openSheet();
    });
  }

  // Last, so nothing else is half-built when the sheet goes up.
  maybePrompt();

  /* Sign-in lands here: /?rsvp=1 for a guest who has not replied, /?revisit=1
     for one who has (asked once whether anything changed). Both open the RSVP
     as the full-screen sheet over the home page, so finishing or closing it
     leaves the guest on the home page. The /rsvp page used to be the landing,
     but it drew the same form in an older, boxed style. */
  if (!inline && ENTRY) openSheet();
})();
