/* tour-player.js: the Help tour video player.
 * Own controls instead of the phone's built-in ones, so that:
 *   - there is no Download button, no Picture-in-picture, no Cast and no right-click/long-press menu;
 *   - the timeline can be dragged, and there are -10 s / +10 s buttons, so you can always go back or forward;
 *   - the video is larger, and Expand fills the whole screen.
 * Everything is wrapped so a failure here can never break the Help page (callers fall back to a plain video).
 */
(function () {
  'use strict';
  function css() {
    if (document.getElementById('sx-tp-css')) return;
    var s = document.createElement('style'); s.id = 'sx-tp-css';
    s.textContent =
      '.sxtp{position:relative;display:flex;flex-direction:column;background:#000;border-radius:12px;overflow:hidden;width:100%;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}' +
      '.sxtp video{display:block;width:100%;height:68vh;max-height:none;object-fit:contain;background:#000;-webkit-touch-callout:none}' +
      '.sxtp .tp-bar{display:flex;flex-direction:column;gap:4px;padding:8px 10px 10px;background:#0b1220}' +
      '.sxtp .tp-row{display:flex;align-items:center;gap:6px}' +
      '.sxtp .tp-time{flex:1;text-align:center;color:#cbd5e1;font:600 13px system-ui,sans-serif;font-variant-numeric:tabular-nums}' +
      '.sxtp button{width:auto!important;min-width:44px;height:44px;margin:0;padding:0 10px;border:0;border-radius:12px;background:rgba(255,255,255,.1);color:#fff;font:700 14px system-ui,sans-serif;box-shadow:none;cursor:pointer;-webkit-tap-highlight-color:transparent}' +
      '.sxtp button:active{background:rgba(255,255,255,.25)}' +
      '.sxtp .tp-play{min-width:64px;background:#2563eb}' +
      '.sxtp input[type=range]{width:100%;margin:0;height:34px;touch-action:none;accent-color:#3b82f6;background:transparent}' +
      '.sxtp.tp-big{position:fixed;inset:0;z-index:2147483000;border-radius:0;width:100%;height:100%}' +
      '.sxtp.tp-big video{flex:1 1 auto;min-height:0;height:auto}' +
      '.sxtp.tp-big .tp-bar{padding-bottom:calc(12px + env(safe-area-inset-bottom,0px))}';
    document.head.appendChild(s);
  }
  function fmt(t) { t = Math.max(0, Math.floor(t || 0)); var m = Math.floor(t / 60), s = t % 60; return m + ':' + (s < 10 ? '0' : '') + s; }
  function btn(txt, label, cls) { var b = document.createElement('button'); b.type = 'button'; b.textContent = txt; b.setAttribute('aria-label', label); if (cls) b.className = cls; return b; }

  window.sxTourPlayer = function (o) {
    css();
    var box = document.createElement('div'); box.className = 'sxtp';
    var v = document.createElement('video');
    v.id = o.id || ''; v.controls = false; v.preload = 'metadata'; v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', '');
    v.setAttribute('controlsList', 'nodownload noplaybackrate noremoteplayback'); v.setAttribute('disablePictureInPicture', ''); v.setAttribute('disableRemotePlayback', '');
    v.disablePictureInPicture = true; v.disableRemotePlayback = true;
    if (o.poster) v.poster = o.poster;
    v.src = o.src;
    ['contextmenu', 'dragstart'].forEach(function (n) { box.addEventListener(n, function (e) { e.preventDefault(); }); });

    var bar = document.createElement('div'); bar.className = 'tp-bar';
    var seek = document.createElement('input'); seek.type = 'range'; seek.min = 0; seek.max = 1000; seek.step = 1; seek.value = 0; seek.setAttribute('aria-label', 'Video position');
    var row = document.createElement('div'); row.className = 'tp-row';
    var back = btn('\u221210s', 'Back 10 seconds'), play = btn('Play', 'Play or pause', 'tp-play'), fwd = btn('+10s', 'Forward 10 seconds');
    var time = document.createElement('div'); time.className = 'tp-time'; time.textContent = '0:00 / 0:00';
    var mute = btn('Sound', 'Mute or unmute'), big = btn('Expand', 'Expand or shrink the video');
    [back, play, fwd, time, mute, big].forEach(function (e) { row.appendChild(e); });
    bar.appendChild(seek); bar.appendChild(row);
    box.appendChild(v); box.appendChild(bar);

    var dragging = false;
    function dur() { return isFinite(v.duration) && v.duration > 0 ? v.duration : 0; }
    function paint() {
      var d = dur();
      time.textContent = fmt(dragging ? seek.value / 1000 * d : v.currentTime) + ' / ' + fmt(d);
      if (!dragging && d) seek.value = Math.round(v.currentTime / d * 1000);
      play.textContent = v.paused ? 'Play' : 'Pause';
      mute.textContent = v.muted ? 'Muted' : 'Sound';
    }
    function jump(t) { var d = dur(); t = Math.max(0, d ? Math.min(d - 0.2, t) : t); try { v.currentTime = t; } catch (_e) { /* not ready yet */ } paint(); }
    ['timeupdate', 'loadedmetadata', 'durationchange', 'play', 'pause', 'volumechange', 'seeked'].forEach(function (n) { v.addEventListener(n, paint); });
    play.addEventListener('click', function () { if (v.paused) { var p = v.play(); if (p && p.catch) p.catch(function () {}); } else v.pause(); });
    v.addEventListener('click', function () { play.click(); });
    back.addEventListener('click', function () { jump(v.currentTime - 10); });
    fwd.addEventListener('click', function () { jump(v.currentTime + 10); });
    mute.addEventListener('click', function () { v.muted = !v.muted; });
    seek.addEventListener('input', function () { dragging = true; paint(); });
    seek.addEventListener('change', function () { var d = dur(); dragging = false; if (d) jump(seek.value / 1000 * d); });
    seek.addEventListener('touchend', function () { setTimeout(function () { if (dragging) seek.dispatchEvent(new Event('change')); }, 0); }, { passive: true });

    function setBig(on) {
      box.classList.toggle('tp-big', on); big.textContent = on ? 'Shrink' : 'Expand';
      if (on) { try { var f = box.requestFullscreen || box.webkitRequestFullscreen; if (f) { var r = f.call(box); if (r && r.catch) r.catch(function () {}); } } catch (_e) { /* the full-page layout still works */ } }
      else { try { if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (_e) { /* ignore */ } }
    }
    big.addEventListener('click', function () { setBig(!box.classList.contains('tp-big')); });
    function onFs() { if (!(document.fullscreenElement || document.webkitFullscreenElement) && box.classList.contains('tp-big') && box.__fs) setBig(false); box.__fs = !!(document.fullscreenElement || document.webkitFullscreenElement); }
    document.addEventListener('fullscreenchange', onFs); document.addEventListener('webkitfullscreenchange', onFs);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && box.classList.contains('tp-big')) setBig(false); });
    paint();
    return { el: box, video: v, pause: function () { try { v.pause(); } catch (_e) { /* ignore */ } } };
  };
})();
