// api/babysit.js — a guest asks for a babysitter. Identity comes from the
// sign-in cookie, never from the page (see api/rsvp.js).

const SB_URL = 'https://aybkcrmbdvuxenljqkab.supabase.co';
const SB_KEY = 'sb_publishable_RzS1uAPwarXf0b7S-uB-1w_4fHKWgIX';
const NIGHTS = ['thursday', 'friday', 'saturday', 'sunday'];

function cookies(header) {
  const out = {};
  (header || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > -1) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}

function send(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  const who = (cookies(req.headers.cookie).sj_guest || '').trim();
  if (!who) return send(res, 401, { error: 'not signed in' });

  let body = req.body || {};
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const nights = (Array.isArray(body.nights) ? body.nights : []).filter((n) => NIGHTS.indexOf(n) > -1);
  const kids = parseInt(body.kids, 10);
  if (!nights.length || !(kids >= 1)) return send(res, 400, { error: 'missing details' });

  try {
    const r = await fetch(SB_URL + '/rest/v1/rpc/babysit_request', {
      method: 'POST',
      headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_key: who, p_kids: kids, p_ages: String(body.ages || ''),
                             p_nights: nights, p_notes: String(body.notes || '') }),
    });
    if (!r.ok) throw new Error('babysit_request ' + r.status + ' ' + (await r.text()));
    const out = await r.json();
    return send(res, out && out.ok ? 200 : 403, out || { ok: false });
  } catch (e) {
    console.error('[babysit] failed:', String((e && e.message) || e));
    return send(res, 502, { error: 'could not save' });
  }
}
