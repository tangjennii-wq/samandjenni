// registry.js — renders the gift list on registry.html and handles
// "I'll get this". The list, who has claimed what, and the shipping note all
// come from /api/registry; nothing about the gifts is baked into the page.
(function () {
  var root = document.getElementById('sjregistry');
  if (!root) return;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function safeUrl(u) { return /^https:\/\//i.test(u || '') ? u : ''; }

  var state = null, busy = false;

  function card(it) {
    var url = safeUrl(it.url), img = safeUrl(it.image);
    var meta = [it.store, it.price].filter(Boolean).map(esc).join(' · ');
    var cls = 'reg-card' + (it.claimed ? (it.mine ? ' is-mine' : ' is-taken') : '');
    var act;
    if (it.mine) {
      act = '<div class="reg-status">You\u2019re getting this \u2661</div>' +
            (url ? '<a class="reg-btn reg-btn--go" href="' + esc(url) + '" target="_blank" rel="noopener">Buy at ' + esc(it.store || 'the store') + ' \u2192</a>' : '') +
            '<button type="button" class="reg-link" data-release="' + esc(it.id) + '">changed my mind</button>';
    } else if (it.claimed) {
      act = '<div class="reg-status reg-status--taken">Taken</div>';
    } else {
      act = '<button type="button" class="reg-btn" data-claim="' + esc(it.id) + '">I\u2019ll get this</button>' +
            (url ? '<a class="reg-link" href="' + esc(url) + '" target="_blank" rel="noopener">see it at ' + esc(it.store || 'the store') + '</a>' : '');
    }
    return '<article class="' + cls + '">' +
      '<div class="reg-shot">' + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + '</div>' +
      '<div class="reg-in"><h3>' + esc(it.title) + '</h3>' +
      (meta ? '<div class="reg-meta">' + meta + '</div>' : '') +
      (it.blurb ? '<p class="reg-blurb">' + esc(it.blurb) + '</p>' : '') +
      '<div class="reg-act">' + act + '</div></div></article>';
  }

  function charity(it) {
    var url = safeUrl(it.url);
    return '<article class="reg-give"><h3>' + esc(it.title) + '</h3>' +
      (it.blurb ? '<p class="reg-blurb">' + esc(it.blurb) + '</p>' : '') +
      (url ? '<a class="reg-btn reg-btn--go" href="' + esc(url) + '" target="_blank" rel="noopener">Donate \u2192</a>' : '') +
      '</article>';
  }

  function render(msg) {
    if (!state) { root.innerHTML = '<p class="reg-empty">' + esc(msg || 'Loading\u2026') + '</p>'; return; }
    var gifts = state.items.filter(function (i) { return i.kind === 'gift'; });
    var gives = state.items.filter(function (i) { return i.kind === 'charity'; });
    var mine = gifts.some(function (i) { return i.mine; });
    var html = '';
    if (state.intro) html += '<p class="reg-intro">' + esc(state.intro) + '</p>';
    if (msg) html += '<p class="reg-msg" role="status">' + esc(msg) + '</p>';
    if (mine && state.ship_to) {
      html += '<div class="reg-ship"><span>Where to send it</span>' + esc(state.ship_to).replace(/\n/g, '<br>') + '</div>';
    }
    if (gifts.length) html += '<div class="reg-grid">' + gifts.map(card).join('') + '</div>';
    if (gives.length) {
      html += '<h3 class="reg-sub">Or give instead</h3><div class="reg-gives">' + gives.map(charity).join('') + '</div>';
    }
    if (!gifts.length && !gives.length) html += '<p class="reg-empty">We\u2019re still putting this together \u2014 check back soon.</p>';
    root.innerHTML = html;
  }

  function call(opts) {
    return fetch('/api/registry', opts).then(function (r) {
      return r.json().then(function (j) { if (!r.ok || !j.ok) throw new Error('x'); return j; });
    });
  }

  root.addEventListener('click', function (e) {
    var c = e.target.closest('[data-claim]'), r = e.target.closest('[data-release]');
    if ((!c && !r) || busy) return;
    busy = true;
    var id = c ? c.getAttribute('data-claim') : r.getAttribute('data-release');
    (c || r).disabled = true;
    call({ method: 'POST', headers: { 'Content-Type': 'application/json' },
           body: JSON.stringify({ item: id, claim: !!c }) })
      .then(function (j) {
        var it = j.items.filter(function (i) { return i.id === id; })[0];
        state = j;
        render(c && it && !it.mine ? 'Someone got to that one just before you \u2014 sorry!' : '');
      })
      .catch(function () { render('That didn\u2019t save \u2014 please try again.'); })
      .then(function () { busy = false; });
  });

  render();
  call({ method: 'GET' })
    .then(function (j) { state = j; render(); })
    .catch(function () { render('We couldn\u2019t load the registry \u2014 please refresh.'); });
})();
