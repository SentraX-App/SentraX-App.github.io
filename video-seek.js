/* video-seek.js: move a video forward or back by simply swiping on it. No extra buttons, nothing added to the screen.
 *   - Swipe left or right on the video: it moves back or forward as your finger moves (a full-width swipe is about a minute).
 *   - Double-tap the left or right side of the video: back or forward 10 seconds.
 * The usual video bar still works exactly as before. Taps on the bar itself are left alone.
 * Applies to every video in the app (Help tour, Help Centre page). Wrapped so a failure here can never affect a video. */
(function () {
  'use strict';
  var BAR = 56;   // px at the bottom of the video that belong to the phone's own control bar
  function ready(v) { return v && v.readyState >= 1 && isFinite(v.duration) && v.duration > 0; }
  function clamp(t, v) { return Math.max(0, Math.min(t, (v.duration || t) - 0.05)); }

  function attach(v) {
    try {
      if (!v || v.__sxSeek) return;
      v.__sxSeek = true;
      if (v.preload === 'none') v.preload = 'metadata';   // the length is known up front, so jumping works from the first touch
      v.style.touchAction = 'pan-y';                       // sideways moves belong to the video, up/down still scrolls the page

      var sx = 0, sy = 0, t0 = 0, lock = false, active = false, lastSet = 0, lastTap = 0, lastTapX = 0, w = 1, wasPlaying = false;

      v.addEventListener('touchstart', function (e) {
        if (e.touches.length !== 1) { active = false; return; }
        var r = v.getBoundingClientRect(), t = e.touches[0];
        if (t.clientY > r.bottom - BAR) { active = false; return; }   // on the control bar: not ours
        active = true; lock = false; sx = t.clientX; sy = t.clientY; w = Math.max(r.width, 1);
        t0 = ready(v) ? v.currentTime : 0;
      }, { passive: true });

      v.addEventListener('touchmove', function (e) {
        if (!active || e.touches.length !== 1) return;
        var t = e.touches[0], dx = t.clientX - sx, dy = t.clientY - sy;
        if (!lock) {
          if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) { if (Math.abs(dy) > 14) active = false; return; }
          if (!ready(v)) { active = false; return; }
          lock = true; wasPlaying = !v.paused; t0 = v.currentTime;
        }
        if (e.cancelable) e.preventDefault();
        var span = Math.max(30, Math.min(v.duration * 0.5, 120));   // seconds covered by a full-width swipe
        var target = clamp(t0 + (dx / w) * span, v);
        var now = Date.now();
        if (now - lastSet > 60) { lastSet = now; try { v.currentTime = target; } catch (_e) { /* ignore */ } }
        v.__sxTarget = target;
      }, { passive: false });

      function end(e) {
        if (!active) return;
        active = false;
        if (lock) {
          lock = false;
          try { if (typeof v.__sxTarget === 'number') v.currentTime = v.__sxTarget; } catch (_e) { /* ignore */ }
          if (wasPlaying) { try { var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (_e) { /* ignore */ } }
          if (e && e.cancelable) e.preventDefault();          // the swipe is not also a tap
          return;
        }
        // double tap: left third = back 10 s, right third = forward 10 s
        var ct = e && e.changedTouches && e.changedTouches[0];
        if (!ct || !ready(v)) return;
        if (Math.abs(ct.clientX - sx) > 24 || Math.abs(ct.clientY - sy) > 24) return;
        var now = Date.now(), r = v.getBoundingClientRect(), rel = (ct.clientX - r.left) / Math.max(r.width, 1);
        if (now - lastTap < 320 && Math.abs(ct.clientX - lastTapX) < 60 && (rel < 0.34 || rel > 0.66)) {
          lastTap = 0;
          try { v.currentTime = clamp(v.currentTime + (rel < 0.34 ? -10 : 10), v); } catch (_e) { /* ignore */ }
          if (e.cancelable) e.preventDefault();
        } else { lastTap = now; lastTapX = ct.clientX; }
      }
      v.addEventListener('touchend', end, { passive: false });
      v.addEventListener('touchcancel', function () { active = false; lock = false; }, { passive: true });
    } catch (_e) { /* the video simply keeps its normal controls */ }
  }

  function scan(root) {
    try { var l = (root || document).querySelectorAll('video'); for (var i = 0; i < l.length; i++) attach(l[i]); } catch (_e) { /* ignore */ }
  }
  window.sxVideoSeek = attach;
  function start() {
    scan(document);
    try {
      new MutationObserver(function (m) {
        for (var i = 0; i < m.length; i++) for (var j = 0; j < m[i].addedNodes.length; j++) {
          var n = m[i].addedNodes[j];
          if (n && n.nodeType === 1) { if (n.tagName === 'VIDEO') attach(n); else if (n.querySelector) scan(n); }
        }
      }).observe(document.documentElement, { childList: true, subtree: true });
    } catch (_e) { /* ignore */ }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
