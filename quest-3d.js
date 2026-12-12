/* quest-3d.js: a 3D coach for Sentra Quest. It shows the current move and users copy it.
   three.js is loaded from cdnjs only when a workout starts. If anything fails (offline, no WebGL),
   the coach quietly disappears and the quest works exactly as before. */
(function () {
  'use strict';
  var THREE_URL = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
  /* Shared with the VR scene (quest-vr.js): builds another copy of the same coach and poses it, without touching the on-screen coach. */
  window.SentraCoach3D = {
    create: function () {
      var c = makeCoach(), ch = makeChair();
      return { root: c.root, chair: ch, update: function (k, s, tt) {
        var sr = rig, sc = chair, ss = seated, sk = kind, st = t;
        rig = c; chair = ch; seated = !!s; kind = k || 'breathe'; t = tt || 0;
        try { pose(); } finally { rig = sr; chair = sc; seated = ss; kind = sk; t = st; }
      } };
    }
  };
  var work = document.getElementById('s-work');
  if (!work) return;
  try { if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (e) { /* ignore */ }

  var box = null, R = null, scene = null, camera = null, rig = null, chair = null;
  var running = false, raf = 0, last = 0, t = 0, failed = false, loading = false;
  var kind = 'breathe', seated = false;

  function el(id) { return document.getElementById(id); }

  function addStyle() {
    if (el('coach3d-style')) return;
    var s = document.createElement('style');
    s.id = 'coach3d-style';
    s.textContent =
      '#coach3d{position:relative;width:100%;max-width:340px;height:230px;margin:6px auto 0;border-radius:18px;overflow:hidden;' +
      'background:radial-gradient(circle at 50% 35%,rgba(34,211,238,.18),rgba(15,23,42,0) 70%),rgba(255,255,255,.04);border:1px solid rgba(147,197,253,.18)}' +
      '#coach3d canvas{display:block;width:100%;height:100%}' +
      '#coach3d .cap{position:absolute;left:0;right:0;bottom:6px;text-align:center;font-size:12px;font-weight:700;color:#93c5fd;letter-spacing:.3px;pointer-events:none}' +
      '#s-work.has-coach #w-ring{width:140px;height:140px;margin:10px auto;border-width:5px}' +
      '#s-work.has-coach .q-ring .t{font-size:42px}';
    document.head.appendChild(s);
  }

  function ensureBox() {
    if (box) return;
    addStyle();
    box = document.createElement('div');
    box.id = 'coach3d';
    box.setAttribute('aria-hidden', 'true');
    var cap = document.createElement('div');
    cap.className = 'cap';
    cap.textContent = 'Follow Coach Sentra';
    box.appendChild(cap);
    var ring = el('w-ring');
    if (ring && ring.parentNode) ring.parentNode.insertBefore(box, ring);
    else work.insertBefore(box, work.firstChild);
  }

  function dropCoach() {
    failed = true; running = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    work.classList.remove('has-coach');
    if (box && box.parentNode) box.parentNode.removeChild(box);
    box = null;
  }

  function loadThree(cb) {
    if (window.THREE) { cb(true); return; }
    if (document.querySelector('script[src="' + THREE_URL + '"]')) {            // quest-vr.js is already fetching it: wait instead of loading it twice
      var n = 0, iv = setInterval(function () { if (window.THREE || ++n > 150) { clearInterval(iv); cb(!!window.THREE); } }, 100); return;
    }
    var s = document.createElement('script');
    s.src = THREE_URL; s.async = true;
    s.onload = function () { cb(!!window.THREE); };
    s.onerror = function () { cb(false); };
    document.head.appendChild(s);
  }

  /* ---------- the coach: built from simple shapes, so there is no model file to download ---------- */
  function mat(c) { return new THREE.MeshLambertMaterial({ color: c }); }
  function limb(len, r, color) {
    var m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.9, len, 10), mat(color));
    m.position.y = -len / 2; return m;
  }
  function ball(r, color) { return new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), mat(color)); }

  function makeCoach() {
    var SKIN = 0x9a6038, SHIRT = 0x1e40af, GOLD = 0xc9a25e, SHORTS = 0x0f172a, SHOE = 0xf8fafc;
    var root = new THREE.Group();
    var hips = new THREE.Group(); hips.position.y = 1.17; root.add(hips);
    var pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.2, 14), mat(SHORTS)); hips.add(pelvis);
    var torso = new THREE.Group(); hips.add(torso);
    var chest = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.26, 0.8, 14), mat(SHIRT)); chest.position.y = 0.4; torso.add(chest);
    var stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.305, 0.305, 0.07, 14), mat(GOLD)); stripe.position.y = 0.52; torso.add(stripe);
    var head = ball(0.23, SKIN); head.position.y = 1.05; torso.add(head);
    var hair = new THREE.Mesh(new THREE.SphereGeometry(0.245, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x111827));
    hair.position.y = 1.07; torso.add(hair);
    var eyeL = ball(0.035, 0x0f172a); eyeL.position.set(-0.08, 1.07, 0.205); torso.add(eyeL);
    var eyeR = ball(0.035, 0x0f172a); eyeR.position.set(0.08, 1.07, 0.205); torso.add(eyeR);

    function arm(side) {
      var sh = new THREE.Group(); sh.position.set(0.40 * side, 0.74, 0); torso.add(sh);
      sh.add(ball(0.10, SHIRT));
      sh.add(limb(0.38, 0.075, SHIRT));
      var elb = new THREE.Group(); elb.position.y = -0.38; sh.add(elb);
      elb.add(limb(0.36, 0.065, SKIN));
      var band = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 10), mat(GOLD)); band.position.y = -0.3; elb.add(band);
      var hand = ball(0.075, SKIN); hand.position.y = -0.38; elb.add(hand);
      return { sh: sh, el: elb, side: side };
    }
    function leg(side) {
      var hp = new THREE.Group(); hp.position.set(0.15 * side, 0, 0); hips.add(hp);
      hp.add(limb(0.55, 0.11, SHORTS));
      var kn = new THREE.Group(); kn.position.y = -0.55; hp.add(kn);
      kn.add(limb(0.52, 0.085, SKIN));
      var shoe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.28), mat(SHOE)); shoe.position.set(0, -0.56, 0.06); kn.add(shoe);
      return { hp: hp, kn: kn, side: side };
    }
    return { root: root, hips: hips, torso: torso, chest: chest, aL: arm(1), aR: arm(-1), lL: leg(1), lR: leg(-1) };
  }

  function makeChair() {
    var g = new THREE.Group(), c = 0x334155;
    var seat = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.06, 0.62), mat(c)); seat.position.set(0, 0.44, 0.02); g.add(seat);
    var back = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.8, 0.05), mat(c)); back.position.set(0, 0.88, -0.3); g.add(back);
    [[-0.33, -0.25], [0.33, -0.25], [-0.33, 0.27], [0.33, 0.27]].forEach(function (p) {
      var l = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.44, 8), mat(c)); l.position.set(p[0], 0.22, p[1]); g.add(l);
    });
    g.visible = false; return g;
  }

  function build() {
    var W = box.clientWidth || 300, H = box.clientHeight || 230;
    R = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    R.setSize(W, H);
    box.insertBefore(R.domElement, box.firstChild);
    R.domElement.addEventListener('webglcontextlost', function (e) { e.preventDefault(); dropCoach(); }, false);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(34, W / H, 0.1, 50);
    camera.position.set(0, 1.25, 6.4); camera.lookAt(0, 1.0, 0);
    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.95));
    var d = new THREE.DirectionalLight(0xffffff, 0.75); d.position.set(2, 4, 3); scene.add(d);
    var ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.05, 48), new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.7, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01; scene.add(ring);
    var disc = new THREE.Mesh(new THREE.CircleGeometry(0.9, 48), new THREE.MeshBasicMaterial({ color: 0x0b1220, transparent: true, opacity: 0.55 }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = 0.005; scene.add(disc);
    rig = makeCoach(); scene.add(rig.root);
    chair = makeChair(); scene.add(chair);
    work.classList.add('has-coach');
  }

  /* ---------- which move is on screen ---------- */
  function classify() {
    var m = el('w-move'), n = ((m && m.textContent) || '').toLowerCase(), A = (m && m.getAttribute('data-anim')) || '';
    var ph = ((el('w-phase') && el('w-phase').textContent) || '').toUpperCase();
    var k = 'breathe';
    if (ph.indexOf('REST') > -1) k = 'breathe';
    else if (/^(march|circles|side|punch|squat|heel|reach|clap|legext|twist|knee|jack|shrug|lunge|curl|sidebend|kick|ankle|press)$/.test(A)) k = A;
    else if (n.indexOf('march') > -1) k = 'march';
    else if (n.indexOf('arm circle') > -1) k = 'circles';
    else if (n.indexOf('side step') > -1) k = 'side';
    else if (n.indexOf('boxing') > -1 || n.indexOf('punch') > -1) k = 'punch';
    else if (n.indexOf('squat') > -1) k = 'squat';
    else if (n.indexOf('heel') > -1) k = 'heel';
    else if (n.indexOf('reach') > -1) k = 'reach';
    else if (n.indexOf('clap') > -1) k = 'clap';
    else if (n.indexOf('leg ext') > -1) k = 'legext';
    else if (n.indexOf('twist') > -1) k = 'twist';
    kind = k;
    if (n && ph.indexOf('REST') < 0) seated = (m && m.getAttribute('data-seat')) ? m.getAttribute('data-seat') === '1' : /^seated|^arm reaches|^leg ext|^overhead/.test(n);
  }

  /* ---------- poses (angles in radians) ---------- */
  function reset() {
    var s = seated, r = rig;
    r.root.position.set(0, s ? -0.59 : 0, 0); r.root.rotation.set(0, 0, 0);
    r.torso.rotation.set(0, 0, 0); r.chest.scale.set(1, 1, 1);
    [r.aL, r.aR].forEach(function (a) { a.sh.position.set(0.40 * a.side, 0.74, 0); });
    [r.aL, r.aR].forEach(function (a) { a.sh.rotation.set(0, 0, a.side * 0.12); a.el.rotation.set(-0.15, 0, 0); });
    [r.lL, r.lR].forEach(function (l) { l.hp.rotation.set(s ? -Math.PI / 2 : 0, 0, l.side * 0.04); l.kn.rotation.set(s ? Math.PI / 2 : 0, 0, 0); });
    chair.visible = s;
  }

  function pose() {
    reset();
    var r = rig, s = seated, p = t * Math.PI * 2 / 1.2;
    var A = Math.sin(p), B = Math.sin(p + Math.PI), eA = Math.max(0, A), eB = Math.max(0, B);
    var L = [r.aL, r.aR], G = [r.lL, r.lR], u, d, i;
    switch (kind) {
      case 'march':
        if (!s) {
          r.lL.hp.rotation.x = -1.15 * eA; r.lL.kn.rotation.x = 1.25 * eA;
          r.lR.hp.rotation.x = -1.15 * eB; r.lR.kn.rotation.x = 1.25 * eB;
          r.root.position.y = Math.abs(A) * 0.03;
        } else {
          r.lL.hp.rotation.x = -Math.PI / 2 - 0.45 * eA; r.lR.hp.rotation.x = -Math.PI / 2 - 0.45 * eB;
        }
        r.aL.sh.rotation.x = -0.7 * B; r.aR.sh.rotation.x = -0.7 * A;
        r.aL.el.rotation.x = -0.9; r.aR.el.rotation.x = -0.9;
        break;
      case 'circles':
        for (i = 0; i < 2; i++) { L[i].sh.rotation.z = L[i].side * Math.PI / 2; L[i].sh.rotation.x = -p; L[i].el.rotation.x = -0.05; }
        break;
      case 'side':
        r.root.position.x = Math.sin(p / 2) * 0.5; r.root.position.y = Math.abs(A) * 0.05;
        r.torso.rotation.z = -Math.cos(p / 2) * 0.1;
        r.aL.sh.rotation.x = -0.5 * A; r.aR.sh.rotation.x = 0.5 * A;
        r.aL.el.rotation.x = -0.9; r.aR.el.rotation.x = -0.9;
        r.lL.hp.rotation.x = -0.1; r.lL.kn.rotation.x = 0.2; r.lR.hp.rotation.x = -0.1; r.lR.kn.rotation.x = 0.2;
        break;
      case 'punch':
        r.torso.rotation.y = A * 0.22;
        r.aL.sh.rotation.x = -1.1 - 0.4 * eA; r.aL.el.rotation.x = -1.9 + 1.8 * eA;
        r.aR.sh.rotation.x = -1.1 - 0.4 * eB; r.aR.el.rotation.x = -1.9 + 1.8 * eB;
        if (!s) { r.lL.hp.rotation.x = -0.12; r.lL.kn.rotation.x = 0.25; r.lR.hp.rotation.x = -0.12; r.lR.kn.rotation.x = 0.25; }
        break;
      case 'squat':
        d = (1 - Math.cos(p / 2)) / 2;
        r.root.position.y = -0.45 * d; r.torso.rotation.x = 0.35 * d;
        r.lL.hp.rotation.x = -1.2 * d; r.lL.kn.rotation.x = 1.3 * d; r.lR.hp.rotation.x = -1.2 * d; r.lR.kn.rotation.x = 1.3 * d;
        r.aL.sh.rotation.x = -1.4 * d; r.aR.sh.rotation.x = -1.4 * d;
        break;
      case 'heel':
        r.lL.hp.rotation.x = -0.45 * eA; r.lR.hp.rotation.x = -0.45 * eB;
        r.aL.sh.rotation.x = -0.6 * B; r.aR.sh.rotation.x = -0.6 * A;
        r.aL.el.rotation.x = -1.3; r.aR.el.rotation.x = -1.3;
        break;
      case 'reach':
        u = (1 - Math.cos(p / 2)) / 2;
        for (i = 0; i < 2; i++) { L[i].sh.rotation.x = -Math.PI * u; L[i].sh.rotation.z = L[i].side * 0.15; L[i].el.rotation.x = 0; }
        break;
      case 'clap':
        u = (1 - Math.cos(p / 2)) / 2;
        for (i = 0; i < 2; i++) { L[i].sh.rotation.x = -Math.PI * 0.95 * u; L[i].sh.rotation.z = -L[i].side * 0.57 * u; L[i].el.rotation.x = 0; }
        break;
      case 'legext':
        r.lL.kn.rotation.x = Math.PI / 2 - (Math.PI / 2 - 0.1) * eA;
        r.lR.kn.rotation.x = Math.PI / 2 - (Math.PI / 2 - 0.1) * eB;
        break;
      case 'twist':
        r.torso.rotation.y = Math.sin(p / 2) * 0.7;
        for (i = 0; i < 2; i++) { L[i].sh.rotation.x = -0.9; L[i].sh.rotation.z = -L[i].side * 0.2; L[i].el.rotation.x = -2.2; }
        break;
      case 'knee':
        if (!s) {
          r.lL.hp.rotation.x = -1.55 * eA; r.lL.kn.rotation.x = 1.7 * eA;
          r.lR.hp.rotation.x = -1.55 * eB; r.lR.kn.rotation.x = 1.7 * eB;
          r.root.position.y = Math.abs(A) * 0.04;
        } else {
          r.lL.hp.rotation.x = -Math.PI / 2 - 0.7 * eA; r.lR.hp.rotation.x = -Math.PI / 2 - 0.7 * eB;
        }
        r.aL.sh.rotation.x = -0.9 * B; r.aR.sh.rotation.x = -0.9 * A;
        r.aL.el.rotation.x = -1.2; r.aR.el.rotation.x = -1.2;
        break;
      case 'jack':
        u = (1 - Math.cos(p)) / 2;
        for (i = 0; i < 2; i++) { L[i].sh.rotation.z = L[i].side * (0.12 + 2.5 * u); L[i].el.rotation.x = -0.1; G[i].hp.rotation.z = G[i].side * (0.04 + 0.32 * u); }
        r.root.position.y += (s ? 0 : 0.04 * u);
        break;
      case 'shrug':
        for (i = 0; i < 2; i++) { L[i].sh.position.y = 0.74 + 0.08 * Math.sin(p); L[i].sh.position.z = 0.06 * Math.cos(p); L[i].sh.rotation.z = L[i].side * 0.12; }
        r.torso.rotation.z = 0.04 * Math.sin(p / 2);
        r.chest.scale.set(1 + 0.02 * Math.sin(p), 1, 1 + 0.02 * Math.sin(p));
        break;
      case 'lunge':
        r.lL.hp.rotation.x = -0.7 * eA + 0.35 * eB; r.lL.kn.rotation.x = 0.9 * eA + 0.7 * eB;
        r.lR.hp.rotation.x = -0.7 * eB + 0.35 * eA; r.lR.kn.rotation.x = 0.9 * eB + 0.7 * eA;
        r.root.position.y = -0.2 * Math.max(eA, eB);
        for (i = 0; i < 2; i++) { L[i].sh.rotation.z = L[i].side * 0.4; L[i].el.rotation.x = -1.5; }
        break;
      case 'curl':
        r.aL.sh.rotation.z = 0.12; r.aR.sh.rotation.z = -0.12;
        r.aL.el.rotation.x = -2.5 * eA; r.aR.el.rotation.x = -2.5 * eB;
        if (!s) { r.lL.hp.rotation.x = -0.05; r.lR.hp.rotation.x = -0.05; }
        break;
      case 'press':
        u = (1 - Math.cos(p / 2)) / 2;
        for (i = 0; i < 2; i++) { L[i].sh.rotation.x = -0.25 - 2.85 * u; L[i].sh.rotation.z = L[i].side * 0.2; L[i].el.rotation.x = -1.9 * (1 - u); }
        break;
      case 'sidebend':
        d = Math.sin(p / 2);
        r.torso.rotation.z = -0.38 * d;
        r.aL.sh.rotation.z = 0.12 + 2.7 * Math.max(0, -d); r.aR.sh.rotation.z = -0.12 - 2.7 * Math.max(0, d);
        r.aL.sh.rotation.x = 0; r.aR.sh.rotation.x = 0;
        break;
      case 'kick':
        if (!s) {
          r.lL.hp.rotation.x = -1.05 * eA; r.lL.kn.rotation.x = 2.4 * eA * (1 - eA);
          r.lR.hp.rotation.x = -1.05 * eB; r.lR.kn.rotation.x = 2.4 * eB * (1 - eB);
        } else {
          r.lL.kn.rotation.x = Math.PI / 2 - (Math.PI / 2 - 0.1) * eA; r.lR.kn.rotation.x = Math.PI / 2 - (Math.PI / 2 - 0.1) * eB;
        }
        r.aL.sh.rotation.x = -0.5 * B; r.aR.sh.rotation.x = -0.5 * A; r.aL.el.rotation.x = -1.0; r.aR.el.rotation.x = -1.0;
        break;
      case 'ankle':
        r.lL.hp.rotation.x = (s ? -Math.PI / 2 : 0) - 0.3 * eA; r.lR.hp.rotation.x = (s ? -Math.PI / 2 : 0) - 0.3 * eB;
        r.lL.kn.rotation.x = (s ? Math.PI / 2 : 0) - 0.35 * eA; r.lR.kn.rotation.x = (s ? Math.PI / 2 : 0) - 0.35 * eB;
        r.lL.hp.rotation.z = 0.04 + 0.12 * eA * Math.sin(p * 2); r.lR.hp.rotation.z = -0.04 - 0.12 * eB * Math.sin(p * 2);
        r.aL.sh.rotation.x = -0.5; r.aR.sh.rotation.x = -0.5; r.aL.el.rotation.x = -0.6; r.aR.el.rotation.x = -0.6;
        break;
      case 'rest':   // calm: arms relaxed by the sides, gentle breathing
        d = (1 - Math.cos(p / 3)) / 2;
        for (i = 0; i < 2; i++) { L[i].sh.rotation.z = L[i].side * 0.05; }
        r.chest.scale.set(1 + 0.03 * d, 1 + 0.015 * d, 1 + 0.03 * d);
        break;
      default: /* breathe: rest and warm-up */
        d = (1 - Math.cos(p / 3)) / 2;
        for (i = 0; i < 2; i++) { L[i].sh.rotation.z = L[i].side * (0.12 + 0.5 * d); }
        r.chest.scale.set(1 + 0.04 * d, 1 + 0.02 * d, 1 + 0.04 * d);
        r.root.position.y += (s ? 0 : 0.015 * d);
    }
  }

  /* ---------- loop ---------- */
  function paused() { var b = el('w-pause'); return !!(b && /resume/i.test(b.textContent || '')); }
  function frame(now) {
    raf = 0;
    if (!running || failed) return;
    raf = requestAnimationFrame(frame);
    if (now - last < 22) return;
    var dt = Math.min(0.1, (now - last) / 1000); last = now;
    try {
      classify();
      if (!paused()) t += dt;
      pose();
      R.render(scene, camera);
    } catch (e) { dropCoach(); }
  }
  function start() {
    if (failed || running) return;
    ensureBox();
    if (!R) {
      if (loading) return;
      loading = true;
      loadThree(function (ok) {
        loading = false;
        if (!ok) { dropCoach(); return; }
        try { build(); } catch (e) { dropCoach(); return; }
        if (!work.hidden && !document.hidden) { running = true; last = performance.now(); raf = requestAnimationFrame(frame); }
      });
      return;
    }
    running = true; last = performance.now(); raf = requestAnimationFrame(frame);
  }
  function stop() { running = false; if (raf) { cancelAnimationFrame(raf); raf = 0; } }
  function sync() { if (work.hidden || document.hidden) stop(); else start(); }

  try {
    new MutationObserver(sync).observe(work, { attributes: true, attributeFilter: ['hidden'] });
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('resize', function () {
      if (!R || !box) return;
      var W = box.clientWidth, H = box.clientHeight;
      if (W && H) { R.setSize(W, H); camera.aspect = W / H; camera.updateProjectionMatrix(); }
    });
    sync();
  } catch (e) { /* never break the quest */ }
})();
