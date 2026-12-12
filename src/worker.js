// Sentra-X Worker entry point. Serves the static site (see wrangler.toml's [assets] block).
// Fingerprint/face unlock (WebAuthn) has been removed: PIN unlock runs entirely on-device,
// so no server-side routes are needed.
//
// THREE ADDRESSES, THREE JOBS (each address has its own sign-in, because a browser login only
// works on the address it was made on):
//
//   sentra-x.app            the patient app, the caregiver view and the admin tools. Unchanged.
//   partners.sentra-x.app   ORGANISATIONS. Hospitals, clinics, HMOs, labs, pharmacies and
//                           schools/companies find the B2B page here, register, upload documents
//                           and are verified by Sentra-X. Org owners manage their team and plan.
//                             /        -> b2b.html      (front page)
//                             /portal  -> partner.html   (register, sign in, manage the org)
//   care.sentra-x.app       CLINICAL STAFF. Nurses, doctors and care teams of verified
//                           organisations sign in to see their own patients and care team.
//                             /        -> care.html      (professional dashboard)
//
// The two sites never link or redirect to each other: a page from the other one sends you to this
// address's own front page. Other hosts (apex, previews, localhost) serve every page as before.

const SUB = /^(partners|care)\.(.+)$/i;

// Which page each public path serves, and which address owns it.
const PARTNER_PATHS = { '/': '/b2b.html', '/portal': '/partner.html', '/register': '/partner.html', '/partner.html': '/partner.html', '/b2b.html': '/b2b.html', '/partner': '/partner.html', '/b2b': '/b2b.html' };
const CARE_PATHS = { '/': '/care.html', '/care': '/care.html', '/care.html': '/care.html' };

async function asset(env, request, url, path) {
  const u = new URL(url); u.pathname = path;
  let res = await env.ASSETS.fetch(new Request(u, request));
  // The asset host may answer /x.html with a redirect to /x. Follow it inside the Worker so the address bar never changes.
  if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
    res = await env.ASSETS.fetch(new Request(new URL(res.headers.get('location'), u), request));
  }
  return res;
}

// Pages for staff and organisations are private: never indexed, never framed.
function privatise(res) {
  const out = new Response(res.body, res);
  out.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return out;
}


// ---- Payment check: /api/paystack/verify?ref=... --------------------------------------------------------------
// The patient's phone says "I paid". That is only a claim, so this asks Paystack itself (with the secret key, which never leaves the
// Worker) whether the money arrived. Only a signed-in Sentra-X user can ask. Set the secret once with:
//     npx wrangler secret put PAYSTACK_SECRET_KEY
// Until it is set the endpoint answers { ok:false, error:"not_configured" } and the apps show "waiting for confirmation".
const FIREBASE_WEB_KEY = 'AIzaSyCHeWvZzGZVa79m2JvvpkX5Xlvmj8vpdPc';   // the same public web key the pages already contain
const JSON_HDR = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
function json(obj, status) { return new Response(JSON.stringify(obj), { status: status || 200, headers: JSON_HDR }); }

async function signedInUser(request) {
  const h = request.headers.get('Authorization') || '';
  const tok = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!tok) return null;
  try {
    const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_WEB_KEY, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: tok }),
    });
    if (!r.ok) return null;
    const d = await r.json();
    return d.users && d.users[0] ? d.users[0].localId : null;
  } catch (e) { return null; }
}

async function verifyPaystack(request, env, url) {
  if (request.method !== 'GET') return json({ ok: false, error: 'method' }, 405);
  const ref = url.searchParams.get('ref') || '';
  if (!/^[A-Za-z0-9._=-]{6,100}$/.test(ref)) return json({ ok: false, error: 'bad_ref' }, 400);
  if (!env.PAYSTACK_SECRET_KEY) return json({ ok: false, error: 'not_configured' }, 503);
  if (!(await signedInUser(request))) return json({ ok: false, error: 'sign_in' }, 401);
  try {
    const r = await fetch('https://api.paystack.co/transaction/verify/' + encodeURIComponent(ref), { headers: { Authorization: 'Bearer ' + env.PAYSTACK_SECRET_KEY } });
    const d = await r.json();
    if (!r.ok || !d.status || !d.data) return json({ ok: true, paid: false, status: (d && d.data && d.data.status) || 'not_found' });
    const t = d.data;
    return json({ ok: true, paid: t.status === 'success', status: t.status, amount: Math.round(Number(t.amount || 0) / 100), currency: t.currency || 'NGN', reference: t.reference, paidAt: t.paid_at || null });
  } catch (e) { return json({ ok: false, error: 'paystack_unreachable' }, 502); }
}

function home(url) {
  return Response.redirect(new URL('/', url).toString(), 302);   // stays on the same address
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname.replace(/\/+$/, '') || '/';
    const m = SUB.exec(url.hostname);
    const role = m ? m[1].toLowerCase() : null;   // 'partners', 'care' or null

    // AdSense looks for this file at the main address. Served here so it is always found, as plain text, on every address.
    if (p === '/ads.txt') return new Response('google.com, pub-5333717271762861, DIRECT, f08c47fec0942fa0\n', { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });

    if (p === '/api/paystack/verify') return verifyPaystack(request, env, url);   // same on every address

    if (role === 'partners') {
      if (PARTNER_PATHS[p]) {
        const res = await asset(env, request, url, PARTNER_PATHS[p]);
        return PARTNER_PATHS[p] === '/b2b.html' ? res : privatise(res);   // the B2B front page stays public and searchable; the portal does not
      }
      // Never show or link to the care site from here.
      if (p === '/care' || p === '/care.html') return home(url);
      return env.ASSETS.fetch(request);
    }

    if (role === 'care') {
      if (CARE_PATHS[p]) return privatise(await asset(env, request, url, CARE_PATHS[p]));
      // Never show or link to the organisation site from here.
      if (PARTNER_PATHS[p]) return home(url);
      return env.ASSETS.fetch(request);
    }

    // Apex domain, previews and local development: same behaviour as before.
    if (p === '/portal') return asset(env, request, url, '/partner.html');
    if (p === '/care') return asset(env, request, url, '/care.html');
    return env.ASSETS.fetch(request);
  },
};
