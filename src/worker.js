// Sentra-X Worker entry point. Serves the static site (see wrangler.toml's
// [assets] block). Fingerprint/face unlock (WebAuthn) has been removed —
// PIN unlock runs entirely on-device, so no server-side routes are needed.
//
// ADDED: one partner address for hospitals, HMOs and labs. On partners.sentra-x.app
// the front page is the B2B page (b2b.html), and /portal is the partner portal
// (partner.html). Every other host and path is served exactly as before.

const PARTNER_HOST = /^partners\./i;
const CARE_HOST = /^care\./i;               // care.sentra-x.app: the home-care dashboard for nurses and doctors (ADDED)

async function asset(env, request, url, path) {
  const u = new URL(url); u.pathname = path;
  let res = await env.ASSETS.fetch(new Request(u, request));
  // The asset host may answer /x.html with a redirect to /x. Follow it inside the Worker so the address bar never changes.
  if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
    res = await env.ASSETS.fetch(new Request(new URL(res.headers.get('location'), u), request));
  }
  return res;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname.replace(/\/+$/, '') || '/';
    // Both addresses serve both pages, so a person is never moved to another address (a login only works on the address it was made on).
    // care.sentra-x.app opens on the care dashboard; partners.sentra-x.app opens on the partner page. /portal and /care work on either.
    if (p === '/portal') return asset(env, request, url, '/partner.html');
    if (p === '/care' || (CARE_HOST.test(url.hostname) && p === '/')) return asset(env, request, url, '/care.html');
    if (PARTNER_HOST.test(url.hostname) && p === '/') return asset(env, request, url, '/b2b.html');
    return env.ASSETS.fetch(request);
  },
};
