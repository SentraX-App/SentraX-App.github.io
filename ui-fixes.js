/* ui-fixes.js: keeps pages scrollable and starts each screen at the top. */
(function () {
  'use strict';
  try {
    /* 1. Popups (Help, dialogs) stop the page from scrolling while open. If one is closed with the
          phone's Back button, the page used to stay locked. This unlocks it when no popup is showing. */
    function popupShowing() {
      var ids = ['sx-modal', 'sx-help'];
      for (var i = 0; i < ids.length; i++) {
        var el = document.getElementById(ids[i]);
        if (el && getComputedStyle(el).display !== 'none') return true;
      }
      return false;
    }
    function unlock() {
      try {
        if (popupShowing()) return;
        if (document.body.style.overflow === 'hidden') document.body.style.overflow = '';
        if (document.documentElement.style.overflow === 'hidden') document.documentElement.style.overflow = '';
      } catch (e) { /* ignore */ }
    }
    setInterval(unlock, 700);
    ['touchstart', 'popstate', 'visibilitychange', 'click'].forEach(function (ev) {
      document.addEventListener(ev, unlock, { passive: true, capture: true });
    });
    window.addEventListener('popstate', function () { setTimeout(unlock, 50); });

    /* 2. Opening another screen starts at the top (it used to stay part-way down the page) */
    var sw = window.showScreen;
    if (typeof sw === 'function' && !sw.__sxTop) {
      var w = function () {
        var a = document.querySelector('.screen.active'), before = a && a.id;
        var r = sw.apply(this, arguments);
        try {
          var b = document.querySelector('.screen.active'), after = b && b.id;
          if (before !== after) window.scrollTo(0, 0);
        } catch (e) { /* ignore */ }
        return r;
      };
      w.__sxTop = true;
      window.showScreen = w;
    }

    /* 3. Refresh: clears the app's saved copy and reloads, so new versions always arrive.
          Login and your data are not touched. Needs internet. Button in the top bar, or pull down from the top. */
    var BUILD = '1';
    function toast(msg) {
      var d = document.getElementById('sx-toast2');
      if (!d) {
        d = document.createElement('div'); d.id = 'sx-toast2';
        d.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:96px;z-index:100000;background:#0f172a;color:#f1f5f9;border:1px solid rgba(147,197,253,.35);padding:10px 16px;border-radius:12px;font-size:14px;max-width:86%;text-align:center;box-shadow:0 6px 24px rgba(0,0,0,.4);';
        document.body.appendChild(d);
      }
      d.textContent = msg; d.style.display = 'block';
      clearTimeout(d._t); d._t = setTimeout(function () { d.style.display = 'none'; }, 3500);
    }
    var refreshing = false;
    function hardRefresh() {
      if (refreshing) return;
      refreshing = true;
      var btn = document.getElementById('sx-refresh-btn');
      if (btn) btn.classList.add('spin');
      toast('Refreshing…');
      fetch('manifest.json?_=' + Date.now(), { cache: 'no-store' }).then(function (r) {
        if (!r.ok) throw new Error('offline');
        var jobs = [];
        if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
          jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (x) { return x.unregister(); })); }));
        }
        if (window.caches && caches.keys) {
          jobs.push(caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }));
        }
        return Promise.all(jobs);
      }).then(function () { window.location.reload(); })
        .catch(function () { refreshing = false; if (btn) btn.classList.remove('spin'); toast('No connection. Refresh needs internet.'); });
    }
    window.sxRefreshApp = hardRefresh;

    function addRefreshButton() {
      var header = document.querySelector('header');
      if (!header || document.getElementById('sx-refresh-btn')) return;
      var b = document.createElement('button');
      b.id = 'sx-refresh-btn'; b.type = 'button'; b.className = 'sx-refresh-top';
      b.setAttribute('aria-label', 'Refresh app'); b.title = 'Refresh (build ' + BUILD + ')';
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>';
      b.addEventListener('click', hardRefresh);
      var help = document.getElementById('sx-help-btn');
      if (help && help.parentNode === header) header.insertBefore(b, help); else header.appendChild(b);
    }

    /* pull down from the top of any page to refresh */
    var startY = 0, dist = 0, pulling = false, ptr = null;
    function ptrEl() { if (!ptr) { ptr = document.createElement('div'); ptr.id = 'sx-ptr'; document.body.appendChild(ptr); } return ptr; }
    function skipTarget(t) {
      return !!(t && t.closest && t.closest('input,textarea,select,#ai-chat-log,#sx-modal,#sx-help,#quest-overlay,#auth-overlay,#pin-screen-overlay,[id$="-overlay"]'));
    }
    document.addEventListener('touchstart', function (e) {
      pulling = false; dist = 0;
      if (e.touches.length !== 1 || (window.scrollY || document.documentElement.scrollTop) > 0 || skipTarget(e.target) || popupShowing()) return;
      startY = e.touches[0].clientY; pulling = true;
    }, { passive: true });
    document.addEventListener('touchmove', function (e) {
      if (!pulling) return;
      dist = e.touches[0].clientY - startY;
      if ((window.scrollY || document.documentElement.scrollTop) > 0) { pulling = false; ptrEl().style.display = 'none'; return; }
      if (dist > 50) { var p = ptrEl(); p.textContent = dist > 120 ? 'Release to refresh' : 'Pull to refresh'; p.style.display = 'block'; }
      else if (ptr) ptr.style.display = 'none';
    }, { passive: true });
    document.addEventListener('touchend', function () {
      if (ptr) ptr.style.display = 'none';
      if (pulling && dist > 120) hardRefresh();
      pulling = false; dist = 0;
    }, { passive: true });

    /* small build number on the login screen, so you can see which version is running */
    function addBuildLabel() {
      var box = document.querySelector('#auth-overlay .box');
      if (!box || document.getElementById('sx-build')) return;
      var d = document.createElement('div'); d.id = 'sx-build'; d.textContent = 'Build ' + BUILD; box.appendChild(d);
    }
    function init() { addRefreshButton(); addBuildLabel(); }
    if (document.readyState !== 'loading') init(); else document.addEventListener('DOMContentLoaded', init);
  } catch (e) { /* never break the app */ }
})();
