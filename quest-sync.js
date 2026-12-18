/* quest-sync.js — opens Sentra Quest inside the signed-in app and saves its progress
   to the user's OWN account record (users/{uid}.quest). Uses only permissions the
   existing Firestore rules already grant the owner. Nothing is written when signed out. */
(function () {
  'use strict';
  var box = null, bar = null;
  function user() { try { return firebase.auth().currentUser; } catch (e) { return null; } }
  function db() { return firebase.firestore(); }
  function ni(n, max) { return Number.isInteger(n) && n >= 0 && n <= max; }
  function valid(d) {
    return d && typeof d === 'object' && ni(d.xp, 1000000) && ni(d.sessions, 100000) && ni(d.blocks, 100000) &&
      Array.isArray(d.days) && d.days.length <= 500 && d.days.every(function (n) { return ni(n, 100000); }) &&
      Array.isArray(d.log) && d.log.length <= 500 && d.log.every(function (e) { return Array.isArray(e) && ni(e[0], 100000) && ni(e[1], 7200); }) &&
      Array.isArray(d.badges) && d.badges.length <= 30 && ni(d.coins, 100000) && ni(d.theme, 3) && Array.isArray(d.owned) && d.owned.length <= 4 &&
      typeof d.name === 'string' && d.name.length <= 20 && ni(d.ts, 9e15);
  }
  function status(t) { if (bar) bar.querySelector('span').textContent = t; }
  function onMsg(e) {
    if (!box || e.origin !== location.origin) return;
    var f = box.querySelector('iframe'); if (!f || e.source !== f.contentWindow) return;
    var m = e.data || {}, u = user();
    if (m.type === 'sq-close') { close(); return; }
    if (m.type === 'sq-ready') {
      if (!u) { status('Not signed in: progress saves on this phone only.'); return; }
      db().collection('users').doc(u.uid).get().then(function (doc) {
        var q = doc.exists ? doc.data().quest : null;
        if (q) f.contentWindow.postMessage({ type: 'sq-load', data: q }, location.origin);
        status('Synced with your account');
      }).catch(function () { status('Could not reach your account. Playing offline.'); });
    } else if (m.type === 'sq-save') {
      if (!u || !valid(m.data)) return;
      db().collection('users').doc(u.uid).set({ quest: m.data }, { merge: true })
        .then(function () { status('Saved to your account'); }).catch(function () { status('Saved on this phone (will sync later)'); });
    }
  }
  function close() { if (!box) return; window.removeEventListener('message', onMsg); box.remove(); box = null; bar = null; }
  window.openQuest = function () {
    if (box) return;
    try { var qr = localStorage.getItem('sentra_quest_v1'); if (qr) { var qo = JSON.parse(qr); if (qo && qo.mode !== 'stand') { qo.mode = 'stand'; localStorage.setItem('sentra_quest_v1', JSON.stringify(qo)); } } } catch (e) { /* ignore */ }   // every visit starts on Standing
    box = document.createElement('div'); box.id = 'quest-overlay';
    box.style.cssText = 'position:fixed;inset:0;z-index:99998;background:#0f172a;display:flex;flex-direction:column;visibility:hidden;';   // shown only once Quest has painted, so there is no blank page first
    bar = document.createElement('div'); bar.style.cssText = 'display:flex;align-items:center;gap:12px;padding:8px 14px;padding-top:calc(8px + env(safe-area-inset-top,0px));background:linear-gradient(90deg,#1d4ed8,#22b8e0 55%,#f5b942) left bottom/100% 3px no-repeat border-box,#fff;border-bottom:1px solid #dbe6f1;box-shadow:0 1px 8px rgba(10,23,39,.18);';
    bar.innerHTML = '<img id="quest-close" src="logo-header.png" alt="Go back" style="height:40px;margin-right:auto"><span style="display:none"></span><button type="button" id="quest-reload" aria-label="Reload" style="width:40px;margin-right:-2px!important;padding:0;border-radius:50%;font-size:20px;height:40px;margin:0;border:1px solid #bcd3f2;background:linear-gradient(180deg,#f2f7ff,#e0ecff);min-height:40px;display:inline-flex;align-items:center;justify-content:center;color:#1d4ed8;box-shadow:none;font-weight:700;"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg></button><button type="button" id="quest-help" style="gap:7px;width:auto;padding:0 14px 0 11px;border-radius:999px;font-size:14px;height:40px;margin:0;border:1px solid #bcd3f2;background:linear-gradient(180deg,#f2f7ff,#e0ecff);min-height:40px;display:inline-flex;align-items:center;justify-content:center;color:#1d4ed8;box-shadow:none;font-weight:700;"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg>Help</button>';
    var f = document.createElement('iframe'); f.src = 'exergame.html?embed=1&v=' + Date.now(); f.title = 'Sentra Quest';
    f.setAttribute('allow', 'camera; accelerometer; gyroscope; autoplay; xr-spatial-tracking; fullscreen'); f.style.cssText = 'flex:1;width:100%;border:0;background:#0f172a;';
    var shown = false;
    function reveal() { if (shown || !box) return; shown = true; requestAnimationFrame(function () { requestAnimationFrame(function () { if (box) box.style.visibility = 'visible'; }); }); }
    f.addEventListener('load', reveal); setTimeout(reveal, 2500);   // never stays hidden
    box.appendChild(bar); box.appendChild(f); document.body.appendChild(box);
    bar.querySelector('#quest-close').addEventListener('click', close);   // also what the phone's Back button uses
    bar.querySelector('#quest-help').addEventListener('click', function () { if (window.sxOpenHelp) { close(); setTimeout(function () { window.sxOpenHelp(false); }, 300); } });
    bar.querySelector('#quest-reload').addEventListener('click', function () { if (typeof window.sxRefreshApp === 'function') window.sxRefreshApp(); else location.reload(); });   // same as everywhere else in the app: PIN lock if there is a PIN, otherwise sign-in
    window.addEventListener('message', onMsg);
  };
})();
