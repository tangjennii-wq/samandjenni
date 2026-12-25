// babysit.js — the "Can I get a babysitter?" form on the FAQ page.
(function () {
  var f = document.getElementById('sjsit');
  if (!f) return;
  var msg = f.querySelector('.sit-msg'), btn = f.querySelector('.sit-send');
  function say(t) { msg.textContent = t; msg.hidden = !t; }

  if (location.hash === '#babysitter') {
    var d = document.getElementById('babysitter');
    if (d) d.open = true;
  }

  f.addEventListener('input', function () { say(''); });

  f.addEventListener('submit', function (e) {
    e.preventDefault();
    var nights = [].slice.call(f.querySelectorAll('.sit-nights input:checked')).map(function (i) { return i.value; });
    var kids = parseInt(document.getElementById('sitKids').value, 10);
    if (!nights.length) return say('Pick at least one night.');
    if (!(kids >= 1)) return say('How many kids?');
    btn.disabled = true; say('');
    fetch('/api/babysit', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nights: nights, kids: kids,
        ages: document.getElementById('sitAges').value, notes: document.getElementById('sitNotes').value }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.ok) throw new Error('x'); }); })
      .then(function () {
        f.innerHTML = '<p class="sit-done">Got it \u2661 We\u2019ll be in touch about a sitter.</p>';
      })
      .catch(function () { btn.disabled = false; say('That didn\u2019t send \u2014 please try again.'); });
  });
})();
