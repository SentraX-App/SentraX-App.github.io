/*
 * sw-update.js — Forces timely update detection for already-open sessions
 * ==========================================================================
 * THE PROBLEM THIS FIXES: your deploy pipeline already stamps a fresh
 * CACHE_NAME into sw.js on every push (correct, already working). But
 * browsers only passively re-check a registered service worker for
 * changes roughly once every 24 hours by default, and only reliably on a
 * fresh navigation. A TWA/APK is very rarely "fully closed" the way a
 * browser tab is — Android keeps it alive in the background — so a
 * session can sit open far longer than 24h without ever re-checking or
 * reloading, even though a newer version has been live on the server the
 * whole time. That matches "hasn't updated in 24 hours" exactly.
 *
 * THE FIX: (1) explicitly ask the browser to re-check for a new sw.js
 * every 20 minutes while the app is open, instead of waiting on its own
 * ~24h default, and (2) also re-check the moment the app comes back to
 * the foreground after being backgrounded — the most common way a TWA
 * session "reopens" without a true close. When an update is found and
 * takes over, reload automatically — but ONLY while the app is in the
 * background/hidden, never while someone's actively using it (e.g.
 * mid-way through entering a reading), to avoid an disruptive surprise
 * reload during active use.
 *
 * ADDED (new versions appearing quickly): the service worker only changes when sw.js itself changes, but most updates change
 * other files (script.js, index.html, help.html ...). So this file ALSO compares a small "fingerprint" of the main files
 * (their ETag headers, read with cheap HEAD requests that cost almost no data) every few minutes and the moment the app is
 * opened again. When the fingerprint changed, a new version is live, and the app reloads at a safe moment (just after
 * coming back to it, when nothing is being typed, or while it is in the background) so the new version shows by itself.
 *
 * Fully isolated: does not touch the existing
 * navigator.serviceWorker.register(...) call in script.js, just observes
 * the same registration independently.
 */

(function () {
  'use strict';

  if (!('serviceWorker' in navigator)) return;

  const CHECK_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes (was 20)
  const SIG_KEY = 'sx_build_sig';
  const SIG_RELOAD_KEY = 'sx_build_reload_at';
  const MIN_GAP_BETWEEN_RELOADS_MS = 10 * 60 * 1000; // safety: never reload-loop if a server header flips back and forth
  const SIG_FILES = ['./', 'script.js', 'auth.js', 'app-lock.js', 'help.html', 'style.css', 'sw.js'];
  let updateWaiting = false;
  let visibleSince = Date.now();

  // True while someone is typing, or a payment is open: never reload then.
  function isBusy() {
    try {
      const a = document.activeElement;
      if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
      if (localStorage.getItem('sx_pay_pending')) return true;
    } catch (e) { /* ignore */ }
    return false;
  }

  function reloadIfSafe() {
    if (!updateWaiting) return;
    if (document.visibilityState === 'hidden') { window.location.reload(); return; }
    // Visible: never. A reload a few seconds after opening looked like a glitch (the screen restarted by itself and asked for the PIN again).
    // The new version is picked up the next time the app is in the background or opened fresh.
  }

  function headSig(url) {
    return fetch(url, { method: 'HEAD', cache: 'no-store' }).then(function (r) {
      if (!r || !r.ok) return '';
      return (r.headers.get('etag') || r.headers.get('last-modified') || r.headers.get('content-length') || '');
    }).catch(function () { return ''; });
  }

  // Resolves true when the live files differ from the last fingerprint this phone saw (and records the new one).
  function newVersionLive() {
    if (!navigator.onLine) return Promise.resolve(false);
    return Promise.all(SIG_FILES.map(headSig)).then(function (parts) {
      if (!parts.some(function (p) { return p; })) return false; // headers not readable: do nothing
      const sig = parts.join('|');
      let prev = null;
      try { prev = localStorage.getItem(SIG_KEY); localStorage.setItem(SIG_KEY, sig); } catch (e) { return false; }
      if (prev === null || prev === sig) return false;
      let last = 0;
      try { last = Number(localStorage.getItem(SIG_RELOAD_KEY) || 0); } catch (e) { /* ignore */ }
      if (Date.now() - last < MIN_GAP_BETWEEN_RELOADS_MS) return false;
      try { localStorage.setItem(SIG_RELOAD_KEY, String(Date.now())); } catch (e) { /* ignore */ }
      return true;
    }).catch(function () { return false; });
  }

  function checkForNewVersion() {
    newVersionLive().then(function (changed) {
      if (!changed) return;
      updateWaiting = true;
      reloadIfSafe();
    });
  }

  navigator.serviceWorker.getRegistration().then(function (registration) {
    if (!registration) return;

    // Force an immediate check right now, in case this session has
    // already been open a long time with no update check yet.
    registration.update().catch(function () {});
    checkForNewVersion();

    // Keep re-checking periodically instead of waiting on the browser's
    // own much longer default interval.
    setInterval(function () {
      registration.update().catch(function () {});
      if (document.visibilityState === 'visible') checkForNewVersion();
    }, CHECK_INTERVAL_MS);

    // Also re-check the moment the app comes back to the foreground —
    // the most common way a TWA "reopens" without a true close/restart.
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') {
        visibleSince = Date.now();
        registration.update().catch(function () {});
        checkForNewVersion();
        reloadIfSafe(); // an update that was found while the app was in the background shows right away
      } else {
        // Just went to background — if an update was already waiting,
        // this is a safe moment to reload since nobody's looking at the
        // screen right now.
        reloadIfSafe();
      }
    });
  });

  // Fires once the new service worker has actually taken control.
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    updateWaiting = true;
    reloadIfSafe(); // reloads now if already hidden, otherwise waits
                     // for the next backgrounding via visibilitychange above
  });
})();
