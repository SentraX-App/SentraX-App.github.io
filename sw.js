const CACHE_NAME = 'sentrax-release-fix-20261129';
const OFFLINE_FALLBACK = '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sentra-X</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0f172a;color:#f1f5f9;font-family:-apple-system,sans-serif;text-align:center;padding:24px;}div{max-width:320px;}h2{margin:0 0 10px;}p{color:#94a3b8;font-size:14px;line-height:1.6;}button{margin-top:18px;background:#3b82f6;color:#fff;border:none;padding:13px 26px;border-radius:12px;font-weight:700;font-size:15px;}</style></head><body><div><h2>Sentra-X</h2><p>Couldn\'t connect this time. Check your signal and try again.</p><button onclick="location.reload()">Retry</button></div></body></html>';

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
  'articles-public.html',
  'library.css',
  'style.css',
  'medical-ui.css',
  'medical-ui.js',
  'script.js',
  'hr-scanner.js',
  'articles.js',
  'auth.js',
  'ads.js',
  'rewards.js',
  'store.js',
  'plans.js',
  'back-nav.js',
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

self.addEventListener('install', function (event) {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.all(
        CORE_ASSETS.map(function (url) {
          return fetch(url, { cache: 'reload' }).then(function (response) {
            if (response && response.ok) return cache.put(url, response);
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

  // Video is streamed straight from the network. It is large and uses range requests, so it is
  // never copied into the app cache.
  if (/\.(mp4|webm)$/i.test(new URL(request.url).pathname) || request.headers.has('range')) {
    return;
  }

  if (request.mode === 'navigate') {
    const url = new URL(request.url);
    const isAppShell = url.pathname === '/' || url.pathname.endsWith('/index.html');
    const isCaregiverPage = url.pathname.endsWith('/caregiver.html');
    const isDownloadPage = url.pathname.endsWith('/download.html') || /\/download\/?$/.test(url.pathname);
    const isPrivacyPage = url.pathname.endsWith('/privacy.html');
    const cacheKey = isAppShell ? 'index.html' : (/\/download\/?$/.test(url.pathname) ? 'download.html' : url.pathname.replace(/^\//, ''));

    if (isAppShell) {
      // Stale-while-revalidate: show the cached shell instantly so the app
      // opens fast every time, then quietly refresh the cache in the
      // background for the next open. Trade-off: a fresh push may take one
      // extra app-open to actually appear on screen.
      event.respondWith(
        caches.match(cacheKey, { ignoreSearch: true }).then(function (cached) {
          const networkFetch = fetch(request).then(function (response) {
            if (response && response.ok) { const copy = response.clone(); caches.open(CACHE_NAME).then(function (cache) { cache.put(cacheKey, copy); }); }
            return response;
          }).catch(function () { return null; });

          // Keep the service worker alive until the background refresh
          // actually finishes, so the cache reliably gets updated even
          // after we've already responded from cache.
          event.waitUntil(networkFetch);

          return cached || networkFetch.then(function (r) { return r || new Response(OFFLINE_FALLBACK, { headers: { 'Content-Type': 'text/html' } }); });
      })
      );
      return;
    }

    event.respondWith(
      fetch(request).then(function (response) {
        if (response && response.ok) { const copy = response.clone(); caches.open(CACHE_NAME).then(function (cache) { cache.put(cacheKey, copy); }); }
        return response;
      }).catch(function () {
        return caches.match(cacheKey, { ignoreSearch: true }).then(function (cached) {
          if (cached) return cached;
          // The app shell, caregiver page, download page, and privacy page
          // are all static shells (download.html and privacy.html don't
          // pull any live data at all), so serving the cached HTML is safe
          // even when the network request itself fails — a brief mobile
          // signal drop shouldn't dump the user onto the browser's raw
          // "can't be reached" error page.
          if (isCaregiverPage) {
            return caches.match('caregiver.html', { ignoreSearch: true }).then(function (shell) {
              return shell || new Response(OFFLINE_FALLBACK, { headers: { 'Content-Type': 'text/html' } });
            });
          }
          if (isDownloadPage) {
            return caches.match('download.html', { ignoreSearch: true }).then(function (shell) {
              return shell || new Response(OFFLINE_FALLBACK, { headers: { 'Content-Type': 'text/html' } });
            });
          }
          if (isPrivacyPage) {
            return caches.match('privacy.html', { ignoreSearch: true }).then(function (shell) {
              return shell || new Response(OFFLINE_FALLBACK, { headers: { 'Content-Type': 'text/html' } });
            });
          }
          return Response.error();
        });
      })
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
