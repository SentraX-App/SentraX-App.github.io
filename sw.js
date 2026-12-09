const CACHE_NAME = 'sentrax-sw-fix-20261209h';
const OFFLINE_FALLBACK = '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sentra-X</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0f172a;color:#f1f5f9;font-family:-apple-system,Roboto,sans-serif;text-align:center;padding:24px;}div{max-width:320px;}h2{margin:0 0 10px;}p{color:#94a3b8;font-size:14px;line-height:1.6;}button{margin-top:18px;background:#3b82f6;color:#fff;border:none;padding:13px 26px;border-radius:12px;font-weight:700;font-size:15px;}</style></head><body><div><h2>Sentra-X</h2><p>Couldn\'t connect this time. Check your signal. It will try again by itself, or tap Retry.</p><button onclick="location.reload()">Retry</button></div><script>window.addEventListener("online",function(){location.reload()});setInterval(function(){if(navigator.onLine)location.reload()},12000)</script></body></html>';

const CORE_ASSETS = [
  './',
  'index.html',
  'caregiver.html',
  'download.html',
  'privacy.html',
  'exergame.html',
  'quest-sync.js',
  'med-final-warning.js',
  'dance.html',
  'dance-3d.js',
  'articles-public.html',
  'library.css',
  'style.css',
  'medical-ui.css',
  'medical-ui.js',
  'script.js',
  'hr-scanner.js',
  'articles.js',
  'auth.js',
  'app-lock.js',
  'ads.js',
  'rewards.js',
  'store.js',
  'plans.js',
  'back-nav.js',
  'native-shim.js',
  'ui-fixes.js',
  'ui-fixes.css',
  'quest-3d.js',
  'quest-vr.js',
  'pharmacies.html',
  'mycare.html',
  'pharmacy.html',
  'deliveries.html',
  'delivery-core.js',
  'labs.html',
  'care-favs.js',
  'subpage-nav.js',
  'care.html',
  'care-vitals.js',
  'moves-library.js',
  'passport-records.js',
  'records-scan.js',
  'passport-tidy.js',
  'referral.js',
  'dashboard.js',
  'passport-scan.js',
  'terms.html',
  'about.html',
  'contact.html',
  'editorial-policy.html',
  'delete-account.html',
  'voice.js',
  'sw-update.js',
  'manifest.json',
  'logo-header.png',
  'icon-192-1.png',
  'icon-512.png'
];

// ---------------------------------------------------------------------
// Why this block exists (the "Webpage not available / net::ERR_FAILED" screen):
// the host answers /index.html with a redirect to /. fetch() follows that
// redirect quietly, so the copy saved in the cache is flagged "redirected".
// Browsers refuse to open a redirected response as a page, so the next time
// the app opened it was served that saved copy and failed with ERR_FAILED, and
// the phone's own error page has no Retry button. cleanResponse() re-wraps any
// redirected response as a plain one, and navigations now always end in a real
// page (cached copy, or the retry page), never in a network error.
// ---------------------------------------------------------------------
function cleanResponse(response) {
  if (!response || !response.redirected) return Promise.resolve(response);
  return response.blob().then(function (body) {
    return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
  });
}

function offlinePage() {
  return new Response(OFFLINE_FALLBACK, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

// The cache keys a page might have been saved under: /dance can be saved as
// "dance" or "dance.html", the home page as "index.html" or "./".
function pageKeys(url) {
  const p = url.pathname.replace(/^\/+|\/+$/g, '');
  if (!p || p === 'index.html') return ['index.html', './'];
  const base = p.replace(/\.html$/, '');
  const keys = [p, base + '.html', base];
  return keys.filter(function (k, i) { return keys.indexOf(k) === i; });
}

function cachedPage(keys) {
  return keys.reduce(function (chain, key) {
    return chain.then(function (hit) { return hit || caches.match(key, { ignoreSearch: true }); });
  }, Promise.resolve(null)).then(cleanResponse);
}

self.addEventListener('install', function (event) {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.all(
        CORE_ASSETS.map(function (url) {
          return fetch(url, { cache: 'reload' }).then(function (response) {
            if (response && response.ok) return cleanResponse(response).then(function (clean) { return cache.put(url, clean); });
          }).catch(function () {});
        })
      );
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(
        names.filter(function (n) { return n !== CACHE_NAME; })
             .map(function (n) { return caches.delete(n); })
      );
    })
  );
  self.clients.claim();
});

