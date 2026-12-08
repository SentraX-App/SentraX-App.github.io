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
// A page that belongs to the other address is redirected there (query string kept), so nobody
// ends up on a page that is signed in somewhere else. Hosts with no partners./care. prefix
// (the apex domain, *.workers.dev previews, localhost) serve every page exactly as before.

const SUB = /^(partners|care)\.(.+)$/i;

// Which page each public path serves, and which address owns it.
const PARTNER_PATHS = { '/': '/b2b.html', '/portal': '/partner.html', '/register': '/partner.html', '/partner.html': '/partner.html', '/b2b.html': '/b2b.html' };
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

function hop(url, role, root, path) {
  const u = new URL(url);
  u.hostname = role + '.' + root;
  u.pathname = path;
  return Response.redirect(u.toString(), 302);   // 302 (not 301) so a later change of plan is never stuck in browser caches
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname.replace(/\/+$/, '') || '/';
    const m = SUB.exec(url.hostname);
    const role = m ? m[1].toLowerCase() : null;   // 'partners', 'care' or null
    const root = m ? m[2] : null;

    if (role === 'partners') {
      if (PARTNER_PATHS[p]) {
        const res = await asset(env, request, url, PARTNER_PATHS[p]);
        return PARTNER_PATHS[p] === '/b2b.html' ? res : privatise(res);   // the B2B front page stays public and searchable; the portal does not
      }
      // Clinical-staff pages live on the care address.
      if (p === '/care' || p === '/care.html') return hop(url, 'care', root, '/');
      return env.ASSETS.fetch(request);
    }

    if (role === 'care') {
      if (CARE_PATHS[p]) return privatise(await asset(env, request, url, CARE_PATHS[p]));
      // Organisation pages live on the partners address.
      if (p === '/portal' || p === '/register' || p === '/partner.html') return hop(url, 'partners', root, p === '/partner.html' ? '/portal' : p);
      if (p === '/b2b.html') return hop(url, 'partners', root, '/');
      return env.ASSETS.fetch(request);
    }

    // Apex domain, previews and local development: same behaviour as before.
    if (p === '/portal') return asset(env, request, url, '/partner.html');
    if (p === '/care') return asset(env, request, url, '/care.html');
    return env.ASSETS.fetch(request);
  },
};
