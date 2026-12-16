const CACHE_NAME = 'sentrax-sw-20261215-fresh15';
const VIDEO_CACHE = 'sentrax-video-v1';   // kept across app updates (see activate)
const SHELL_NETWORK_WAIT_MS = 1200; // how long the home page waits for the network before using the saved copy
const OFFLINE_FALLBACK = '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sentra-X</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0f172a;color:#f1f5f9;font-family:-apple-system,Roboto,sans-serif;text-align:center;padding:24px;}div{max-width:320px;}h2{margin:0 0 10px;}p{color:#94a3b8;font-size:14px;line-height:1.6;}button{margin-top:18px;background:#3b82f6;color:#fff;border:none;padding:13px 26px;border-radius:12px;font-weight:700;font-size:15px;}</style></head><body><div><h2>Sentra-X</h2><p>Couldn\'t connect this time. Check your signal. It will try again by itself, or tap Retry.</p><button onclick="location.reload()">Retry</button></div><script>window.addEventListener("online",function(){location.reload()});setInterval(function(){if(navigator.onLine)location.reload()},12000)</script></body></html>';

const CORE_ASSETS = [
  './',
  'index.html',
  'caregiver.html',
  'download.html',
  'privacy.html',
  'help.html',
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
  'labs.html',
  'care-favs.js',
  'sx-delivery.js',
  'subpage-nav.js',
  'care.html',
  'care-vitals.js',
  'care-share.js',
  'care-ui.css',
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
  'video-seek.js',
  'forgot-password.js',
  'pulse-timer.js',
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

// Saving a copy happens after the page has already been handed to the app. waitUntil keeps the worker alive for it, and is
// wrapped so a refusal there can never turn a good page into an error.
function keepAlive(event, promise) {
  try { event.waitUntil(promise); } catch (e) { /* the save still runs, it just is not guaranteed to finish */ }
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

// ---------------------------------------------------------------------
// Video seeking (see the fetch handler). Only does anything when the host answers a range request with the whole file.
// ---------------------------------------------------------------------
const videoSaving = {};
function videoKey(url) { return new Request(url.pathname + url.search); }
function sliceVideo(cached, rangeHeader) {
  return cached.blob().then(function (blob) {
    const size = blob.size, type = cached.headers.get('Content-Type') || 'video/mp4';
    const m = /bytes=(\d*)-(\d*)/.exec(rangeHeader || '');
    if (!m || (m[1] === '' && m[2] === '')) {
      return new Response(blob, { status: 200, headers: { 'Content-Type': type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes' } });
    }
    let a, b;
    if (m[1] === '') { a = Math.max(0, size - parseInt(m[2], 10)); b = size - 1; }
    else { a = parseInt(m[1], 10); b = m[2] === '' ? size - 1 : Math.min(parseInt(m[2], 10), size - 1); }
    if (a >= size || a > b) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
    return new Response(blob.slice(a, b + 1, type), { status: 206, headers: { 'Content-Type': type, 'Content-Length': String(b - a + 1), 'Content-Range': 'bytes ' + a + '-' + b + '/' + size, 'Accept-Ranges': 'bytes' } });
  });
}
function serveVideo(request) {
  const url = new URL(request.url), range = request.headers.get('range'), key = videoKey(url), name = url.pathname + url.search;
  return caches.open(VIDEO_CACHE).then(function (cache) {
    return cache.match(key).then(function (hit) {
      if (hit) return sliceVideo(hit, range);
      if (videoSaving[name]) {   // the full copy is still arriving: wait for it, then answer the jump from it
        return videoSaving[name].then(function () { return cache.match(key); }).then(function (h) { return h ? sliceVideo(h, range) : fetch(request); });
      }
      return fetch(request).then(function (res) {
        if (!range || res.status !== 200 || !res.ok) return res;   // host supports ranges (206) or no range asked: leave it alone
        const copy = res.clone();
        videoSaving[name] = cache.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return cache.delete(k); })); })
          .then(function () { return cache.put(key, copy); })
          .catch(function () {})
          .then(function () { delete videoSaving[name]; });
        return res;
      });
    });
  });
}

