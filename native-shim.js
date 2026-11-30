/* native-shim.js: only does anything inside the Sentra-X Android app (Capacitor).
   In a normal browser/PWA it exits immediately, so nothing changes there. */
(function () {
  'use strict';
  try {
    var C = window.Capacitor;
    if (!C || typeof C.isNativePlatform !== 'function' || !C.isNativePlatform()) return;
    var LN = C.Plugins && C.Plugins.LocalNotifications;
    window.__sxNative = true;

    /* ---- WhatsApp: Android WebView cannot open intent:// links, use the app scheme ---- */
    window.openWhatsApp = function (phone, message) {
      var text = encodeURIComponent(message || '');
      var webUrl = phone ? ('https://wa.me/' + phone + '?text=' + text) : ('https://wa.me/?text=' + text);
      var appUrl = phone ? ('whatsapp://send?phone=' + phone + '&text=' + text) : ('whatsapp://send?text=' + text);
      var left = false;
      function onHide() { if (document.hidden) left = true; }
      document.addEventListener('visibilitychange', onHide);
      window.location.href = appUrl;
      setTimeout(function () {
        document.removeEventListener('visibilitychange', onHide);
        if (!left && !document.hidden) window.open(webUrl, '_blank');
      }, 1500);
    };

    if (!LN) return;

    /* ---- Notifications: give the app the Notification API the WebView lacks ---- */
    var perm = 'default';
    function setPerm(r) {
      var d = r && r.display;
      perm = d === 'granted' ? 'granted' : (d === 'denied' ? 'denied' : 'default');
      return perm;
    }
    function rid() { return Math.floor(Math.random() * 2000000000) + 1; }
    function hash(s) { var h = 0; for (var i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) | 0; } return (Math.abs(h) % 2000000000) + 1; }

    try { LN.createChannel({ id: 'meds', name: 'Medication reminders', description: 'Medicine time alerts', importance: 5, visibility: 1, vibration: true }); } catch (e) {}
    LN.checkPermissions().then(setPerm).catch(function () {});

    function notifyNow(title, opts) {
      opts = opts || {};
      LN.schedule({ notifications: [{ id: rid(), title: String(title || 'Sentra-X'), body: String(opts.body || ''), channelId: 'meds', smallIcon: 'ic_stat_sentrax', schedule: { at: new Date(Date.now() + 400) } }] }).catch(function () {});
    }

    if (typeof window.Notification === 'undefined') {
      var N = function (title, opts) { notifyNow(title, opts); };
      Object.defineProperty(N, 'permission', { get: function () { return perm; } });
      N.requestPermission = function (cb) {
        return LN.requestPermissions().then(function (r) { setPerm(r); if (cb) cb(perm); return perm; })
          .catch(function () { return perm; });
      };
      window.Notification = N;
    }
    if (window.ServiceWorkerRegistration && ServiceWorkerRegistration.prototype) {
      ServiceWorkerRegistration.prototype.showNotification = function (title, opts) { notifyNow(title, opts); return Promise.resolve(); };
    }

    /* ---- Scheduled medication reminders: work even when the app is closed ---- */
    var lastSig = '';
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    function syncReminders() {
      if (perm !== 'granted') return;
      var raw = localStorage.getItem('meds') || '[]';
      var muted = localStorage.getItem('reminders-muted') === '1';
      var today = new Date().toDateString();
      var sig = (muted ? 'M' : 'U') + today + raw;
      if (sig === lastSig) return;
      lastSig = sig;
      var meds = [];
      try { meds = JSON.parse(raw) || []; } catch (e) {}
      LN.getPending().then(function (p) {
        var old = (p && p.notifications || []).map(function (n) { return { id: n.id }; });
        return old.length ? LN.cancel({ notifications: old }) : null;
      }).then(function () {
        if (muted) return;
        var list = [], now = new Date();
        meds.forEach(function (m) {
          if (!m || !m.time || !m.id) return;
          if (typeof window.isMedActive === 'function' && !window.isMedActive(m)) return;
          var parts = String(m.time).split(':');
          var hh = parseInt(parts[0], 10), mm = parseInt(parts[1], 10);
          if (isNaN(hh) || isNaN(mm)) return;
          var body = 'Time to take ' + m.name + ' (' + pad(hh) + ':' + pad(mm) + ')';
          var expiry = typeof window.getMedExpiry === 'function' ? window.getMedExpiry(m) : null;
          if (!expiry) {
            list.push({ id: hash(m.id + ':daily'), title: 'Sentra-X reminder', body: body, channelId: 'meds', smallIcon: 'ic_stat_sentrax', schedule: { on: { hour: hh, minute: mm }, allowWhileIdle: true } });
          } else {
            for (var d = 0; d < 30; d++) {
              var at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, hh, mm, 0);
              if (at <= now) continue;
              if (at > expiry) break;
              list.push({ id: hash(m.id + ':' + d), title: 'Sentra-X reminder', body: body, channelId: 'meds', smallIcon: 'ic_stat_sentrax', schedule: { at: at, allowWhileIdle: true } });
            }
          }
        });
        return list.length ? LN.schedule({ notifications: list.slice(0, 60) }) : null;
      }).catch(function () { lastSig = ''; });
    }
    setTimeout(syncReminders, 3000);
    setInterval(syncReminders, 15000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(syncReminders, 500); });
  } catch (e) { /* never break the app */ }
})();

/* Android Back button: step back inside the app (popups, screens) instead of closing it.
   Needs the @capacitor/app plugin in the APK; without it this does nothing and the older behaviour stays. */
(function () {
  'use strict';
  try {
    var C = window.Capacitor;
    if (!C || typeof C.isNativePlatform !== 'function' || !C.isNativePlatform()) return;
    var A = C.Plugins && C.Plugins.App;
    if (!A || typeof A.addListener !== 'function') return;
    var last = 0;
    A.addListener('backButton', function () {
      try { if (typeof window.__sxHandleBack === 'function' && window.__sxHandleBack()) return; } catch (e) { /* fall through */ }
      var now = Date.now();
      if (now - last < 2500) { try { A.exitApp(); } catch (e) { /* ignore */ } return; }
      last = now;
      if (typeof window.__sxBackHint === 'function') window.__sxBackHint('Press Back again to exit');
    });
  } catch (e) { /* never break the app */ }
})();
