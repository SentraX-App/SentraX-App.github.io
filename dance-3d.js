/* dance-3d.js: a 3D dance coach for Sentra Flow Dance, in the same style as Coach Sentra in Sentra Quest.
   It dances the move that is on screen, on the beat of the tempo the person chose, and they copy it
   (it faces them like a mirror: the arm on the right of the screen is the one to raise on your right).

   - Built from simple shapes, so there is no model file to download.
   - three.js is loaded from a CDN only when a dance starts. A flat 2D dancer shows straight away and is
     swapped for the 3D one when three.js is ready, so the coach also works offline or without WebGL.
   - It only READS the page (current move, paused or not, tempo). It never touches the camera, the music,
     the scoring or the body tracking, and if anything here fails the dance carries on exactly as before. */
(function () {
  'use strict';
  var THREE_URLS = [
    'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js',
    'https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js'
  ];
  var play = document.getElementById('s-play');
  if (!play) return;

  var TAU = Math.PI * 2, HP = Math.PI / 2;
  var box = null, cv2 = null, cx2 = null, R = null, scene = null, camera = null, rig = null, chair = null;
  var mode = '2d', running = false, raf = 0, last = 0, t = 0, loading = false, dead = false;
  var kind = 'groove', seated = false, bpm = 96, beatDots = [], lastBeat = -1;

  function el(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  /* ---------- the box on the page ---------- */
  function addStyle() {
    if (el('dance3d-style')) return;
    var s = document.createElement('style');
    s.id = 'dance3d-style';
    s.textContent =
      '#dance3d{position:relative;width:100%;height:250px;margin:0 0 12px;border-radius:20px;overflow:hidden;' +
      'background:radial-gradient(circle at 50% 42%,rgba(167,139,250,.30),rgba(15,23,42,0) 70%),rgba(255,255,255,.04);border:1px solid rgba(167,139,250,.28)}' +
      '#dance3d canvas{position:absolute;left:0;top:0;width:100%;height:100%;display:block}' +
      '#dance3d .cap{position:absolute;left:0;right:0;bottom:7px;text-align:center;font-size:12px;font-weight:800;color:#c4b5fd;letter-spacing:.4px;pointer-events:none}' +
      '#dance3d .beats{position:absolute;left:12px;top:12px;display:flex;gap:6px;pointer-events:none}' +
      '#dance3d .beats i{width:11px;height:11px;border-radius:50%;background:rgba(255,255,255,.16);transition:background .08s,transform .08s}' +
      '#dance3d .beats i.on{background:#22d3ee;transform:scale(1.3)}' +
      '#dance3d .beats i.on.one{background:#a78bfa}' +
      '#s-play.has-dancer #stage{aspect-ratio:16/9}';
    document.head.appendChild(s);
  }
  function ensureBox() {
    if (box) return;
    addStyle();
    box = document.createElement('div');
    box.id = 'dance3d';
    box.setAttribute('aria-hidden', 'true');
    cv2 = document.createElement('canvas');
    box.appendChild(cv2);
    var beats = document.createElement('div');
    beats.className = 'beats';
    beatDots = [];
    for (var i = 0; i < 4; i++) { var d = document.createElement('i'); beats.appendChild(d); beatDots.push(d); }
    box.appendChild(beats);
    var cap = document.createElement('div');
    cap.className = 'cap';
    cap.textContent = 'Follow Coach Sentra';
    box.appendChild(cap);
    var stage = el('stage');
    if (stage && stage.parentNode) stage.parentNode.insertBefore(box, stage); else play.insertBefore(box, play.firstChild);
    play.classList.add('has-dancer');
    size2d();
  }
  function dropAll() {
    dead = true; running = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    play.classList.remove('has-dancer');
    if (box && box.parentNode) box.parentNode.removeChild(box);
    box = null;
  }

  /* ---------- read the page: move, tempo, seated or standing ---------- */
  function readSettings() {
    var tempo = 'slow';
    try { var o = JSON.parse(localStorage.getItem('sentra_dance_v1') || '{}'); tempo = o.tempo || 'slow'; seated = o.mode === 'seat'; } catch (e) { seated = false; }
    bpm = tempo === 'med' ? 116 : 96;
  }
  function classify() {
    var m = el('p-move'), n = ((m && m.textContent) || '').toLowerCase(), A = (m && m.getAttribute('data-anim')) || '';
    var k = 'groove';
    if (n.indexOf('cool') > -1) k = 'cool';
    else if (/^(steptouch|rollsweep|rollclap|kneelift|sidereach|heeltoe|march|footpump|sweep|groove)$/.test(A)) k = A;
    else if (n.indexOf('step-touch') > -1) k = 'steptouch';
    else if (n.indexOf('shoulder rolls and arm') > -1) k = 'rollsweep';
    else if (n.indexOf('shoulder rolls and clap') > -1) k = 'rollclap';
    else if (n.indexOf('knee lift') > -1) k = 'kneelift';
    else if (n.indexOf('side reach') > -1) k = 'sidereach';
    else if (n.indexOf('heel') > -1) k = 'heeltoe';
    else if (n.indexOf('march') > -1) k = 'march';
    else if (n.indexOf('foot pump') > -1) k = 'footpump';
    else if (n.indexOf('arm sweep') > -1) k = 'sweep';
    kind = k;
  }
  function paused() { var b = el('pause'); return !!(b && /resume/i.test(b.textContent || '')); }

  /* ---------- the dance: one pose per moment, as plain numbers (radians) ----------
     a[0]/l[0] are the limbs on the right of the screen, a[1]/l[1] on the left.
     arm: x = swing forward/up (negative lifts forward), z = out to the side, e = elbow bend
     leg: h = hip lift (negative lifts the knee), k = knee bend, z = out to the side
     body: x,y = position, tx/ty/tz = lean forward / twist / lean sideways, hx/hz = head nod / tilt,
     ch = chest breathing, sy/sz = shoulder roll offsets */
  function neutral(s) {
    function arm() { return { x: 0, z: 0.12, e: -0.15 }; }
    function leg() { return { h: s ? -HP : 0, k: s ? HP : 0, z: 0.04 }; }
    return { x: 0, y: s ? -0.59 : 0, tx: 0, ty: 0, tz: 0, ch: 1, hx: 0, hz: 0, sy: [0, 0], sz: [0, 0], a: [arm(), arm()], l: [leg(), leg()] };
  }
  function seg(x) { return x >= 0 && x < 1 ? Math.sin(Math.PI * x) : 0; }

  function danceP(k, b, s) {
    if (k === 'cool') b *= 0.5;                                   // cool-down: half speed
    var P = neutral(s), ph = b * TAU, i, m, u, v;
    var A = Math.sin(ph);                                         // one cycle every beat
    var S = Math.sin(b * Math.PI), C = Math.cos(b * Math.PI);     // one cycle every two beats
    var eS = Math.max(0, S), eT = Math.max(0, -S);                // left foot's turn / right foot's turn
    var dn = Math.pow(Math.max(0, Math.cos(ph)), 2);              // 1 on the beat, 0 between beats
    var a0 = P.a[0], a1 = P.a[1], l0 = P.l[0], l1 = P.l[1];
    switch (k) {
      case 'steptouch':
        P.x = 0.38 * S; P.y = s ? P.y : -0.03 * dn; P.tz = -0.12 * C;
        u = Math.max(0, C); v = Math.max(0, -C);                  // moving right / moving left
        l0.z = 0.04 + 0.30 * u; l1.z = 0.04 + 0.30 * v;           // leading leg opens, the other taps in
        l1.h = -0.18 * u; l1.k = 0.4 * u; l0.h = -0.18 * v; l0.k = 0.4 * v;
        a0.x = -0.6 * S; a1.x = 0.6 * S; a0.z = a1.z = 0.22; a0.e = a1.e = -0.9;
        P.hz = -0.1 * C;
        break;
      case 'rollsweep':
        m = b % 8;
        if (m < 4) {                                              // shoulder rolls
          for (i = 0; i < 2; i++) { P.sy[i] = 0.06 * Math.sin(ph); P.sz[i] = 0.05 * (Math.cos(ph) - 1); }
          P.hz = 0.07 * Math.sin(ph / 2);
        } else {                                                  // wide arm sweeps
          u = (1 - Math.cos(b * Math.PI)) / 2;
          for (i = 0; i < 2; i++) { P.a[i].z = 0.12 + 1.35 * u; P.a[i].e = -0.1; }
          P.tz = 0.06 * S;
        }
        P.y += s ? 0 : -0.02 * dn;
        break;
      case 'kneelift':
        l0.h = -1.2 * eS; l0.k = 1.3 * eS; l1.h = -1.2 * eT; l1.k = 1.3 * eT;
        a0.x = -0.8 * eT; a1.x = -0.8 * eS; a0.e = a1.e = -1.3;
        P.y = 0.03 * Math.abs(S);
        break;
      case 'march':
        if (!s) { l0.h = -1.15 * eS; l0.k = 1.25 * eS; l1.h = -1.15 * eT; l1.k = 1.25 * eT; P.y = 0.03 * Math.abs(S); }
        else { l0.h = -HP - 0.45 * eS; l1.h = -HP - 0.45 * eT; }
        a0.x = -0.7 * eT; a1.x = -0.7 * eS; a0.e = a1.e = -0.95;
        break;
      case 'sidereach':
        m = b % 4;
        u = m < 2 ? Math.sin(Math.PI * m / 2) : 0;                // right-of-screen arm's turn
        v = m >= 2 ? Math.sin(Math.PI * (m - 2) / 2) : 0;         // left-of-screen arm's turn
        a0.z = 0.12 + 3.15 * u; a1.z = 0.12 + 3.15 * v;           // up and over the head
        P.tz = 0.30 * (u - v); P.hz = 0.5 * P.tz;                 // lean the other way
        P.y += s ? 0 : -0.02 * dn;
        break;
      case 'heeltoe':
        m = b % 4;
        l0.h = -0.42 * seg(m) + 0.38 * seg(m - 1); l0.k = 0.8 * seg(m - 1);   // heel forward, then toe back
        l1.h = -0.42 * seg(m - 2) + 0.38 * seg(m - 3); l1.k = 0.8 * seg(m - 3);
        a0.x = -0.35 * A; a1.x = 0.35 * A; a0.z = a1.z = 0.2; a0.e = a1.e = -0.9;
        P.ty = 0.12 * A;
        break;
      case 'footpump':
        l0.h = -HP - 0.30 * eS; l1.h = -HP - 0.30 * eT;
        l0.k = HP - 0.25 * eS; l1.k = HP - 0.25 * eT;
        a0.x = a1.x = -0.55; a0.e = a1.e = -0.6; a0.z = a1.z = 0.18;
        P.tz = 0.05 * S; P.hz = 0.06 * S;
        break;
      case 'sweep':
        u = (1 - Math.cos(b * Math.PI)) / 2;
        for (i = 0; i < 2; i++) { P.a[i].z = 0.12 + 1.35 * u; P.a[i].x = -0.15 * u; P.a[i].e = -0.1; }
        P.tz = 0.05 * S; P.y += s ? 0 : -0.02 * dn;
        break;
      case 'rollclap':
        m = b % 8;
        u = m < 4 ? clamp((m - 3.5) * 2, 0, 1) : clamp((8 - m) * 2, 0, 1);   // arms come up before the claps start
        v = Math.pow((1 + Math.cos(ph)) / 2, 3);                  // 1 = hands together, on the beat
        for (i = 0; i < 2; i++) {
          P.sy[i] = (1 - u) * 0.06 * Math.sin(ph); P.sz[i] = (1 - u) * 0.05 * (Math.cos(ph) - 1);
          P.a[i].x = -1.15 * u;
          P.a[i].z = 0.12 + u * ((-0.25 + 0.7 * (1 - v)) - 0.12);
          P.a[i].e = -0.15 + u * (-1.1 + 0.15);
        }
        P.hz = 0.06 * Math.sin(ph / 2) * (1 - u);
        break;
      case 'cool':
        u = (1 - Math.cos(b * Math.PI)) / 2;
        for (i = 0; i < 2; i++) { P.a[i].z = 0.12 + 0.55 * u; P.a[i].x = -0.1 * u; }
        P.ch = 1 + 0.045 * u; P.x = 0.15 * Math.sin(b * Math.PI / 2); P.tz = 0.07 * Math.sin(b * Math.PI / 2);
        P.hz = 0.05 * Math.sin(b * Math.PI / 2);
        break;
      default: /* groove */
        P.x = 0.20 * Math.sin(b * Math.PI / 2); P.y += -0.045 * dn * (s ? 0.5 : 1);
        P.ty = 0.28 * S; P.tz = 0.10 * Math.cos(b * Math.PI / 2); P.hz = 0.12 * S;
        a0.x = -0.9 * eS; a0.z = 0.35 + 0.4 * eS; a0.e = -1.0;
        a1.x = -0.9 * eT; a1.z = 0.35 + 0.4 * eT; a1.e = -1.0;
        if (!s) { l0.k = 0.28 * dn; l1.k = 0.28 * dn; l0.h = l1.h = -0.14 * dn; l0.z = 0.04 + 0.12 * eS; l1.z = 0.04 + 0.12 * eT; }
        else { l0.h = -HP - 0.35 * eS; l1.h = -HP - 0.35 * eT; }
    }
    return P;
  }

  /* ---------- 3D dancer: simple shapes, no model file ---------- */
  function loadThree(cb) {
    if (window.THREE) { cb(true); return; }
    var i = 0;
    (function next() {
      if (i >= THREE_URLS.length) { cb(false); return; }
      var s = document.createElement('script');
      s.src = THREE_URLS[i++]; s.async = true;
      s.onload = function () { if (window.THREE) cb(true); else next(); };
      s.onerror = function () { try { s.parentNode.removeChild(s); } catch (e) { /* ignore */ } next(); };
      document.head.appendChild(s);
    })();
  }
  function mat(c) { return new THREE.MeshLambertMaterial({ color: c }); }
  function limb(len, r, color) {
    var m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.9, len, 10), mat(color));
    m.position.y = -len / 2; return m;
  }
  function ball(r, color) { return new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), mat(color)); }

  function makeDancer() {
    var SKIN = 0x9a6038, SHIRT = 0x6366f1, CYAN = 0x22d3ee, PANTS = 0x1e1b4b, SHOE = 0xf8fafc, GOLD = 0xc9a25e;
    var root = new THREE.Group();
    var hips = new THREE.Group(); hips.position.y = 1.17; root.add(hips);
    hips.add(new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.2, 14), mat(PANTS)));
    var torso = new THREE.Group(); hips.add(torso);
    var chest = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.26, 0.8, 14), mat(SHIRT)); chest.position.y = 0.4; torso.add(chest);
    var stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.305, 0.305, 0.07, 14), mat(CYAN)); stripe.position.y = 0.52; torso.add(stripe);
    var head = new THREE.Group(); head.position.y = 1.05; torso.add(head);
    head.add(ball(0.23, SKIN));
    var hair = new THREE.Mesh(new THREE.SphereGeometry(0.245, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x111827)); hair.position.y = 0.02; head.add(hair);
    var eyeL = ball(0.035, 0x0f172a); eyeL.position.set(-0.08, 0.02, 0.205); head.add(eyeL);
    var eyeR = ball(0.035, 0x0f172a); eyeR.position.set(0.08, 0.02, 0.205); head.add(eyeR);
    var band = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.022, 8, 24, Math.PI), mat(GOLD)); head.add(band);
    [-1, 1].forEach(function (sd) {
      var cup = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.07, 12), mat(CYAN));
      cup.rotation.z = HP; cup.position.set(0.245 * sd, 0, 0); head.add(cup);
    });

    function arm(side) {
      var sh = new THREE.Group(); sh.position.set(0.40 * side, 0.74, 0); torso.add(sh);
      sh.add(ball(0.10, SHIRT));
      sh.add(limb(0.38, 0.075, SHIRT));
      var elb = new THREE.Group(); elb.position.y = -0.38; sh.add(elb);
      elb.add(limb(0.36, 0.065, SKIN));
      var band2 = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 10), mat(CYAN)); band2.position.y = -0.3; elb.add(band2);
      var hand = ball(0.075, SKIN); hand.position.y = -0.38; elb.add(hand);
      return { sh: sh, el: elb, side: side };
    }
    function leg(side) {
      var hp = new THREE.Group(); hp.position.set(0.15 * side, 0, 0); hips.add(hp);
      hp.add(limb(0.55, 0.11, PANTS));
      var kn = new THREE.Group(); kn.position.y = -0.55; hp.add(kn);
      kn.add(limb(0.52, 0.085, SKIN));
      var shoe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.28), mat(SHOE)); shoe.position.set(0, -0.56, 0.06); kn.add(shoe);
      return { hp: hp, kn: kn, side: side };
    }
    return { root: root, torso: torso, chest: chest, head: head, sh: [arm(1), arm(-1)], lg: [leg(1), leg(-1)] };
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
  function build3d() {
    var W = box.clientWidth || 320, H = box.clientHeight || 250;
    R = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    R.setSize(W, H);
    R.domElement.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block';
    box.insertBefore(R.domElement, box.firstChild);
    R.domElement.addEventListener('webglcontextlost', function (e) { e.preventDefault(); back2d(); }, false);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(34, W / H, 0.1, 50);
    camera.position.set(0, 1.3, 6.6); camera.lookAt(0, 1.2, 0);
    scene.add(new THREE.HemisphereLight(0xe0e7ff, 0x1e1b4b, 0.95));
    var d = new THREE.DirectionalLight(0xffffff, 0.75); d.position.set(2, 4, 3); scene.add(d);
    var ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.05, 48), new THREE.MeshBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0.75, side: THREE.DoubleSide }));
    ring.rotation.x = -HP; ring.position.y = 0.01; scene.add(ring);
    var disc = new THREE.Mesh(new THREE.CircleGeometry(0.9, 48), new THREE.MeshBasicMaterial({ color: 0x0b1220, transparent: true, opacity: 0.55 }));
    disc.rotation.x = -HP; disc.position.y = 0.005; scene.add(disc);
    rig = makeDancer(); scene.add(rig.root);
    chair = makeChair(); scene.add(chair);
    mode = '3d';
    cv2.style.display = 'none';
  }
  function back2d() {            // WebGL lost or broke: carry on with the flat dancer
    mode = '2d';
    try { if (R && R.domElement && R.domElement.parentNode) R.domElement.parentNode.removeChild(R.domElement); if (R && R.dispose) R.dispose(); } catch (e) { /* ignore */ }
    R = null; rig = null; scene = null; camera = null; chair = null;
    if (cv2) cv2.style.display = '';
  }
  function render3d(P) {
    var r = rig, i, q;
    r.root.position.set(P.x, P.y, 0);
    r.torso.rotation.set(P.tx, P.ty, P.tz);
    r.chest.scale.set(P.ch, 1 + (P.ch - 1) / 2, P.ch);
    r.head.rotation.set(P.hx, 0, P.hz);
    for (i = 0; i < 2; i++) {
      var a = r.sh[i]; q = P.a[i];
      a.sh.position.set(0.40 * a.side, 0.74 + P.sy[i], P.sz[i]);
      a.sh.rotation.set(q.x, 0, a.side * q.z);
      a.el.rotation.set(q.e, 0, a.side * (q.ez || 0));
      var g = r.lg[i]; q = P.l[i];
      g.hp.rotation.set(q.h, 0, g.side * q.z);
      g.kn.rotation.set(q.k, 0, 0);
    }
    chair.visible = seated;
    R.render(scene, camera);
  }

  /* ---------- 2D dancer (no downloads, no WebGL) ---------- */
  var W2 = 320, H2 = 250, DPR = 1;
  function size2d() {
    if (!box || !cv2) return;
    W2 = box.clientWidth || 320; H2 = box.clientHeight || 250;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    cv2.width = Math.round(W2 * DPR); cv2.height = Math.round(H2 * DPR);
    cx2 = cv2.getContext('2d');
  }
  function rot(v, a) { var c = Math.cos(a), s = Math.sin(a); return { x: v.x * c - v.y * s, y: v.x * s + v.y * c }; }
  // limb as two segments, from the same angles the 3D dancer uses (front view)
  function chain(st, ax, az, e, l1, l2, lean) {
    var cz = Math.cos(az), sz = Math.sin(az), cx = Math.cos(ax), sx = Math.sin(ax);
    var u = { x: sz, y: -cz * cx };
    var vx = Math.cos(e) * sz, vy = -Math.cos(e) * cz, vz = -Math.sin(e);
    var f = { x: vx, y: vy * cx - vz * sx };
    if (lean) { u = rot(u, lean); f = rot(f, lean); }
    var mid = { x: st.x + u.x * l1, y: st.y + u.y * l1 };
    return { mid: mid, end: { x: mid.x + f.x * l2, y: mid.y + f.y * l2 } };
  }
  function render2d(P) {
    var c = cx2; if (!c) return;
    c.setTransform(DPR, 0, 0, DPR, 0, 0); c.clearRect(0, 0, W2, H2);
    var k = H2 / 3.7;
    function X(x) { return W2 / 2 + x * k; }
    function Y(y) { return H2 * 0.88 - y * k; }
    function line(p, q, w, col) { c.strokeStyle = col; c.lineWidth = w * k; c.lineCap = 'round'; c.beginPath(); c.moveTo(X(p.x), Y(p.y)); c.lineTo(X(q.x), Y(q.y)); c.stroke(); }
    function dot(p, r, col) { c.fillStyle = col; c.beginPath(); c.arc(X(p.x), Y(p.y), r * k, 0, TAU); c.fill(); }
    var SKIN = '#9a6038', SHIRT = '#6366f1', CYAN = '#22d3ee', PANTS = '#1e1b4b', SHOE = '#f8fafc';
    // floor ring
    c.strokeStyle = 'rgba(167,139,250,.75)'; c.lineWidth = 3; c.beginPath(); c.ellipse(X(0), Y(0), 0.95 * k, 0.28 * k, 0, 0, TAU); c.stroke();
    c.fillStyle = 'rgba(11,18,32,.55)'; c.beginPath(); c.ellipse(X(0), Y(0), 0.9 * k, 0.26 * k, 0, 0, TAU); c.fill();
    if (seated) {
      c.fillStyle = '#334155';
      c.fillRect(X(-0.38), Y(1.3), 0.76 * k, 0.8 * k * 0.9);       // chair back
      c.fillRect(X(-0.38), Y(0.47), 0.76 * k, 0.07 * k);           // seat
      c.fillRect(X(-0.34), Y(0.44), 0.05 * k, 0.44 * k); c.fillRect(X(0.29), Y(0.44), 0.05 * k, 0.44 * k);
    }
    var hip = { x: P.x, y: P.y + 1.17 };
    function T(dx, dy) { var r = rot({ x: dx, y: dy }, P.tz); return { x: hip.x + r.x, y: hip.y + r.y }; }
    var sw = 0.40 * Math.cos(P.ty), i, side, g;
    // legs
    for (i = 0; i < 2; i++) {
      side = i === 0 ? 1 : -1; g = P.l[i];
      var hp = { x: hip.x + 0.15 * side, y: hip.y };
      var lg = chain(hp, g.h, side * g.z, g.k, 0.55, 0.56, 0);
      line(hp, lg.mid, 0.22, PANTS); line(lg.mid, lg.end, 0.17, SKIN);
      dot(lg.end, 0.085, SHOE);
    }
    // torso, shoulders
    var neck = T(0, 0.80);
    line(hip, neck, 0.56 * (0.9 + 0.1 * P.ch), SHIRT);
    line(T(0, 0.52), T(0, 0.52), 0.6, CYAN);
    // arms
    for (i = 0; i < 2; i++) {
      side = i === 0 ? 1 : -1; g = P.a[i];
      var sh = T(sw * side, 0.74 + P.sy[i]);
      var ar = chain(sh, g.x, side * g.z, g.e, 0.38, 0.36, P.tz);
      line(sh, ar.mid, 0.15, SHIRT); line(ar.mid, ar.end, 0.13, SKIN);
      dot(sh, 0.10, SHIRT); dot(ar.end, 0.075, SKIN);
    }
    // head with headphones
    var hd = T(0 + Math.sin(P.hz) * 0.05, 1.08);
    dot(hd, 0.23, SKIN);
    c.fillStyle = '#111827'; c.beginPath(); c.arc(X(hd.x), Y(hd.y + 0.02), 0.245 * k, Math.PI + 0.15, TAU - 0.15); c.fill();
    c.strokeStyle = '#c9a25e'; c.lineWidth = 0.045 * k; c.beginPath(); c.arc(X(hd.x), Y(hd.y), 0.255 * k, Math.PI, TAU); c.stroke();
    dot({ x: hd.x - 0.245, y: hd.y }, 0.07, CYAN); dot({ x: hd.x + 0.245, y: hd.y }, 0.07, CYAN);
    dot({ x: hd.x - 0.08, y: hd.y + 0.0 }, 0.035, '#0f172a'); dot({ x: hd.x + 0.08, y: hd.y + 0.0 }, 0.035, '#0f172a');
  }

  /* ---------- loop ---------- */
  function setBeat(b) {
    var n = Math.floor(b) % 4; if (n < 0) n += 4;
    if (n === lastBeat) return; lastBeat = n;
    for (var i = 0; i < beatDots.length; i++) { beatDots[i].className = i === n ? (n === 0 ? 'on one' : 'on') : ''; }
  }

  /* ---------- "Avatar copies me": the body-tracking joints (MoveNet, 17 points) drive the avatar live ----------
     This is camera-based motion capture from one phone camera: it follows arms, legs and sideways lean well. It cannot see depth, hands or fingers,
     so forward and backward movement is estimated from how much a limb looks shorter. Off unless the person turns it on. */
  var LIVE = { mirror: false, sm: {}, at: 0, ref: {} };
  var LNAMES = ['left_shoulder', 'right_shoulder', 'left_elbow', 'right_elbow', 'left_wrist', 'right_wrist', 'left_hip', 'right_hip', 'left_knee', 'right_knee', 'left_ankle', 'right_ankle'];
  function liveFeed(kps) {
    if (!kps) { LIVE.sm = {}; LIVE.at = 0; return; }
    var now = Date.now(), n = 0;
    kps.forEach(function (k) {
      if (LNAMES.indexOf(k.name) < 0 || !(k.score > 0.3)) return;
      var x = -k.x, p = LIVE.sm[k.name];                                 // the camera picture is shown mirrored, so flip x to match the screen
      LIVE.sm[k.name] = p && now - p.t < 700 ? { x: p.x + 0.55 * (x - p.x), y: p.y + 0.55 * (k.y - p.y), t: now } : { x: x, y: k.y, t: now };
      n++;
    });
    if (n >= 4) LIVE.at = now;
  }
  function J(n) { var p = LIVE.sm[n]; return p && Date.now() - p.t < 700 ? p : null; }
  function liveApply(P, s) {
    var ls = J('left_shoulder'), rs = J('right_shoulder'); if (!ls || !rs) return false;
    var lh = J('left_hip'), rh = J('right_hip'), sm = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 }, hm = lh && rh ? { x: (lh.x + rh.x) / 2, y: (lh.y + rh.y) / 2 } : null;
    var T = hm ? Math.hypot(sm.x - hm.x, sm.y - hm.y) : Math.abs(ls.x - rs.x) * 1.4; if (!(T > 5)) return false;
    if (hm) P.tz = clamp(-Math.atan2(sm.x - hm.x, hm.y - sm.y), -0.6, 0.6);
    var A = [['right_shoulder', 'right_elbow', 'right_wrist'], ['left_shoulder', 'left_elbow', 'left_wrist']], i, o, a, b, c, th;
    for (i = 0; i < 2; i++) {                                              // index 0 is the limb on the right of the screen
      o = i === 0 ? 1 : -1; a = J(A[i][0]); b = J(A[i][1]); c = J(A[i][2]);
      if (a && b) {
        th = Math.atan2(o * (b.x - a.x), b.y - a.y); P.a[i].z = clamp(th, -0.5, 3.05); P.a[i].x = 0; P.a[i].e = 0;
        P.a[i].ez = c ? clamp(Math.atan2(o * (c.x - b.x), c.y - b.y) - P.a[i].z, -2.6, 2.6) : 0;
      }
    }
    if (!s && hm) {
      var L = [['right_hip', 'right_knee', 'right_ankle'], ['left_hip', 'left_knee', 'left_ankle']], len, ref, flex, len2, ref2, key;
      for (i = 0; i < 2; i++) {
        o = i === 0 ? 1 : -1; a = J(L[i][0]); b = J(L[i][1]); c = J(L[i][2]);
        if (!(a && b)) continue;
        P.l[i].z = clamp(Math.atan2(o * (b.x - a.x), b.y - a.y), -0.3, 1.1);
        key = 't' + i; len = Math.hypot(b.x - a.x, b.y - a.y); ref = Math.max((LIVE.ref[key] || 0) * 0.998, len); LIVE.ref[key] = ref;
        flex = Math.acos(clamp(len / ref, 0.3, 1)); P.l[i].h = -flex;
        if (c) { key = 's' + i; len2 = Math.hypot(c.x - b.x, c.y - b.y); ref2 = Math.max((LIVE.ref[key] || 0) * 0.998, len2); LIVE.ref[key] = ref2; P.l[i].k = Math.max(0, flex - Math.acos(clamp(len2 / ref2, 0.3, 1))); } else P.l[i].k = flex;
      }
    }
    return true;
  }
  window.SentraDance3D = { feed: liveFeed, setMirror: function (on) { on = !!on; if (!on && LIVE.mirror) { LIVE.sm = {}; LIVE.ref = {}; } LIVE.mirror = on; }, isCopying: function () { return LIVE.mirror && Date.now() - LIVE.at < 700; } };

  function frame(now) {
    raf = 0;
    if (!running || dead) return;
    raf = requestAnimationFrame(frame);
    if (now - last < 28) return;                                   // about 30 frames a second keeps phones cool
    var dt = Math.min(0.1, (now - last) / 1000); last = now;
    try {
      classify();
      if (!paused()) t += dt;
      var b = t * bpm / 60, P = danceP(kind, b, seated);
      if (LIVE.mirror && Date.now() - LIVE.at < 700) { var N = neutral(seated); if (liveApply(N, seated)) P = N; }   // copy the person while they are tracked; otherwise the avatar dances as before
      setBeat(b);
      if (mode === '3d') { try { render3d(P); } catch (e) { back2d(); render2d(P); } } else render2d(P);
    } catch (e) { dropAll(); }
  }
  function start() {
    if (dead || running) return;
    ensureBox();
    running = true; last = performance.now(); raf = requestAnimationFrame(frame);
    if (!R && !loading && mode === '2d') {
      loading = true;
      loadThree(function (ok) {
        loading = false;
        if (!ok || dead || !box) return;                           // stay with the flat dancer
        try { build3d(); } catch (e) { back2d(); }
      });
    }
  }
  function stop() { running = false; if (raf) { cancelAnimationFrame(raf); raf = 0; } }
  function sync() { if (play.hidden || document.hidden) stop(); else start(); }

  try {
    var wasHidden = play.hidden;
    new MutationObserver(function () {
      if (wasHidden && !play.hidden) { readSettings(); t = 0; lastBeat = -1; }   // a new dance starts from beat one
      wasHidden = play.hidden;
      sync();
    }).observe(play, { attributes: true, attributeFilter: ['hidden'] });
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('resize', function () {
      if (!box) return;
      size2d();
      if (R && camera) { var W = box.clientWidth, H = box.clientHeight; if (W && H) { R.setSize(W, H); camera.aspect = W / H; camera.updateProjectionMatrix(); } }
    });
    readSettings();
    sync();
  } catch (e) { /* never break the dance */ }
})();
