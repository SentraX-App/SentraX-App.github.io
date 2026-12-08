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

function home(url) {
  return Response.redirect(new URL('/', url).toString(), 302);   // stays on the same address
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname.replace(/\/+$/, '') || '/';
    const m = SUB.exec(url.hostname);
    const role = m ? m[1].toLowerCase() : null;   // 'partners', 'care' or null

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
