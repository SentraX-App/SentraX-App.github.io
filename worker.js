// Sentra-X SOS: sends the caregiver SMS and email. Monthly SOS SMS limits by plan are enforced here.
// Email is never limited. Keep SOS in step with SOS_SMS in plans.js.
const SOS = { free: 6, normal: 20, duo: 25, family: 30, basic: 20, premium: 25, pro: 30, advanced: 30, familyplus: 30 };
const PROJECT = 'sentra-x', STATE_PHONE = '2348002200223', ANON_PHONE_MONTH = 6, ANON_DAY = 30;
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, X-Sentra-Secret' };
const json = (o, s) => new Response(JSON.stringify(o), { status: s || 200, headers: { ...cors, 'Content-Type': 'application/json' } });
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const part = s => JSON.parse(new TextDecoder().decode(bytes(s)));

async function verify(token) {
  try {
    const p = String(token || '').split('.'); if (p.length !== 3) return null;
    const head = part(p[0]), body = part(p[1]);
    const jwks = await (await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')).json();
    const jwk = jwks.keys.find(k => k.kid === head.kid); if (!jwk || head.alg !== 'RS256') return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(p[2]), new TextEncoder().encode(p[0] + '.' + p[1]));
    if (!ok || body.aud !== PROJECT || body.iss !== 'https://securetoken.google.com/' + PROJECT || body.exp * 1000 <= Date.now()) return null;
    return body.sub || null;
  } catch (e) { return null; }
}
// Reads the plan with the person's own sign-in, so no service account is needed.
async function doc(path, token) {
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, { headers: { Authorization: 'Bearer ' + token } });
  if (r.status === 404 || r.status === 403) return null;
  if (!r.ok) throw new Error('firestore ' + r.status);
  return (await r.json()).fields || {};
}
const live = e => e && e.status?.stringValue === 'active' && Number(e.expiresAt?.integerValue || e.expiresAt?.doubleValue || 0) > Date.now() && SOS[e.plan?.stringValue];
async function monthLimit(uid, token) {
  try {
    const own = await doc('entitlements/' + uid, token);
    if (live(own)) return SOS[own.plan.stringValue];
    const owner = (await doc('memberOf/' + uid, token))?.ownerUid?.stringValue;
    if (owner) { const e = await doc('entitlements/' + owner, token); if (live(e)) return SOS[e.plan.stringValue]; }
    return SOS.free;
  } catch (e) { return 30; }   // plan unknown: never short-change an emergency
}
// Returns a function that records the text, or null when the limit is reached.
async function room(env, key, max) {
  try {
    const used = Number(await env.LIMITS.get(key)) || 0;
    if (used >= max) return null;
    return () => env.LIMITS.put(key, String(used + 1), { expirationTtl: 3456000 });
  } catch (e) { return async () => {}; }
}
// Compares without stopping at the first different character, so the secret cannot be guessed from response timing.
function same(a, b) {
  a = String(a || ''); b = String(b || '');
  if (!b) return false;
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}
// Email used to have no limit at all. Since the shared secret ships inside the app, anyone could use it to send mail through this
// address, so email is now capped per recipient, per signed-in person, and (for old app copies with no sign-in) per day overall.
async function mailAllow(env, token, email) {
  const now = new Date(Date.now() + 3600000).toISOString(), month = now.slice(0, 7), day = now.slice(0, 10);
  const to = email.toLowerCase().replace(/[^a-z0-9@._+-]/g, '').slice(0, 120);
  const uid = await verify(token);
  const slots = [await room(env, `sos:${month}:er:${to}`, 40)];
  slots.push(uid ? await room(env, `sos:${month}:e:${uid}`, 120) : await room(env, `sos:${day}:eanon`, 60));
  return slots;
}
async function allow(env, token, phone) {
  const now = new Date(Date.now() + 3600000).toISOString(), month = now.slice(0, 7), day = now.slice(0, 10);
  const uid = await verify(token);
  if (uid) {
    if (phone === STATE_PHONE) return [await room(env, `sos:${day}:state:${uid}`, 3)];
    return [await room(env, `sos:${month}:u:${uid}`, await monthLimit(uid, token))];
  }
  // Older app copies send no sign-in: tightly capped per number and for everyone together.
  return [await room(env, `sos:${month}:p:${phone}`, phone === STATE_PHONE ? 50 : ANON_PHONE_MONTH), await room(env, `sos:${day}:anon`, ANON_DAY)];
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: cors });
    if (!same(request.headers.get('X-Sentra-Secret'), env.SOS_SHARED_SECRET)) return new Response('Unauthorized', { status: 401, headers: cors });
    try {
      const body = await request.json();
      let phone = String(body.phone || '').replace(/[^0-9]/g, '');
      if (phone.startsWith('0')) phone = '234' + phone.slice(1);
      if (phone && !phone.startsWith('234')) phone = '234' + phone;
      const email = String(body.email || '').trim(), name = String(body.name || 'A Sentra-X user').trim().slice(0, 80), message = String(body.message || '').trim().slice(0, 480);
      if (!message || (!phone && !email)) return json({ error: 'message and at least one of phone or email are required.' }, 400);

      async function sms() {
        if (!phone) return null;
        try {
          const slots = await allow(env, body.idToken, phone);
          if (slots.includes(null)) return { ok: false, limited: true, detail: 'SOS text limit reached' };
          const r = await fetch('https://api.ng.termii.com/api/sms/send', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ to: phone, from: env.TERMII_SENDER_ID, sms: message, type: 'plain', channel: 'dnd', api_key: env.TERMII_API_KEY }) });
          const d = await r.json(), ok = r.ok && (!d.code || d.code === 'ok');
          if (ok) await Promise.all(slots.map(f => f().catch(() => {})));
          else console.error('Termii rejected the SMS:', JSON.stringify(d));
          return { ok, detail: d };
        } catch (e) { return { ok: false, detail: e.message }; }
      }
      async function mail() {
        if (!email) return null;
        if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(email) || email.length > 254) return { ok: false, detail: 'invalid email address' };
        try {
          const mslots = await mailAllow(env, body.idToken, email);
          if (mslots.includes(null)) return { ok: false, limited: true, detail: 'SOS email limit reached' };
          const r = await fetch('https://api.emailjs.com/api/v1.0/email/send', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ service_id: env.EMAILJS_SERVICE_ID, template_id: env.EMAILJS_TEMPLATE_ID, user_id: env.EMAILJS_PUBLIC_KEY, accessToken: env.EMAILJS_PRIVATE_KEY,
              template_params: { to_email: email, patient_name: name, caregiver_name: 'Emergency Alert', alert_message: message } }) });
          if (r.ok) await Promise.all(mslots.map(f => f().catch(() => {})));
          return { ok: r.ok, detail: await r.text() };
        } catch (e) { return { ok: false, detail: e.message }; }
      }
      const [s, m] = await Promise.all([sms(), mail()]);
      const any = !!((s && s.ok) || (m && m.ok));
      return json({ ok: any, sms: s, email: m }, any ? 200 : 502);
    } catch (err) { console.error('SOS worker error:', err.message); return json({ error: 'Something went wrong.' }, 500); }
  }
};