// Fires when a push message actually arrives from the server — this is
// the piece that makes a notification appear even with the app fully
// closed, not just backgrounded. Was referenced as if it already existed
// but didn't; this is genuinely new, added alongside everything above,
// not replacing any of it.
self.addEventListener('push', function (event) {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { body: event.data ? event.data.text() : '' }; }
  const title = data.title || 'Sentra-X';
  const options = {
    body: data.body || '',
    icon: 'icon-192-1.png',
    badge: 'icon-192-1.png',
    vibrate: [200, 100, 200, 100, 200],
    requireInteraction: true,
    data: { url: data.url || './' }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

// Best-effort reminder while the app is fully closed, on the (currently
// Chrome/Edge-on-Android-only) browsers that support Periodic Background
// Sync -- see script.js's registerMedBackgroundSync() for the registration
// side and its real-world support caveats. A service worker has no access
// to localStorage, so this reads the small IndexedDB mirror script.js keeps
// updated (at most ~60s stale) instead.
self.addEventListener('periodicsync', function (event) {
  if (event.tag !== 'sentrax-med-check') return;
  event.waitUntil(checkDueMedsInBackground());
});

function openBgKv() {
  return new Promise(function (resolve, reject) {
    const req = indexedDB.open('sentrax-bg', 1);
    req.onupgradeneeded = function () { req.result.createObjectStore('kv'); };
    req.onsuccess = function () { resolve(req.result); };
    req.onerror = function () { reject(req.error); };
  });
}
function bgKvGet(db, key) {
  return new Promise(function (resolve) {
    const tx = db.transaction('kv', 'readonly');
    const r = tx.objectStore('kv').get(key);
    r.onsuccess = function () { resolve(r.result); };
    r.onerror = function () { resolve(undefined); };
  });
}
function bgKvPut(db, key, val) {
  return new Promise(function (resolve) {
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').put(val, key);
    tx.oncomplete = function () { resolve(); };
  });
}

async function checkDueMedsInBackground() {
  try {
    const db = await openBgKv();
    const meds = (await bgKvGet(db, 'meds')) || [];
    const medLogs = (await bgKvGet(db, 'medLogs')) || {};
    const notified = (await bgKvGet(db, 'notifiedDue')) || {};
    const now = new Date();
    // Must match script.js's localDateStr() exactly (device-local calendar
    // day, not toISOString's UTC day) or this silently looks at the wrong
    // day's log near midnight -- see localDateStr()'s own comment for why
    // that distinction matters for Nigeria's UTC+1.
    const todayKey = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const todayLog = medLogs[todayKey] || {};
    const due = meds.filter(function (m) {
      if (!m.time) return false;
      const parts = m.time.split(':');
      const mins = parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
      return mins <= nowMin && !todayLog[m.id];
    });
    if (!due.length) return;
    const dueKey = todayKey + ':' + due.map(function (m) { return m.id; }).sort().join(',');
    if (notified[dueKey]) return;
    const names = due.map(function (m) { return m.name + ' (' + m.time + ')'; }).join(', ');
    await self.registration.showNotification('Sentra-X reminder', {
      body: 'Time for: ' + names,
      icon: 'icon-192-1.png',
      badge: 'icon-192-1.png',
      vibrate: [200, 100, 200, 100, 200],
      requireInteraction: true
    });
    notified[dueKey] = true;
    await bgKvPut(db, 'notifiedDue', notified);
  } catch (e) { /* best effort only -- never throw inside a periodicsync handler */ }
}

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clients) {
      for (let i = 0; i < clients.length; i++) {
        if ('focus' in clients[i]) return clients[i].focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    })
  );
});

self.addEventListener('fetch', function (event) {
  const request = event.request;

  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) {
    return;
  }

  // Payment checks (/api/...) are always asked live and never saved, so an old answer can never be shown as a new one.
  if (new URL(request.url).pathname.indexOf('/api/') === 0) {
    return;
  }

  // Video is streamed straight from the network. It is large and uses range requests, so it is
  // never copied into the app cache.
  if (/\.(mp4|webm)$/i.test(new URL(request.url).pathname) || request.headers.has('range')) {
    return;
  }

  if (request.mode === 'navigate') {
    const url = new URL(request.url);
    const keys = pageKeys(url);
    const isAppShell = keys[0] === 'index.html';
    const cacheKey = isAppShell ? 'index.html' : (/\/download\/?$/.test(url.pathname) ? 'download.html' : url.pathname.replace(/^\//, ''));

    if (isAppShell) {
      // Stale-while-revalidate: show the cached shell instantly so the app
      // opens fast every time, then quietly refresh the cache in the
      // background for the next open. Trade-off: a fresh push may take one
      // extra app-open to actually appear on screen.
      event.respondWith(
        cachedPage(keys).then(function (cached) {
          const networkFetch = fetch(request).then(function (response) {
            if (response && response.ok) { const copy = response.clone(); caches.open(CACHE_NAME).then(function (cache) { cache.put(cacheKey, copy); }); }
            return response;
          }).catch(function () { return null; });

          // Keep the service worker alive until the background refresh
          // actually finishes, so the cache reliably gets updated even
          // after we've already responded from cache.
          try { event.waitUntil(networkFetch); } catch (e) { /* respondWith already keeps it alive */ }

          return cached || networkFetch.then(function (r) { return r || offlinePage(); });
        }).catch(function () { return offlinePage(); })
      );
      return;
    }

    event.respondWith(
      fetch(request).then(function (response) {
        if (response && response.ok) { const copy = response.clone(); caches.open(CACHE_NAME).then(function (cache) { cache.put(cacheKey, copy); }); }
        // The host itself is struggling (5xx): prefer a saved copy if there is one.
        if (response && response.status >= 500) return cachedPage(keys).then(function (cached) { return cached || response; });
        return response;
      }).catch(function () {
        // Network failed. Any page we have saved is served (a brief signal drop
        // shouldn't dump the user onto the browser's raw "can't be reached"
        // page); otherwise show the retry page. Never a bare network error.
        return cachedPage(keys).then(function (cached) { return cached || offlinePage(); });
      }).catch(function () { return offlinePage(); })
    );
    return;
  }

  event.respondWith(
    fetch(request).then(function (response) {
      if (response && response.ok) { const copy = response.clone(); caches.open(CACHE_NAME).then(function (cache) { cache.put(request, copy); }); }
      return response;
    }).catch(function () {
      return caches.match(request, { ignoreSearch: true }).then(function (cached) {
        return cached || Response.error();
      });
    })
  );
});
