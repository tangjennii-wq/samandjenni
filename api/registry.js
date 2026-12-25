// api/registry.js — the gift registry.
//
// GET  -> the list (gifts, charities, which gifts are taken, the shipping note)
// POST -> { item, claim:true|false } marks a gift as "I'm getting this", or undoes it
//
// Same rule as api/rsvp.js: the page never says who it is. The sign-in cookie
// does, and Postgres checks it against the guest list before answering.

const SB_URL = 'https://aybkcrmbdvuxenljqkab.supabase.co';
const SB_KEY = 'sb_publishable_RzS1uAPwarXf0b7S-uB-1w_4fHKWgIX';

async function rpc(fn, args) {
  const r = await fetch(SB_URL + '/rest/v1/rpc/' + fn, {
    method: 'POST',
    headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!r.ok) throw new Error(fn + ' ' + r.status + ' ' + (await r.text()));
  return r.json();
}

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
  const who = (cookies(req.headers.cookie).sj_guest || '').trim();
  if (!who) return send(res, 401, { error: 'not signed in' });

  try {
    if (req.method === 'GET') {
      const out = await rpc('registry_list', { p_key: who });
      return send(res, out && out.ok ? 200 : 403, out || { ok: false });
    }
    if (req.method === 'POST') {
      let body = req.body || {};
      if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
      const item = String(body.item || '');
      if (!/^[0-9a-f-]{36}$/i.test(item)) return send(res, 400, { error: 'bad item' });
      const out = await rpc('registry_claim', { p_key: who, p_item: item, p_claim: body.claim !== false });
      return send(res, out && out.ok ? 200 : 403, out || { ok: false });
    }
    return send(res, 405, { error: 'GET or POST' });
  } catch (e) {
    console.error('[registry] failed:', String((e && e.message) || e));
    return send(res, 502, { error: 'could not reach the registry' });
  }
}