self.addEventListener('install', function (event) {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      ['app', 'auth', 'firestore'].forEach(function (n) {
        const u = 'https://www.gstatic.com/firebasejs/10.12.0/firebase-' + n + '-compat.js';
        fetch(u, { mode: 'no-cors' }).then(function (r) { return cache.put(u, r); }).catch(function () {});
      });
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
        names.filter(function (n) { return n !== CACHE_NAME && n !== VIDEO_CACHE; })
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

const FIREBASE_RE = /^https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/[\w.-]+\.js$/;
const STATIC_RE = /\.(?:js|css|png|jpg|jpeg|webp|gif|svg|ico|woff2?|ttf)$/i;
const NAV_WAIT_MS = 2000;   // how long a page waits for a slow network before the saved copy is used

// Waits for the network, but never longer than `ms`: after that the saved copy is used (the network copy still lands in the cache).
function networkOrTimeout(promise, ms) {
  return new Promise(function (resolve) {
    let settled = false;
    const t = setTimeout(function () { if (!settled) { settled = true; resolve(null); } }, ms);
    promise.then(function (r) { if (!settled) { settled = true; clearTimeout(t); resolve(r); } }, function () { if (!settled) { settled = true; clearTimeout(t); resolve(null); } });
  });
}

self.addEventListener('fetch', function (event) {
  const request = event.request;

  if (request.method === 'GET' && FIREBASE_RE.test(request.url)) {
    // Same files every time (the version is in the address): open from the phone straight away, no waiting on the network.
    event.respondWith(
      caches.open(CACHE_NAME).then(function (cache) {
        return cache.match(request.url).then(function (hit) {
          if (hit) return hit;
          return fetch(request).then(function (res) {
            if (res && (res.ok || res.type === 'opaque')) { try { cache.put(request.url, res.clone()); } catch (e) { /* ignore */ } }
            return res;
          });
        });
      }).catch(function () { return fetch(request); })
    );
    return;
  }

  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) {
    return;
  }

  // Account and payment checks are never saved on the phone.
  if (/^\/api\//.test(new URL(request.url).pathname)) return;

  // Video. Normally it is streamed straight from the network (nothing saved, nothing changed). The one exception is a host that
  // ignores range requests (answers 200 to a request for part of the file): then the phone cannot jump to another point, the video
  // only plays from the start. In that case the worker keeps one copy of the video and answers the jumps itself, so the
  // timeline can be dragged forward and back.
  if (/\.(mp4|webm)$/i.test(new URL(request.url).pathname)) {
    event.respondWith(serveVideo(request).catch(function () { return fetch(request); }));
    return;
  }
  if (request.headers.has('range')) return;

  if (request.mode === 'navigate') {
    const url = new URL(request.url);
    const keys = pageKeys(url);
    const isAppShell = keys[0] === 'index.html';
    const cacheKey = isAppShell ? 'index.html' : (/\/download\/?$/.test(url.pathname) ? 'download.html' : url.pathname.replace(/^\//, ''));

    if (isAppShell) {
      // Network first with a short wait. The newest home page is shown whenever the network answers in time, so a new
      // version appears on the very next open (the old "show the saved copy, refresh it for NEXT time" order made every
      // change appear one open late). If the network is slow or down, the saved copy opens the app instead, so it still
      // starts fast offline and on weak signal.
      const networkFetch = fetch(request).then(function (response) {
        if (response && response.ok) {
          const copy = response.clone();
          keepAlive(event, cleanResponse(copy).then(function (clean) { return caches.open(CACHE_NAME).then(function (cache) { return cache.put(cacheKey, clean); }); }).catch(function () {}));
        }
        return response;
      }).catch(function () { return null; });
      try { event.waitUntil(networkFetch); } catch (e) { /* respondWith already keeps it alive */ }

      const waited = new Promise(function (resolve) { setTimeout(function () { resolve('slow'); }, SHELL_NETWORK_WAIT_MS); });
      // Coming BACK to the home page from another page of the app (Pharmacy, Lab tests, My care team, ...): open the saved copy at
      // once, with no waiting for the network, so going back is instant like moving between screens. The network copy above is
      // still fetched and saved in the background, so the next fresh open has the newest version. A fresh open of the app
      // (no page of the app before it) keeps the order above.
      let fromApp = false;
      try {
        const ref = request.referrer;
        if (ref && ref !== 'about:client') { const ru = new URL(ref); fromApp = ru.origin === self.location.origin && !/^\/(index\.html)?$/.test(ru.pathname); }
      } catch (e) { fromApp = false; }
      const quick = fromApp ? cachedPage(keys).catch(function () { return null; }) : Promise.resolve(null);
      event.respondWith(
        quick.then(function (savedCopy) {
          if (savedCopy) return savedCopy;
          return Promise.race([networkFetch, waited]).then(function (first) {
            if (first && first !== 'slow' && first.ok) return first;
            return cachedPage(keys).then(function (cached) {
              if (cached) return cached;
              return networkFetch.then(function (r) { return r || offlinePage(); });
            });
          });
        }).catch(function () { return offlinePage(); })
      );
      return;
    }

    const refresh = fetch(request).then(function (response) {
      if (response && response.ok) { const copy = response.clone(); keepAlive(event, cleanResponse(copy).then(function (clean) { return caches.open(CACHE_NAME).then(function (cache) { return cache.put(cacheKey, clean); }); }).catch(function () {})); }
      return response;
    });
    const inApp = request.destination === 'iframe' || /^(pharmacy|labs|mycare|pharmacies)\.html$/.test(keys[0] || '') || /^(pharmacy|labs|mycare|pharmacies)\.html$/.test(keys[1] || '');
    if (inApp) {
      // These pages open on top of Home. The newest copy is used whenever the network answers in time (so an old copy can never
      // sit beside new scripts); the saved copy is only the fallback for a slow or missing connection.
      try { event.waitUntil(refresh.catch(function () {})); } catch (e) { /* ignore */ }
      event.respondWith(
        networkOrTimeout(refresh, 1800).then(function (r) {
          if (r && r.status < 500) return r;
          return cachedPage(keys).catch(function () { return null; }).then(function (cached) {
            return cached || refresh.catch(function () { return null; }).then(function (x) { return x || offlinePage(); });
          });
        })
      );
      return;
    }
    event.respondWith(
      networkOrTimeout(refresh, NAV_WAIT_MS).then(function (response) {
        if (!response) return cachedPage(keys).then(function (cached) { return cached || refresh.catch(function () { return null; }).then(function (r) { return r || offlinePage(); }); });
        // The host itself is struggling (5xx): prefer a saved copy if there is one.
        if (response.status >= 500) return cachedPage(keys).then(function (cached) { return cached || response; });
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

  // The in-app Help sheet reads help.html with a changing address. Always take the live page from the network, and keep ONE
  // saved copy (under one fixed name) that is used only when there is no connection, so an old copy can never win.
  if (/\/help(\.html)?$/.test(new URL(request.url).pathname)) {
    event.respondWith(
      fetch(request).then(function (response) {
        if (response && response.ok) {
          const copy = response.clone();
          keepAlive(event, cleanResponse(copy).then(function (clean) { return caches.open(CACHE_NAME).then(function (cache) { return cache.put('help.html', clean); }); }).catch(function () {}));
        }
        return response;
      }).catch(function () {
        return caches.match('help.html', { ignoreSearch: true }).then(function (cached) { return cached || Response.error(); });
      })
    );
    return;
  }

  if (STATIC_RE.test(new URL(request.url).pathname) && request.cache !== 'no-store' && request.cache !== 'reload') {   // checks that must see the real network are left alone
    // Scripts, styles and pictures: the newest file whenever the network answers in time (so pages and scripts always match);
    // the saved copy only when the connection is slow or down. Either way the saved copy is refreshed for next time.
    event.respondWith(
      caches.open(CACHE_NAME).then(function (cache) {
        const net = fetch(request).then(function (response) {
          if (response && response.ok) { const copy = response.clone(); keepAlive(event, cache.put(request, copy).catch(function () {})); }
          return response;
        });
        keepAlive(event, net.catch(function () {}));
        return networkOrTimeout(net, 1800).then(function (r) {
          if (r) return r;
          return cache.match(request, { ignoreSearch: true }).then(function (cached) { return cached || net.catch(function () { return Response.error(); }); });
        });
      }).catch(function () { return fetch(request); })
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
