/* pulse-timer.js: "Count My Pulse". A 30-second timer for counting the pulse at the wrist.
   No camera, nothing is measured by the phone: the person counts, types the number, and it is doubled into the Heart rate box. */
(function () {
  'use strict';
  var box = document.getElementById('sx-pulse');
  if (!box) return;
  var panel = box.querySelector('#sx-pulse-panel'), start = box.querySelector('#sx-pulse-start');
  var timer = null, audio = null, lock = null;

  var css = document.createElement('style');
  css.textContent =
    '#sx-pulse{margin-top:10px}#sx-pulse>button{margin:0}' +
    '#sx-pulse svg{width:18px;height:18px;vertical-align:-3px;margin-right:8px}' +
    '#sx-pulse-panel,#sx-pulse details{margin-top:8px;border:1px solid rgba(148,163,184,.2);border-radius:12px;background:rgba(255,255,255,.02)}' +
    '#sx-pulse-panel{padding:16px;text-align:center;color:#cbd5e1;font-size:14px;line-height:1.5}' +
    '#sx-pulse-panel b.big{display:block;font-size:46px;color:#fff;line-height:1.2}' +
    '#sx-pulse-panel p{margin:10px 0 0;font-size:13px}#sx-pulse-panel p.warn{color:#fcd34d}' +
    '#sx-pulse-panel input{text-align:center;margin:10px 0 0}' +
    '#sx-pulse summary{list-style:none;cursor:pointer;display:flex;justify-content:space-between;align-items:center;padding:14px 16px;color:#93c5fd;font-size:13px;font-weight:700}' +
    '#sx-pulse summary::-webkit-details-marker{display:none}#sx-pulse summary::after{content:"+";font-size:20px;color:#94a3b8}' +
    '#sx-pulse details[open] summary::after{content:"\\2212"}' +
    '#sx-pulse details div{padding:0 16px 14px;color:#cbd5e1;font-size:13px;line-height:1.6}';
  document.head.appendChild(css);

  function beep(times) {
    try { if (navigator.vibrate) navigator.vibrate(times > 1 ? [300, 150, 300] : 300); } catch (e) {}
    try {
      for (var i = 0; audio && i < times; i++) {
        var o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.35;
        o.frequency.value = 880; g.gain.value = 0.3; o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + 0.22);
      }
    } catch (e) {}
  }
  function release() { try { if (lock) lock.release(); } catch (e) {} lock = null; }
  function stop() { clearInterval(timer); timer = null; release(); }
  function reset() { stop(); panel.hidden = true; panel.innerHTML = ''; start.hidden = false; }
  function btn(text, cls, fn) {
    var b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.className = cls || ''; b.onclick = fn; panel.appendChild(b); return b;
  }
  function countdown(seconds, label, done) {
    var end = Date.now() + seconds * 1000;
    panel.innerHTML = '<div role="status">' + label + '</div><b class="big"></b>';
    var n = panel.querySelector('.big'); n.textContent = seconds;
    btn('Cancel', 'ghost', reset);
    timer = setInterval(function () {
      var left = Math.ceil((end - Date.now()) / 1000);
      if (left > 0) { n.textContent = left; return; }
      clearInterval(timer); done();
    }, 200);
  }
  function ask() {
    stop();
    panel.innerHTML = '<div role="status">How many beats?</div><input type="number" inputmode="numeric" aria-label="Beats counted in 30 seconds" placeholder="Enter your count"><div class="msg"></div>';
    var input = panel.querySelector('input'), msg = panel.querySelector('.msg');
    btn('Save count', '', function () {
      var c = Number(input.value);
      if (!Number.isInteger(c) || c < 15 || c > 110) { msg.textContent = 'Please count again. Feeling unwell? Call 112.'; return; }
      finish(c * 2);
    });
    btn('Count again', 'ghost', run);
  }
  function finish(bpm) {
    var field = document.getElementById('heartrate');
    if (field) field.value = bpm;
    var odd = bpm < 60 || bpm > 100;
    panel.innerHTML = '<b class="big">' + bpm + '</b>beats per minute' +
      (odd ? '<p class="warn">Outside 60 to 100. Rest 5 minutes and recount. Still outside? See a doctor.</p>' : '') +
      '<p>Pulse does not show blood pressure. Check it at a pharmacy or clinic.</p><p>Chest pain, fainting or hard breathing? Call <b>112</b>.</p>';
    btn('Done', 'ghost', reset);
  }
  function run() {
    stop();
    try { var A = window.AudioContext || window.webkitAudioContext; if (A && !audio) audio = new A(); if (audio) audio.resume(); } catch (e) {}
    try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { if (timer) lock = l; else l.release(); }).catch(function () {}); } catch (e) {}
    start.hidden = true; panel.hidden = false;
    countdown(10, 'Two fingers on your wrist, below the thumb. Count at the beep.', function () {
      beep(1);
      countdown(30, 'Count now', function () { beep(2); ask(); });
    });
  }
  start.onclick = run;
  document.addEventListener('visibilitychange', function () { if (document.hidden && timer) reset(); });
})();
