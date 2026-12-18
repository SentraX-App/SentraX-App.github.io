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
      function fail() { refreshing = false; if (btn) btn.classList.remove('spin'); toast('No connection. Refresh needs internet.'); }
      fetch('manifest.json?_=' + Date.now(), { cache: 'no-store' }).then(function (r) {
        if (!r.ok) throw new Error('offline');
        try { localStorage.removeItem('sx_module_left'); } catch (_e) { /* ignore */ }   // a refresh always asks for the PIN
        var pinOn = false;
        try { pinOn = localStorage.getItem('pinEnrolledOnThisDevice') === 'true' && !!localStorage.getItem('pinVaultV1'); } catch (_e) { /* ignore */ }
        // Same as opening the app fresh: PIN page if this phone has a PIN, otherwise the sign-in page.
        // That screen is put up first, so there is never a dark page while the app restarts.
        try {   // the lock screen always starts empty: no old PIN dots, and nothing fades
          document.documentElement.classList.add('sx-covering');
          [].forEach.call(document.querySelectorAll('#quest-overlay, #sx-module-overlay, #sx-public-overlay'), function (o) { o.style.display = 'none'; });   // pages opened over the app must not hide the lock/sign-in cover
          [].forEach.call(document.querySelectorAll('#applock-overlay .al-dot.on, #pin-screen-overlay .pin-dot.filled'), function (d) { d.classList.remove('on', 'filled'); });
          var ae = document.getElementById('al-error'); if (ae) ae.textContent = '';
        } catch (_e) { /* ignore */ }
        try { document.documentElement.classList.add('sx-boot-grad'); var ov = document.getElementById(pinOn ? 'applock-overlay' : 'auth-overlay'); if (ov) ov.style.display = 'flex'; } catch (_e) { /* ignore */ }
        try { if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) navigator.serviceWorker.getRegistration().then(function (g) { if (g) g.update(); }); } catch (_e) { /* ignore */ }
        setTimeout(function () { location.reload(); }, 80);
      }).catch(fail);
    }
    window.sxRefreshApp = hardRefresh;

    function addRefreshButton() {
      var header = document.querySelector('header');
      if (!header || document.getElementById('sx-refresh-btn')) return;
      var b = document.createElement('button');
      b.id = 'sx-refresh-btn'; b.type = 'button'; b.className = 'sx-refresh-top';
      b.setAttribute('aria-label', 'Refresh app');
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>';
      b.addEventListener('click', hardRefresh);
      var help = document.getElementById('sx-help-btn');
      if (help && help.parentNode === header) header.insertBefore(b, help); else header.appendChild(b);
    }

    /* pull down from the top of the page to refresh.
       It used to fire from almost any downward drag, including when scrolling back up inside a list or panel, and
       it cleared the app's saved copy each time. Now it only counts when the drag starts near the top of the
       screen, on the page itself (not inside a scrolling list or panel), is a long, deliberate, mostly straight
       pull, and takes a moment (a quick flick never counts). */
    var startY = 0, startX = 0, startT = 0, dist = 0, dx = 0, pulling = false, ptr = null;
    var START_ZONE = 260, TRIGGER = 190;
    function ptrEl() { if (!ptr) { ptr = document.createElement('div'); ptr.id = 'sx-ptr'; document.body.appendChild(ptr); } return ptr; }
    function inScroller(t) {
      try {
        for (var e = t; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
          var oy = getComputedStyle(e).overflowY;
          if ((oy === 'auto' || oy === 'scroll') && e.scrollHeight > e.clientHeight + 2) return true;
        }
      } catch (_e) { /* ignore */ }
      return false;
    }
    function skipTarget(t) {
      return !!(t && t.closest && t.closest('input,textarea,select,video,canvas,iframe,#ai-chat-log,#sx-modal,#sx-help,#quest-overlay,#auth-overlay,#pin-screen-overlay,#article-reader-overlay,#care-sheet,#more-sheet,[id$="-overlay"]')) || inScroller(t);
    }
    document.addEventListener('touchstart', function (e) {
      pulling = false; dist = 0; dx = 0;
      if (e.touches.length !== 1 || (window.scrollY || document.documentElement.scrollTop) > 0 || skipTarget(e.target) || popupShowing()) return;
      if (e.touches[0].clientY > START_ZONE) return;
      startY = e.touches[0].clientY; startX = e.touches[0].clientX; startT = Date.now(); pulling = true;
    }, { passive: true });
    document.addEventListener('touchmove', function (e) {
      if (!pulling) return;
      dist = e.touches[0].clientY - startY; dx = Math.abs(e.touches[0].clientX - startX);
      if ((window.scrollY || document.documentElement.scrollTop) > 0 || dist < -10 || dx > 60) { pulling = false; if (ptr) ptr.style.display = 'none'; return; }
      if (dist > 70) { var p = ptrEl(); p.textContent = dist > TRIGGER ? 'Release to refresh' : 'Pull to refresh'; p.style.display = 'block'; }
      else if (ptr) ptr.style.display = 'none';
    }, { passive: true });
    document.addEventListener('touchend', function () {
      if (ptr) ptr.style.display = 'none';
      if (pulling && dist > TRIGGER && dx <= 60 && Date.now() - startT > 350) hardRefresh();
      pulling = false; dist = 0; dx = 0;
    }, { passive: true });
    document.addEventListener('touchcancel', function () { pulling = false; dist = 0; if (ptr) ptr.style.display = 'none'; }, { passive: true });

    function init() {
      addRefreshButton();
      try { var pr = document.createElement('script'); pr.src = 'passport-records.js'; pr.defer = true; document.head.appendChild(pr); } catch (e) { /* ignore */ }
      /* one-time hint so people learn the refresh button and the pull-down gesture */
      try {
        if (!localStorage.getItem('sx-refresh-hint')) {
          localStorage.setItem('sx-refresh-hint', '1');
          setTimeout(function () { toast('Tip: tap the round refresh button at the top, or pull down from the top of the screen, to update the app.'); }, 5000);
        }
      } catch (e) { /* ignore */ }
    }
    if (document.readyState !== 'loading') init(); else document.addEventListener('DOMContentLoaded', init);
  } catch (e) { /* never break the app */ }
})();

