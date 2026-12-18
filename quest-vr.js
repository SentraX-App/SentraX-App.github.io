/* quest-vr.js: Sentra Quest in virtual reality (WebXR).
   - Finds a headset by itself. Open Sentra Quest in the headset's browser (for example Meta Quest Browser) and a VR card appears.
   - Tap "Start today's quest" and the quest starts AND the headset view opens in the same tap. No settings needed.
   - In VR: the 3D coach in front of you, a large move/timer panel, and optional reach targets that the controller (or tracked hand)
     touches. Targets are placed for the affected side, get gradually harder, and every hit is counted for the session summary.
   - "Stroke rehab demo" swaps in a set of gentle seated moves. These are DEMO moves: a physiotherapist should review and adjust them
     before real patients use them (edit REHAB below, or register your own with SentraMoves.register, see MOVES-GUIDE.md).
   - Without a headset nothing changes, except an optional "Preview VR scene on this screen" button.
   three.js comes from cdnjs, the same as the on-screen coach. If anything fails, the normal quest carries on untouched. */
(function () {
  'use strict';
  var THREE_URL = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
  var PREF_KEY = 'sentra_vr_v1', RESULT_KEY = 'sentra_vr_last';
  var work = document.getElementById('s-work'), startBtn = document.getElementById('btn-start');
  if (!work || !startBtn) return;

  function $(id) { return document.getElementById(id); }
  function emit(type, detail) { try { window.dispatchEvent(new CustomEvent('sentra:' + type, { detail: Object.assign({ game: 'quest', at: Date.now() }, detail || {}) })); } catch (e) { /* never break the quest */ } }

  /* ---------- saved choices ---------- */
  var pref = { auto: true, side: 'right', rehab: false, targets: true };
  try { var sv = JSON.parse(localStorage.getItem(PREF_KEY) || 'null'); if (sv && typeof sv === 'object') for (var k in pref) if (typeof sv[k] === typeof pref[k]) pref[k] = sv[k]; } catch (e) { /* defaults */ }
  if (['left', 'right', 'both'].indexOf(pref.side) < 0) pref.side = 'right';
  pref.rehab = false;   // the rehab demo is switched on per visit, so it can never force Seated at the start
  function savePref() { try { localStorage.setItem(PREF_KEY, JSON.stringify(pref)); } catch (e) { /* storage blocked */ } }

  /* ---------- stroke rehab demo moves (seated, gentle). To be reviewed by a physiotherapist before real use. ---------- */
  var REHAB = [
    { id: 'r-reachfwd', name: 'Supported reach forward', tip: 'Clasp your hands. Let your stronger arm guide the other. Reach forward slowly, then bring them back.', anim: 'reach', focus: 'arms', tags: ['rehab-demo', 'upper-limb'] },
    { id: 'r-lift', name: 'Assisted overhead lift', tip: 'Hands clasped, lift as high as is comfortable. Stop at any pain. Lower slowly.', anim: 'press', focus: 'arms', tags: ['rehab-demo', 'upper-limb'] },
    { id: 'r-elbow', name: 'Elbow bend and straighten', tip: 'Rest your forearm, bend the elbow, then straighten it slowly. Let the good arm help if needed.', anim: 'curl', focus: 'arms', tags: ['rehab-demo', 'upper-limb'] },
    { id: 'r-shoulder', name: 'Shoulder shrugs and rolls', tip: 'Lift both shoulders up, roll them back and down. Keep your neck relaxed.', anim: 'shrug', focus: 'arms', tags: ['rehab-demo', 'upper-limb'] },
    { id: 'r-circles', name: 'Gentle arm circles', tip: 'Small slow circles with both arms, forward then backward. Keep them low if lifting is hard.', anim: 'circles', focus: 'arms', tags: ['rehab-demo', 'upper-limb'] },
    { id: 'r-weight', name: 'Sitting weight shifts', tip: 'Sit tall. Lean a little to one side, come back to the middle, then lean to the other side.', anim: 'sidebend', focus: 'full', tags: ['rehab-demo', 'balance'] },
    { id: 'r-knee', name: 'Seated knee extension', tip: 'Straighten one leg, hold a second, lower slowly. Switch legs.', anim: 'legext', focus: 'legs', tags: ['rehab-demo', 'lower-limb'] },
    { id: 'r-ankle', name: 'Ankle pumps', tip: 'Point your toes, then pull them toward you. Slow and smooth.', anim: 'ankle', focus: 'legs', tags: ['rehab-demo', 'lower-limb'] },
    { id: 'r-march', name: 'Seated marching', tip: 'Sit tall and lift your knees one at a time. Hold the chair if you need.', anim: 'march', focus: 'legs', tags: ['rehab-demo', 'lower-limb'] },
    { id: 'r-reach2', name: 'Reach and touch', tip: 'Reach toward the glowing target with the arm that needs the practice. Take your time.', anim: 'reach', focus: 'arms', tags: ['rehab-demo', 'upper-limb', 'targets'] },
    { id: 'r-sreach', name: 'Table slide forward', tip: 'Rest your hand on a table and slide it forward slowly, then back. Stop at any pain.', anim: 'reach', focus: 'arms', tags: ['rehab-demo'] },
    { id: 'r-hands', name: 'Clasped hands rock side to side', tip: 'Clasp your hands in front of you and rock them gently left and right.', anim: 'sidebend', focus: 'arms', tags: ['rehab-demo'] },
    { id: 'r-press', name: 'Assisted chest press', tip: 'Hands clasped at your chest, push forward gently then bring them back.', anim: 'press', focus: 'arms', tags: ['rehab-demo'] },
    { id: 'r-curl', name: 'Slow arm curls', tip: 'Rest your elbow and curl your hand toward your shoulder slowly, then lower.', anim: 'curl', focus: 'arms', tags: ['rehab-demo'] },
    { id: 'r-sidereach', name: 'Reach to the side', tip: 'Reach one arm out to the side as far as is comfortable, then return. Alternate.', anim: 'reach', focus: 'arms', tags: ['rehab-demo'] },
    { id: 'r-heel', name: 'Seated heel taps', tip: 'Tap one heel forward on the floor, then the other, slowly.', anim: 'heel', focus: 'arms', tags: ['rehab-demo'] },
    { id: 'r-toes', name: 'Toe raises', tip: 'Keep your heels down and lift your toes, then lower slowly.', anim: 'ankle', focus: 'arms', tags: ['rehab-demo'] },
    { id: 'r-twist', name: 'Gentle seated twist', tip: 'Sit tall and turn your upper body a little to one side, then the other.', anim: 'twist', focus: 'arms', tags: ['rehab-demo'] },
    { id: 'r-clap', name: 'Slow clasped-hand lift', tip: 'Clasp your hands and lift them to chest height, then lower, with a calm breath.', anim: 'clap', focus: 'arms', tags: ['rehab-demo'] },
    { id: 'r-punch', name: 'Slow forward punches', tip: 'Extend one arm forward slowly, then bring it back. Alternate arms.', anim: 'punch', focus: 'arms', tags: ['rehab-demo'] },
    { id: 'r-legext2', name: 'Alternating leg straighten', tip: 'Straighten one knee, hold a second, lower. Switch legs.', anim: 'legext', focus: 'arms', tags: ['rehab-demo'] },
    { id: 'r-knee2', name: 'Seated slow knee lifts', tip: 'Lift one knee a little, lower with control, then the other. Hold the chair if needed.', anim: 'knee', focus: 'arms', tags: ['rehab-demo'] },
    { id: 'r-circ2', name: 'Wrist-height arm circles', tip: 'Make small slow circles at wrist height with both arms.', anim: 'circles', focus: 'arms', tags: ['rehab-demo'] },
    { id: 'r-shrug2', name: 'Shoulder blade squeeze', tip: 'Squeeze your shoulder blades together, hold a second, relax.', anim: 'shrug', focus: 'arms', tags: ['rehab-demo'] },
  ];
  var origSeat = null;
  function applyRehab() {
    if (!window.SentraMoves) return;
    try {
      if (pref.rehab) {
        if (!origSeat) origSeat = SentraMoves.list('quest', 'seat');
        SentraMoves.register('quest', 'seat', REHAB, { replace: true });
        var b = document.querySelector('#mode-seg button[data-mode="seat"]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click();   // rehab moves are seated
      } else if (origSeat) { SentraMoves.register('quest', 'seat', origSeat, { replace: true }); origSeat = null; }
    } catch (e) { /* keep the normal moves */ }
  }

  /* ---------- headset detection ---------- */
  var xrOk = false, sess = null, preview = null, card = null, holding = false, holdStart = 0, celebrateUntil = 0, bursts = [], progMesh = null, hitsShown = 0;
  function detect() {
    try { if (!navigator.xr || !navigator.xr.isSessionSupported) return Promise.resolve(false); return navigator.xr.isSessionSupported('immersive-vr').then(Boolean).catch(function () { return false; }); }
    catch (e) { return Promise.resolve(false); }
  }

  /* ---------- three.js ---------- */
  var threeP = null;
  function ensureThree() {
    if (window.THREE) return Promise.resolve(true);
    if (threeP) return threeP;
    threeP = new Promise(function (res) {
      var ex = document.querySelector('script[src="' + THREE_URL + '"]');
      if (ex) { var n = 0, iv = setInterval(function () { if (window.THREE || ++n > 150) { clearInterval(iv); res(!!window.THREE); } }, 100); return; }
      var s = document.createElement('script'); s.src = THREE_URL; s.async = true;
      s.onload = function () { res(!!window.THREE); }; s.onerror = function () { res(false); };
      document.head.appendChild(s);
    }).then(function (ok) { if (!ok) threeP = null; return ok; });
    return threeP;
  }

  /* ---------- the VR world ---------- */
  var R = null, scene = null, cam = null, group = null, coach = null, panel = null, ctrls = [], tgt = null, ring = null;
  var BALLS = [['red', 0xef4444], ['green', 0x22c55e], ['yellow', 0xfacc15], ['blue', 0x38bdf8], ['purple', 0xa855f7]];
  var T = 0, last = 0, info = { phase: '', move: 'Sentra Quest', tip: 'Start your quest to begin.', time: '', kind: 'breathe', seat: false, paused: false, done: false, rest: true };
  var hits = 0, level = 0, hitFlash = 0, nextSign = 1, usedTargets = false, head = null, lastPoll = 0, hitAt = 0, vrStartedAt = 0;
  var V3 = null;
  var TARGETS = [[0.18, -0.30, -0.36], [0.20, -0.12, -0.44], [0.42, -0.30, -0.26], [0.20, 0.10, -0.42], [-0.10, -0.26, -0.42], [0.34, -0.05, -0.34]];

  function lambert(c) { return new THREE.MeshLambertMaterial({ color: c }); }
  function basic(c, o) { return new THREE.MeshBasicMaterial({ color: c, transparent: o != null, opacity: o == null ? 1 : o }); }

  function makePanel() {
    var c = document.createElement('canvas'); c.width = 1024; c.height = 640;
    var tex = new THREE.CanvasTexture(c);
    var m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.9375), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    return { canvas: c, ctx: c.getContext('2d'), tex: tex, mesh: m };
  }
  function wrap(ctx, text, x, y, maxW, lh, maxLines) {
    var words = String(text || '').split(' '), line = '', n = 0;
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxW && line) { ctx.fillText(line, x, y); y += lh; line = words[i]; if (++n >= maxLines - 1) { line = words.slice(i).join(' '); break; } } else line = test;
    }
    ctx.fillText(line, x, y);
  }
  function drawPanel() {
    var p = panel, g = p.ctx, W = p.canvas.width, H = p.canvas.height;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(8,15,32,0.88)'; g.beginPath(); (g.roundRect ? g.roundRect(0, 0, W, H, 44) : g.rect(0, 0, W, H)); g.fill();
    g.strokeStyle = 'rgba(147,197,253,0.35)'; g.lineWidth = 4; g.stroke();
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillStyle = '#93c5fd'; g.font = '700 34px sans-serif'; g.fillText((info.done ? 'QUEST COMPLETE' : (info.phase || 'SENTRA QUEST')).toUpperCase(), 48, 80);
    g.fillStyle = '#ffffff'; g.font = '800 64px sans-serif'; wrap(g, info.move, 48, 170, 640, 70, 2);
    g.fillStyle = '#cbd5e1'; g.font = '500 36px sans-serif'; wrap(g, info.tip, 48, 330, 660, 48, 4);
    // timer ring
    g.beginPath(); g.arc(850, 230, 120, 0, Math.PI * 2); g.lineWidth = 16; g.strokeStyle = info.rest ? '#a78bfa' : '#22d3ee'; g.stroke();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '800 110px sans-serif'; g.fillText(info.time || '', 850, 268);
    g.fillStyle = '#94a3b8'; g.font = '600 30px sans-serif'; g.fillText(info.rest ? 'REST' : 'SECONDS', 850, 318);
    // reach targets score
    g.textAlign = 'left';
    if (pref.targets && !info.rest && !info.done) {
      g.fillStyle = '#6ee7b7'; g.font = '800 44px sans-serif'; g.fillText('Targets touched: ' + hits, 48, 520);
      g.fillStyle = '#94a3b8'; g.font = '500 28px sans-serif'; g.fillText('Reach the glowing ball with your ' + (pref.side === 'both' ? 'either hand' : pref.side + ' hand') + '.', 48, 562);
    } else if (info.done) {
      g.fillStyle = '#6ee7b7'; g.font = '800 44px sans-serif'; g.fillText(usedTargets ? 'Targets touched: ' + hits : 'Well done!', 48, 520);
      g.fillStyle = '#94a3b8'; g.font = '500 28px sans-serif'; g.fillText('You can take the headset off when you are ready.', 48, 562);
    }
    g.fillStyle = '#64748b'; g.font = '500 24px sans-serif'; g.fillText('Move gently. Stop if you feel unwell or in pain. Not medical advice.', 48, 608);
    p.tex.needsUpdate = true;
  }

  function buildWorld() {
    if (R) return true;
    try {
      V3 = new THREE.Vector3();
      R = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
      R.setPixelRatio(1);
      scene = new THREE.Scene(); scene.background = new THREE.Color(0x0a1224);
      if (THREE.Fog) scene.fog = new THREE.Fog(0x0a1224, 6, 14);
      cam = new THREE.PerspectiveCamera(60, 1, 0.05, 40); cam.position.set(0, 1.5, 0.3); cam.lookAt(0, 1.2, -2.3);
      scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.0));
      var d = new THREE.DirectionalLight(0xffffff, 0.7); d.position.set(1.5, 4, 2); scene.add(d);
      var floor = new THREE.Mesh(new THREE.CircleGeometry(5, 64), lambert(0x0f1b33)); floor.rotation.x = -Math.PI / 2; scene.add(floor);
      var r1 = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.18, 64), basic(0x22d3ee, 0.8)); r1.rotation.x = -Math.PI / 2; r1.position.set(0, 0.01, -2.3); scene.add(r1);
      var r2 = new THREE.Mesh(new THREE.RingGeometry(2.4, 2.44, 64), basic(0x3b82f6, 0.35)); r2.rotation.x = -Math.PI / 2; r2.position.set(0, 0.01, -2.3); scene.add(r2);
      if (window.SentraCoach3D) { coach = window.SentraCoach3D.create(); group = new THREE.Group(); group.position.set(0, 0, -2.3); group.scale.set(1.0, 1.0, 1.0); group.add(coach.root); group.add(coach.chair); scene.add(group); }
      panel = makePanel(); panel.mesh.position.set(-1.35, 1.5, -1.7); panel.mesh.rotation.y = 0.62; scene.add(panel.mesh);
      var tm = new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 16), basic(0x22d3ee)); tm.visible = false; scene.add(tm);
      var halo = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.115, 32), basic(0x22d3ee, 0.6)); tm.add(halo);
      tgt = tm; ring = halo;
      for (var i = 0; i < 2; i++) {
        var c = R.xr.getController(i);
        c.userData = { hand: '', gp: null };
        c.add(new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 10), basic(0xffffff)));
        c.addEventListener('connected', function (e) { this.userData.hand = (e.data && e.data.handedness) || ''; this.userData.gp = (e.data && e.data.gamepad) || null; var m = this.children[0]; if (m) m.material.color.setHex(this.userData.hand === 'left' ? 0x60a5fa : 0x34d399); });
        c.addEventListener('disconnected', function () { this.userData.hand = ''; this.userData.gp = null; });
        scene.add(c); ctrls.push(c);
      }
      window.addEventListener('resize', fitPreview);
      return true;
    } catch (e) { R = null; return false; }
  }

  /* ---------- reading the quest screen (the quest itself is never changed) ---------- */
  /* the Standing / Seated choice on the quest screen (default: standing) */
  function modeSeat() { var b = document.querySelector('#mode-seg button[aria-pressed="true"]'); return !!b && b.getAttribute('data-mode') === 'seat'; }
  var ANIM = /^(march|circles|side|punch|squat|heel|reach|clap|legext|twist|knee|jack|shrug|lunge|curl|sidebend|kick|ankle|press)$/;
  function poll() {
    var m = $('w-move'), ph = (($('w-phase') || {}).textContent || ''), up = ph.toUpperCase();
    info.phase = ph.replace(/^Step \d+ of \d+ · /i, '').replace(/^GO!$/, 'Your move'); info.move = (m && m.textContent) || 'Sentra Quest';
    info.tip = ($('w-tip') || {}).textContent || ''; info.time = ($('w-time') || {}).textContent || '';
    var a = (m && m.getAttribute('data-anim')) || '';
    info.rest = up.indexOf('REST') > -1 || up.indexOf('WARM') > -1;
    info.kind = !info.rest && ANIM.test(a) ? a : 'breathe';
    info.seat = (!info.rest && m && m.getAttribute('data-seat') !== null) ? m.getAttribute('data-seat') === '1' : modeSeat();   // follows the Standing / Seated setting
    if (preview && !sess) info.kind = Date.now() < celebrateUntil ? 'clap' : 'rest';   // in the preview the coach watches calmly, and claps when you succeed
    var pb = $('w-pause'); info.paused = !!(pb && /resume/i.test(pb.textContent || ''));
    var sd = $('s-done'); info.done = !!(sd && !sd.hidden);
    if (!work.hidden || info.done) { /* live quest */ } else { info.move = 'Sentra Quest'; info.tip = 'Start your quest on the screen to begin.'; info.time = ''; info.phase = ''; info.rest = true; info.kind = 'breathe'; info.seat = modeSeat(); }
  }

  /* ---------- reach targets ---------- */
  function side() { return pref.side === 'both' ? (nextSign > 0 ? 'right' : 'left') : pref.side; }
  function placeTarget() {
    var o = TARGETS[level % TARGETS.length], sg = side() === 'left' ? -1 : 1, hp = head || { x: 0, y: 1.3, z: 0 };
    var ext = 1 + Math.min(0.25, Math.floor(level / TARGETS.length) * 0.08);          // slowly farther as the session goes well
    tgt.position.set(hp.x + o[0] * sg * ext, hp.y + o[1], hp.z + o[2] * ext);
  }
  function haptic(c, ms, mag) {
    var gp = c && c.userData && c.userData.gp;
    try { if (gp && gp.hapticActuators && gp.hapticActuators[0]) gp.hapticActuators[0].pulse(mag, ms); else if (gp && gp.vibrationActuator) gp.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: mag, weakMagnitude: mag }); } catch (e) { /* no haptics */ }
  }
  // Balls appear on both sides. A chosen weaker side gets two of every three; 'both' alternates.
  function sideAt(n) { return pref.side === 'right' ? ([1, 1, -1][n % 3]) : pref.side === 'left' ? ([-1, -1, 1][n % 3]) : (n % 2 ? 1 : -1); }
  function burst(pos, color) {   // a small spray of sparkles where you touched the ball
    for (var i = 0; i < 16; i++) {
      var m = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), new THREE.MeshBasicMaterial({ color: color, transparent: true }));
      m.position.copy(pos); var a = Math.random() * Math.PI * 2, sp = 0.25 + Math.random() * 0.35;
      m.userData = { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: (Math.random() - 0.5) * 0.2, life: 0.8 };
      scene.add(m); bursts.push(m);
    }
  }
  function stepBursts(dt) {
    for (var i = bursts.length - 1; i >= 0; i--) {
      var m = bursts[i], u = m.userData; u.life -= dt;
      if (u.life <= 0) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); bursts.splice(i, 1); continue; }
      m.position.x += u.vx * dt; m.position.y += u.vy * dt; m.position.z += u.vz * dt; m.material.opacity = Math.min(1, u.life / 0.5);
    }
  }
  var actx = null;
  function chime(step) {   // a soft rising note on each success
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      var o = actx.createOscillator(), gn = actx.createGain(), f = [523, 587, 659, 784, 880][step % 5];
      o.type = 'sine'; o.frequency.value = f; gn.gain.setValueAtTime(0.0001, actx.currentTime); gn.gain.exponentialRampToValueAtTime(0.16, actx.currentTime + 0.02); gn.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.5);
      o.connect(gn); gn.connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.55);
    } catch (e) { /* sound is optional */ }
  }
  function updateTargets(dt) {
    if (preview && !sess) {                         // on-screen reach game
      tgt.visible = !!pref.targets && hitsShown < 12; if (progMesh) progMesh.visible = false; stepBursts(dt);
      if (!tgt.visible) return;
      var tier = Math.min(2, Math.floor(level / 6)), sx = sideAt(level);
      var SPOTS = [
        [[0.76, 0.15], [0.78, 0.55], [0.76, -0.3], [0.78, 0.35], [0.76, -0.5], [0.78, 0.72]],    // level 1: easy heights
        [[0.78, 0.62], [0.76, 0.82], [0.78, 0.3], [0.76, -0.15], [0.78, 0.72], [0.76, 0.48]],     // level 2: higher
        [[0.78, 0.84], [0.76, 0.7], [0.78, 0.5], [0.76, 0.9], [0.78, 0.25], [0.76, 0.78]]         // level 3: highest and furthest
      ];
      var g = SPOTS[tier][(level * 5 + tier) % 6], hh = Math.tan(Math.PI / 6) * 1.0, hw = hh * (cam.aspect || 0.6);
      var pul = 1 + 0.07 * Math.sin(T * 5) + (holding ? 0.12 : 0);
      cam.updateMatrixWorld(); tgt.scale.setScalar(0.88 * pul); tgt.position.set(sx * g[0] * hw, g[1] * hh, -1); cam.localToWorld(tgt.position);
      tgt.material.color.setHex(BALLS[level % 5][1]); if (ring) { ring.material.color.setHex(BALLS[level % 5][1]); ring.rotation.z += dt; }
      if (holding) {   // a ring fills up around the ball while you hold it
        var pr = Math.min(1, (Date.now() - holdStart) / 800);
        if (!progMesh) { progMesh = new THREE.Mesh(new THREE.RingGeometry(0.125, 0.15, 48, 1, Math.PI / 2, -0.01), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })); scene.add(progMesh); }
        progMesh.geometry.dispose(); progMesh.geometry = new THREE.RingGeometry(0.125, 0.15, 48, 1, Math.PI / 2, -Math.PI * 2 * Math.max(0.02, pr));
        progMesh.position.copy(tgt.position); progMesh.lookAt(cam.position); progMesh.visible = true;
      }
      return;
    }
    var show = pref.targets && !info.rest && !info.done && !info.paused && !!sess;
    if (!show) { if (tgt) tgt.visible = false; return; }
    if (!head) { head = { x: cam.position.x, y: cam.position.y - 0.05, z: cam.position.z }; }
    if (!tgt.visible && Date.now() - hitAt > 400) { placeTarget(); tgt.visible = true; usedTargets = true; }
    if (!tgt.visible) return;
    var pul = 1 + 0.12 * Math.sin(T * 6); tgt.scale.set(pul, pul, pul); ring.rotation.z += dt; ring.lookAt(cam.position);
    var want = side();
    for (var i = 0; i < ctrls.length; i++) {
      var c = ctrls[i]; if (pref.side !== 'both' && c.userData.hand && c.userData.hand !== want) continue;   // only the affected hand counts when one is connected
      if (!c.userData.hand) continue;
      c.getWorldPosition(V3);
      if (V3.distanceTo(tgt.position) < 0.13) {
        hits++; level++; hitAt = Date.now(); nextSign = -nextSign; tgt.visible = false; haptic(c, 90, 0.7);
        emit('vr-hit', { hits: hits, side: want });
        break;
      }
    }
  }

  /* ---------- the loop (VR headset or on-screen preview) ---------- */
  function frame(ts) {
    var dt = Math.min(0.1, last ? (ts - last) / 1000 : 0.016); last = ts;
    if (!info.paused) T += dt;
    if (ts - lastPoll > 200) { lastPoll = ts; try { poll(); } catch (e) { /* keep drawing */ } drawPanel(); }
    if (sess) { try { var p = cam.position; head = { x: head ? head.x : p.x, y: head ? head.y : p.y - 0.05, z: head ? head.z : p.z }; } catch (e) { /* ignore */ } }
    if (coach) coach.update(info.kind, info.seat, T);
    updateTargets(dt);
    R.render(scene, cam);
  }

  /* ---------- entering and leaving VR ---------- */
  function status(t) { var s = $('vr-status'); if (s) s.textContent = t; }
  function enterVR() {
    if (sess || !xrOk) return Promise.resolve(false);
    var go = function () {
      if (!buildWorld()) { status('VR could not start on this device. The normal quest still works.'); return Promise.resolve(false); }
      closePreview();
      R.xr.enabled = true; try { R.xr.setReferenceSpaceType('local-floor'); } catch (e) { /* default space */ }
      return navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] }).then(function (s) {
        sess = s; head = null; hits = 0; level = 0; usedTargets = false; vrStartedAt = Date.now(); last = 0;
        s.addEventListener('end', onEnd);
        return Promise.resolve(R.xr.setSession(s)).then(function () { R.setAnimationLoop(frame); status('You are in VR. Take the headset off or use its menu to leave.'); emit('vr-start', { rehab: pref.rehab, side: pref.side }); return true; });
      });
    };
    return (R ? Promise.resolve(true) : ensureThree()).then(function (ok) { return ok ? go() : false; }).catch(function () { status('Could not open VR. Tap "Enter VR now" to try again.'); sess = null; return false; });
  }
  function onEnd() {
    try { R.setAnimationLoop(null); R.xr.enabled = false; } catch (e) { /* ignore */ }
    var secs = Math.round((Date.now() - vrStartedAt) / 1000);
    sess = null; head = null; if (tgt) tgt.visible = false; status('Back on the screen.'); emit('vr-end', { hits: hits, seconds: secs });
  }
  function exitVR() { try { if (sess) sess.end(); } catch (e) { /* ignore */ } }

  /* ---------- on-screen preview (no headset needed) ---------- */
  function fitPreview() { if (!preview || !R) return; var w = preview.box.clientWidth, h = preview.box.clientHeight; if (w && h) { R.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); } }
  function openPreview() {
    ensureThree().then(function (ok) {
      if (!ok || !buildWorld()) { status('The preview could not load. Check your connection.'); return; }
      if (preview || sess) return;
      var box = document.createElement('div'); box.id = 'vr-preview';
      box.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#0a1224;display:flex;flex-direction:column;';
      var bar = document.createElement('div'); bar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;background:#0b1220;border-bottom:1px solid rgba(255,255,255,.1);color:#cbd5e1;font-size:13px;';
      bar.innerHTML = '<span>VR preview (this is how the headset view looks)</span><button type="button" style="width:auto;margin:0;padding:8px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.2);background:transparent;color:#93c5fd;font-weight:700;">Close</button>';
      var holder = document.createElement('div'); holder.style.cssText = 'flex:1;position:relative;overflow:hidden;';
      box.appendChild(bar); box.appendChild(holder); document.body.appendChild(box);
      R.domElement.style.cssText = 'display:block;width:100%;height:100%;'; holder.appendChild(R.domElement);
      preview = { box: holder, root: box }; fitPreview();
      if (pref.targets) {
        var say = bar.querySelector('span'), SESSION = 12, t0 = Date.now(), hits = 0;
                level = 0; holding = false; hitsShown = 0; celebrateUntil = 0;
        var strip = document.createElement('div'); strip.style.cssText = 'position:absolute;left:0;top:0;height:5px;width:0;background:linear-gradient(90deg,#22b8e0,#22c55e);transition:width .4s ease;z-index:5';
        var chip = document.createElement('div'); chip.style.cssText = 'position:absolute;left:50%;bottom:calc(18px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);padding:9px 16px;border-radius:999px;background:rgba(10,18,34,.82);border:1px solid rgba(147,197,253,.35);color:#e2e8f0;font-weight:600;font-size:14px;z-index:5;white-space:nowrap';
        holder.appendChild(strip); holder.appendChild(chip);
        function lv() { return Math.min(3, Math.floor(level / 6) + 1); }
        function hud() { strip.style.width = (hits / SESSION * 100) + '%'; chip.textContent = 'Level ' + lv() + ' \u00B7 Reach ' + Math.min(hits + 1, SESSION) + ' of ' + SESSION; }
        function ask() { say.textContent = 'Reach with your ' + (sideAt(level) > 0 ? 'right' : 'left') + ' arm to the ' + BALLS[level % 5][0] + ' ball and hold it. Coach Sentra is watching.'; hud(); }
        ask();
        function near(ev) {
          var r = R.domElement.getBoundingClientRect(), v = tgt.position.clone().project(cam);
          var dx = ev.clientX - (r.left + (v.x + 1) / 2 * r.width), dy = ev.clientY - (r.top + (1 - v.y) / 2 * r.height);
          return Math.sqrt(dx * dx + dy * dy) <= 80;
        }
        function finish() {
          var s = Math.round((Date.now() - t0) / 1000), card = document.createElement('div');
          card.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(5,10,20,.72);z-index:6';
          card.innerHTML = '<div style="max-width:320px;width:100%;padding:24px;border-radius:22px;background:#0f1b33;border:1px solid #243457;color:#fff;text-align:center"><div style="font-size:42px">\u2B50</div><h2 style="margin:6px 0 4px;font-size:22px">Session complete</h2><p style="margin:0 0 14px;color:#94a3b8;font-size:14px;line-height:1.5">' + SESSION + ' reaches \u00B7 ' + Math.floor(s / 60) + 'm ' + (s % 60) + 's<br>Show this to your physiotherapist.</p><button type="button" id="vr-again" style="width:100%;margin:0 0 8px">Play again</button><button type="button" id="vr-done" class="switch" style="width:100%;margin:0">Close</button></div>';
          holder.appendChild(card);
          card.querySelector('#vr-again').onclick = function () { card.remove(); hits = 0; level = 0; hitsShown = 0; t0 = Date.now(); ask(); };
          card.querySelector('#vr-done').onclick = function () { bar.querySelector('button').click(); };
        }
        holder.addEventListener('pointerdown', function (ev) {
          if (!tgt || !R || hits >= SESSION) return;
          if (!near(ev)) { say.textContent = 'Almost. Reach for the ' + BALLS[level % 5][0] + ' ball.'; return; }
          holding = true; holdStart = Date.now(); say.textContent = 'Hold it\u2026 steady.';
        });
        function release() {
          if (!holding) return; holding = false;
          if (Date.now() - holdStart < 800) { say.textContent = 'Hold a little longer, nice and slow.'; return; }
          burst(tgt.position.clone(), BALLS[level % 5][1]); chime(hits); celebrateUntil = Date.now() + 1300;
          hits++; level++; hitsShown = hits; if (navigator.vibrate) navigator.vibrate(60);
          try { var log = JSON.parse(localStorage.getItem('sx_vr_log') || '[]'); log.push({ at: Date.now(), reach: hits, side: pref.side }); localStorage.setItem('sx_vr_log', JSON.stringify(log.slice(-200))); } catch (e) { /* ignore */ }
          if (hits >= SESSION) { hud(); setTimeout(finish, 900); say.textContent = 'Well done. Rest now.'; return; }
          say.textContent = ['Great reach!', 'Well done!', 'Nice and steady!', 'Excellent!'][hits % 4] + (hits % 6 === 0 ? ' Next level: a little higher and further.' : ' Next: the ' + BALLS[level % 5][0] + ' ball, on your ' + (sideAt(level) > 0 ? 'right' : 'left') + '.'); hud();
        }
        holder.addEventListener('pointerup', release); holder.addEventListener('pointercancel', function () { holding = false; });
      }
      bar.querySelector('button').addEventListener('click', closePreview);
      last = 0; R.setAnimationLoop(frame);
    });
  }
  function closePreview() {
    if (!preview) return;
    try { R.setAnimationLoop(null); } catch (e) { /* ignore */ }
    try { if (preview.root.parentNode) preview.root.parentNode.removeChild(preview.root); } catch (e) { /* ignore */ }
    preview = null;
  }

  /* ---------- the VR card on the quest home screen ---------- */
  function seg(id, items, cur) { return '<div class="q-seg" id="' + id + '">' + items.map(function (i) { return '<button type="button" data-v="' + i[0] + '" aria-pressed="' + (cur === i[0]) + '">' + i[1] + '</button>'; }).join('') + '</div>'; }
  function renderCard() {
    if (!card) {
      card = document.createElement('div'); card.id = 'vr-card'; card.className = 'q-card';
      card.style.cssText = 'border-color:rgba(34,211,238,.35);background:linear-gradient(135deg,rgba(34,211,238,.10),rgba(255,255,255,.04));';
      startBtn.parentNode.insertBefore(card, startBtn);
    }
    var on = xrOk;
    card.innerHTML =
      '<p class="q-h" style="display:flex;align-items:center;gap:8px;justify-content:space-between;margin:0 0 6px;"><span>VR headset</span><span style="font-size:11.5px;padding:3px 10px;border-radius:999px;background:' + (on ? 'rgba(52,211,153,.18);color:#6ee7b7' : 'rgba(148,163,184,.18);color:#cbd5e1') + ';">' + (on ? 'Headset ready' : 'No headset found') + '</span></p>' +
      (on ? '<label class="q-toggle"><input type="checkbox" id="vr-auto"' + (pref.auto ? ' checked' : '') + '> Open VR automatically when I start the quest</label>'
          : '<p class="q-sub" style="margin:0 0 4px;">Open Sentra Quest in your headset\'s browser (for example Meta Quest Browser) and it connects by itself. Nothing to install.</p>') +
      '<label class="q-toggle"><input type="checkbox" id="vr-rehab"' + (pref.rehab ? ' checked' : '') + '> Stroke rehab demo: gentle seated moves for supervised practice</label>' +
      '<label class="q-toggle"><input type="checkbox" id="vr-targets"' + (pref.targets ? ' checked' : '') + '> Reach targets in VR (touch the glowing ball)</label>' +
      '<p class="q-sub" style="margin:6px 0 0;">Affected side</p>' + seg('vr-side', [['right', 'Right'], ['left', 'Left'], ['both', 'Both']], pref.side) +
      '<div class="q-row" style="margin:8px 0 0;">' + (on ? '<button type="button" class="q-btn alt" id="vr-enter" style="margin:0;font-size:14px;padding:12px;">Enter VR now</button>' : '') +
      '<button type="button" class="q-btn alt" id="vr-prev" style="margin:0;font-size:14px;padding:12px;">Preview on this screen</button></div>' +
      '<p class="q-sub" id="vr-status" role="status" style="margin-top:8px;font-size:12.5px;">' + (pref.rehab ? 'Demo moves only. A physiotherapist should review them for each person.' : 'Demonstration feature. Not a medical device.') + '</p>';
    var a = $('vr-auto'); if (a) a.addEventListener('change', function () { pref.auto = this.checked; savePref(); });
    $('vr-rehab').addEventListener('change', function () { pref.rehab = this.checked; savePref(); applyRehab(); status(pref.rehab ? 'Rehab demo moves are on (seated). A physiotherapist should review them for each person.' : 'Normal moves restored.'); });
    $('vr-targets').addEventListener('change', function () { pref.targets = this.checked; savePref(); });
    [].forEach.call(card.querySelectorAll('#vr-side button'), function (b) { b.addEventListener('click', function () { pref.side = b.getAttribute('data-v'); savePref(); [].forEach.call(card.querySelectorAll('#vr-side button'), function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); }); }); });
    var en = $('vr-enter'); if (en) en.addEventListener('click', function () { enterVR(); });
    $('vr-prev').addEventListener('click', openPreview);
  }

  /* ---------- one tap: the quest starts and the headset view opens ---------- */
  startBtn.addEventListener('click', function () {
    if (!xrOk || !pref.auto || sess) return;
    setTimeout(function () { if (!work.hidden && !sess) enterVR(); }, 40);       // only once the quest has really started (not while the safety check is showing)
  }, true);

  /* ---------- result on the finish screen ---------- */
  window.addEventListener('sentra:session-start', function () { var o = $('vr-result'); if (o && o.parentNode) o.parentNode.removeChild(o); });
  window.addEventListener('sentra:session-end', function (e) {
    if (!usedTargets && !sess && !hits) return;
    var d = e && e.detail || {}, rec = { hits: hits, side: pref.side, rehab: !!pref.rehab, moves: d.completedMoves || 0, at: Date.now() };
    try { localStorage.setItem(RESULT_KEY, JSON.stringify(rec)); } catch (x) { /* storage blocked */ }
    setTimeout(function () {
      var nw = $('d-new'); if (!nw || !nw.parentNode || $('vr-result')) return;
      var c = document.createElement('div'); c.id = 'vr-result'; c.className = 'q-card';
      c.innerHTML = '<p class="q-h">VR session</p><p class="q-sub" style="margin:0;color:#e2e8f0;"><b>' + hits + '</b> reach target' + (hits === 1 ? '' : 's') + ' touched (' + (pref.side === 'both' ? 'both hands' : pref.side + ' side') + ').' + (pref.rehab ? ' Rehab demo moves: ' + rec.moves + ' completed.' : '') + '</p>' +
        '<p class="q-sub" style="font-size:12.5px;">Share this with your physiotherapist so they can track progress over time.</p>';
      nw.parentNode.insertBefore(c, nw.nextSibling);
    }, 60);
  });

  /* ---------- start ---------- */
  function start() {
    applyRehab();
    renderCard();
    detect().then(function (ok) {
      xrOk = ok; renderCard();
      if (ok) ensureThree().then(function (t) { if (t) buildWorld(); });          // ready before the tap, so the headset view opens instantly
      try { if (ok && navigator.xr.offerSession && pref.auto) { /* some headset browsers show their own "Enter VR" button for this */ navigator.xr.offerSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] }).then(function (s) { if (sess) { try { s.end(); } catch (e) { /* ignore */ } return; } buildWorld(); R.xr.enabled = true; try { R.xr.setReferenceSpaceType('local-floor'); } catch (e) { /* default */ } sess = s; head = null; hits = 0; level = 0; last = 0; vrStartedAt = Date.now(); s.addEventListener('end', onEnd); return Promise.resolve(R.xr.setSession(s)).then(function () { R.setAnimationLoop(frame); }); }).catch(function () { /* not offered */ }); } } catch (e) { /* not supported */ }
    });
    try { if (navigator.xr && navigator.xr.addEventListener) navigator.xr.addEventListener('devicechange', function () { detect().then(function (ok) { if (ok !== xrOk) { xrOk = ok; renderCard(); } }); }); } catch (e) { /* ignore */ }
  }
  try { start(); } catch (e) { /* the quest must never break */ }
})();
