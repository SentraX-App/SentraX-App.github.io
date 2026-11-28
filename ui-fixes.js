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
  } catch (e) { /* never break the app */ }
})();