/* ---- "Just here to read?": the free articles open on top of the sign-in page, so Back returns to it instantly (no reload, no blank page) ---- */
(function () {
  'use strict';
  var box = null;
  function onMsg(e) { if (e.origin === location.origin && e.data && e.data.type === 'sx-public-close') close(); }
  function close() { if (!box) return; window.removeEventListener('message', onMsg); box.remove(); box = null; }
  window.sxClosePublicArticles = close;
  function open() {
    if (box) return;
    box = document.createElement('div'); box.id = 'sx-public-overlay';
    box.style.cssText = 'position:fixed;inset:0;z-index:11500;background:radial-gradient(120% 80% at 20% 0%,#1e3a8a 0%,#0b1220 60%);visibility:hidden;';
    var f = document.createElement('iframe'); f.title = 'Free health articles'; f.src = 'articles-public.html?embed=1';
    f.style.cssText = 'width:100%;height:100%;border:0;background:transparent;display:block;';
    var shown = false;
    function reveal() { if (shown || !box) return; shown = true; requestAnimationFrame(function () { requestAnimationFrame(function () { if (box) box.style.visibility = 'visible'; }); }); }
    f.addEventListener('load', reveal); setTimeout(reveal, 2500);   // the sign-in page stays on screen until the articles have painted
    box.appendChild(f); document.body.appendChild(box);
    window.addEventListener('message', onMsg);
  }
  function wire() {
    var a = document.querySelector('a[href="articles-public.html"]');
    if (!a || a.__sxPub) return; a.__sxPub = true;
    a.addEventListener('click', function (e) { if (window.top !== window.self) return; e.preventDefault(); open(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();

/* ---- Health Assistant height: exactly the space between the top bar and the bottom tabs, kept up to date as the screen changes ---- */
(function () {
  'use strict';
  function size() {
    try {
      var h = document.querySelector('body > header'), n = document.querySelector('body > nav');
      var top = h ? h.getBoundingClientRect().bottom : 0;
      var bottom = n ? n.getBoundingClientRect().height : 0;
      var vh = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
      var avail = Math.round(vh - top - bottom - 26);
      if (avail > 260) document.documentElement.style.setProperty('--sx-ai-h', avail + 'px');
    } catch (_e) { /* the CSS fallback height is used */ }
  }
  window.addEventListener('resize', size);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', size);
  window.addEventListener('load', size);
  document.addEventListener('DOMContentLoaded', size);
  setTimeout(size, 600); setTimeout(size, 2000);
  var oldShow = null;
  window.addEventListener('pageshow', size);
})();
