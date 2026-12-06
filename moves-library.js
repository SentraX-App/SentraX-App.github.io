/* =====================================================================================================================
 * Sentra moves library: the exercises behind Sentra Quest and Sentra Flow Dance.
 *
 * Instead of one fixed list, each game keeps a pool of moves and builds a fresh session from it every time (different
 * moves, a different order, and moves the person did last session are avoided). Developers, clinicians and partners can
 * add or replace moves without touching the games:
 *
 *   SentraMoves.register('quest', 'seat', [ { id: 'my-move', name: 'Seated arm raise', tip: 'Raise your arm slowly...', anim: 'reach' } ]);
 *   SentraMoves.register('dance', 'stand', [ { name: 'Wide step-touch', tip: '...', focus: 'full', anim: 'steptouch' } ], { replace: true });
 *
 * A move: { id, name, tip, focus: 'arms'|'legs'|'full' (dance), anim: which coach animation to show (optional),
 *           side: 'both'|'left'|'right' (optional), tags: ['low-impact', ...] (optional) }.
 * Games: 'quest' | 'dance'.  Modes: 'stand' | 'seat'.
 * anim for quest: march circles side punch squat heel reach clap legext twist knee jack shrug lunge curl sidebend kick ankle press.
 * anim for dance: steptouch rollsweep rollclap kneelift sidereach heeltoe march footpump sweep groove.
 *
 * Events for integrations (an AI studio, a robot or device bridge, research tools). They are plain browser events on
 * window and carry no personal details: sentra:session-start, sentra:move-start, sentra:move-end, sentra:session-end.
 *   window.addEventListener('sentra:move-start', function (e) { console.log(e.detail.move.name, e.detail.durationSec); });
 *
 * Inside another app (for example a VR or XR shell that embeds the game): set SENTRA_MOVES_CONFIG.postMessageOrigin to that
 * app's origin and the same events are also sent to it with window.parent.postMessage({ source: 'sentra-moves', type, detail }).
 *
 * Remote moves (optional): set  window.SENTRA_MOVES_CONFIG = { remoteUrl: 'https://studio.example.com/moves.json',
 * allowedHosts: ['studio.example.com'] }  BEFORE this file loads. Only https and only listed hosts are accepted, and
 * every move is cleaned (text only, length-limited) before use. See MOVES-GUIDE.md.
 *
 * These are general movement prompts, not medical advice. Anything meant for stroke or other rehabilitation must be
 * written or reviewed by a qualified clinician before it is added.
 * ===================================================================================================================== */
(function (w) {
  'use strict';
  var CFG = { remoteUrl: '', allowedHosts: [], replace: false, onEvent: null, postMessageOrigin: '' };
  try { var u = w.SENTRA_MOVES_CONFIG || {}; for (var k in u) if (Object.prototype.hasOwnProperty.call(CFG, k)) CFG[k] = u[k]; } catch (_e) { /* defaults */ }

  var GAMES = { quest: 1, dance: 1 }, MODES = { stand: 1, seat: 1 }, FOCUS = { arms: 1, legs: 1, full: 1 }, SIDES = { both: 1, left: 1, right: 1 };
  var ANIMS = { quest: /^(march|circles|side|punch|squat|heel|reach|clap|legext|twist|knee|jack|shrug|lunge|curl|sidebend|kick|ankle|press)$/, dance: /^(steptouch|rollsweep|rollclap|kneelift|sidereach|heeltoe|march|footpump|sweep|groove)$/ };

  function M(id, name, tip, anim, focus, tags) { return { id: id, name: name, tip: tip, anim: anim, focus: focus || 'full', side: 'both', tags: tags || [] }; }
  var LIB = {
    quest: {
      stand: [
        M('q-march', 'March in place', 'Lift your knees to a steady beat. Swing your arms.', 'march'),
        M('q-highmarch', 'Slow high-knee march', 'Lift your knees a little higher, one at a time. Hold a wall or chair if you need.', 'knee'),
        M('q-armcircles', 'Arm circles', 'Big slow circles forward, then backward. Keep shoulders relaxed.', 'circles'),
        M('q-revcircles', 'Reverse arm circles', 'Circle both arms backward, slow and smooth. Breathe steadily.', 'circles'),
        M('q-side', 'Side steps', 'Step side to side with a gentle bounce. Stay light on your feet.', 'side'),
        M('q-sideswing', 'Side steps with arm swing', 'Step to the side and swing your arms across your body.', 'side'),
        M('q-box', 'Shadow boxing', 'Punch forward, alternating arms. Keep knees soft.', 'punch'),
        M('q-upper', 'Uppercut punches', 'Punch upward at a slant, alternating arms. Keep your core gently tight.', 'punch'),
        M('q-squat', 'Chair squats', 'Stand up from a chair, sit back down slowly. Hold on if needed.', 'squat', 'legs'),
        M('q-minisquat', 'Wall-supported mini squats', 'Hold a counter or wall, bend your knees a little, then rise.', 'squat', 'legs'),
        M('q-heel', 'Heel digs', 'Tap each heel forward in turn and pump your arms.', 'heel'),
        M('q-toeheel', 'Toe and heel taps', 'Tap your heel forward, then your toe back, alternating feet.', 'heel'),
        M('q-reach', 'Overhead reach', 'Reach both arms up high, then lower slowly. Breathe out as you lower.', 'reach'),
        M('q-twist', 'Standing twists', 'Turn gently side to side, hands on your chest. Keep your hips facing forward.', 'twist'),
        M('q-clap', 'Clap and sway', 'Clap above your head, then bring your arms down slowly while you sway.', 'clap'),
        M('q-shrug', 'Shoulder rolls and shrugs', 'Lift your shoulders up, roll them back and down. Keep your neck relaxed.', 'shrug'),
        M('q-crossknee', 'Cross-body knee taps', 'Lift a knee and tap it with the opposite hand. Go slowly and hold a support if you need.', 'twist'),
        M('q-stepback', 'Step forward and back', 'Take a small step forward, then back, with a gentle arm swing.', 'march'),
        M('q-jack', 'Low-impact step jacks', 'Step one foot out and raise both arms, then switch. No jumping needed.', 'jack'),
        M('q-curl', 'Air bicep curls', 'Bend and straighten your elbows slowly, one arm then the other, as if lifting a weight.', 'curl', 'arms'),
        M('q-press', 'Overhead presses', 'Push both hands up from your shoulders, then lower with control. Breathe out as you push.', 'press', 'arms'),
        M('q-sidebend', 'Standing side bends', 'Slide one hand down your leg and reach the other arm over. Switch sides slowly.', 'sidebend'),
        M('q-lunge', 'Supported step-back lunges', 'Hold a counter or wall. Step one foot back, bend both knees a little, then switch.', 'lunge', 'legs'),
        M('q-kick', 'Easy front kicks', 'Kick one foot gently forward, low and slow, then switch. Hold a support if you need.', 'kick', 'legs'),
        M('q-armswing', 'Cross-body arm swings', 'Swing both arms across your chest and open them wide. Keep your knees soft.', 'clap', 'arms')
      ],
      seat: [
        M('q-smarch', 'Seated march', 'Sit tall and lift your knees one at a time to a steady beat.', 'march'),
        M('q-shighmarch', 'Seated high-knee march', 'Lift each knee a little higher. Keep your back straight.', 'march'),
        M('q-sreach', 'Arm reaches', 'Reach both arms up high, then lower. Breathe out as you lower.', 'reach'),
        M('q-sside', 'Seated side reach', 'Reach one arm up and over, then the other. Keep both hips on the seat.', 'reach'),
        M('q-spunch', 'Seated punches', 'Punch forward, alternating arms, with your back straight.', 'punch'),
        M('q-supper', 'Seated uppercuts', 'Punch upward at a slant, alternating arms. Breathe steadily.', 'punch'),
        M('q-legext', 'Leg extensions', 'Straighten one leg, hold a second, lower. Switch legs.', 'legext', 'legs'),
        M('q-sheel', 'Seated heel taps', 'Tap each heel forward in turn while you swing your arms.', 'heel'),
        M('q-stwist', 'Seated twists', 'Turn gently side to side, hands on your chest.', 'twist'),
        M('q-sclap', 'Overhead claps', 'Clap above your head, then bring your arms down slowly.', 'clap'),
        M('q-scircles', 'Seated arm circles', 'Slow circles with both arms, forward then backward.', 'circles'),
        M('q-stoe', 'Seated toe raises', 'Keep your heels down, lift your toes, then lower. Switch to heel raises.', 'ankle', 'legs'),
        M('q-sshrug', 'Seated shoulder rolls', 'Roll your shoulders up, back and down. Keep your neck relaxed.', 'shrug'),
        M('q-sstretch', 'Seated overhead stretch', 'Interlace your fingers, reach up and breathe in, then lower and breathe out.', 'reach'),
        M('q-scross', 'Seated cross-body taps', 'Lift a knee and tap it with the opposite hand. Sit tall and go slowly.', 'twist'),
        M('q-sankle', 'Seated ankle circles', 'Lift one foot slightly and circle your ankle both ways. Switch feet.', 'ankle', 'legs'),
        M('q-scurl', 'Seated bicep curls', 'Bend and straighten your elbows slowly, one arm then the other.', 'curl', 'arms'),
        M('q-spress', 'Seated overhead presses', 'Push both hands up from your shoulders, then lower with control.', 'press', 'arms'),
        M('q-sjack', 'Seated jacks', 'Open your arms up and your knees out together, then bring them back in.', 'jack'),
        M('q-ssidebend', 'Seated side bends', 'Slide one hand down the side of the chair and reach the other arm over. Switch.', 'sidebend'),
        M('q-sknee', 'Seated slow knee lifts', 'Lift one knee high, hold a second, lower. Switch legs. Keep your back tall.', 'knee', 'legs'),
        M('q-sswing', 'Seated cross-body arm swings', 'Swing both arms across your chest and open them wide.', 'clap', 'arms')
      ]
    },
    dance: {
      stand: [
        M('d-steptouch', 'Step-touch and sway', 'Step side to side on the beat, swing your arms gently.', 'steptouch', 'full'),
        M('d-widestep', 'Wide step-touch', 'Take bigger steps side to side and let your arms follow the beat.', 'steptouch', 'full'),
        M('d-rollsweep', 'Shoulder rolls and arm sweeps', 'Roll your shoulders, then sweep both arms wide.', 'rollsweep', 'arms'),
        M('d-knee', 'Knee lifts', 'Lift each knee in turn to the beat. Hold the wall if you need.', 'kneelift', 'legs'),
        M('d-kneeswing', 'Knee lifts with arm swing', 'Lift a knee and swing the opposite arm across. Keep it smooth.', 'kneelift', 'legs'),
        M('d-sidereach', 'Side reach', 'Reach one arm up and over, then the other. Keep your hips steady.', 'sidereach', 'arms'),
        M('d-sidesway', 'Side reach and sway', 'Reach up and over while you sway your weight gently from side to side.', 'sidereach', 'arms'),
        M('d-heeltoe', 'Heel-toe taps', 'Tap heel forward, then toe back, alternating feet.', 'heeltoe', 'legs'),
        M('d-marchgroove', 'Marching groove', 'March to the beat and let your arms swing freely.', 'march', 'legs'),
        M('d-rollclap', 'Shoulder rolls and claps', 'Roll your shoulders, then clap to the beat.', 'rollclap', 'arms'),
        M('d-armsway', 'Arm sweeps and sway', 'Sweep your arms out and in while you sway to the beat.', 'sweep', 'arms'),
        M('d-groove', 'Easy groove', 'Move any way that feels good. Keep it smooth.', 'groove', 'full'),
        M('d-armraise', 'Slow step-touch with arm raise', 'Step side to side and raise your arms gently as you step.', 'steptouch', 'full'),
        M('d-kneeclap', 'Knee lifts and claps', 'Lift a knee and clap to the beat. Hold the wall if you need.', 'kneelift', 'legs'),
        M('d-heelswing', 'Heel-toe taps with arm swing', 'Tap heel then toe while you swing your arms in time.', 'heeltoe', 'legs'),
        M('d-rollsway', 'Gentle shoulder rolls and sway', 'Roll your shoulders and sway your weight from side to side.', 'rollsweep', 'arms')
      ],
      seat: [
        M('d-smarch', 'Seated march', 'Sit tall and lift your knees one at a time to the beat.', 'march', 'legs'),
        M('d-shighmarch', 'Seated high march', 'Lift each knee a little higher to the beat. Keep your back straight.', 'march', 'legs'),
        M('d-footpump', 'Foot pumps and ankle circles', 'Point and flex your feet, then circle your ankles.', 'footpump', 'legs'),
        M('d-sheeltoe', 'Seated heel-toe taps', 'Tap heel forward, then toe back, alternating feet.', 'heeltoe', 'legs'),
        M('d-sweep', 'Arm sweeps', 'Sweep both arms out wide and back in with the beat.', 'sweep', 'arms'),
        M('d-ssidereach', 'Seated side reach', 'Reach one arm up and over, then the other.', 'sidereach', 'arms'),
        M('d-srollclap', 'Shoulder rolls and claps', 'Roll your shoulders, then clap to the beat.', 'rollclap', 'arms'),
        M('d-srollsweep', 'Shoulder rolls and arm sweeps', 'Roll your shoulders, then sweep both arms wide.', 'rollsweep', 'arms'),
        M('d-ssteptouch', 'Seated step-touch', 'Tap your feet side to side with the beat and sway your arms.', 'steptouch', 'full'),
        M('d-sgroove', 'Seated groove', 'Move arms and legs together in whatever way feels good.', 'groove', 'full'),
        M('d-sknee', 'Seated knee lifts', 'Lift each knee a little, keeping your back tall, to the beat.', 'kneelift', 'legs'),
        M('d-ssidesway', 'Seated side reach and sway', 'Reach up and over, then sway gently to the other side.', 'sidereach', 'arms'),
        M('d-ssweepclap', 'Seated arm sweeps and claps', 'Sweep your arms wide, then bring them together in a clap.', 'sweep', 'arms'),
        M('d-sfoottap', 'Seated foot taps', 'Tap your feet in turn to the beat and let your arms follow.', 'heeltoe', 'legs')
      ]
    }
  };

  /* ---------- cleaning: anything that comes from outside is text only and length-limited ---------- */
  function txt(v, max) { return typeof v === 'string' ? v.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : ''; }
  function clean(game, m) {
    if (!m || typeof m !== 'object') return null;
    var name = txt(m.name, 60), tip = txt(m.tip, 220); if (!name || !tip) return null;
    var id = txt(m.id, 40).replace(/[^A-Za-z0-9_-]/g, '') || ('c-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30));
    var tags = Array.isArray(m.tags) ? m.tags.map(function (t) { return txt(t, 24); }).filter(Boolean).slice(0, 6) : [];
    return { id: id, name: name, tip: tip, anim: ANIMS[game].test(m.anim || '') ? m.anim : '', focus: FOCUS[m.focus] ? m.focus : 'full', side: SIDES[m.side] ? m.side : 'both', tags: tags };
  }
  function list(game, mode) { return (LIB[game] && LIB[game][mode]) ? LIB[game][mode].slice() : []; }
  function register(game, mode, moves, opts) {
    if (!GAMES[game] || !MODES[mode] || !Array.isArray(moves)) return 0;
    var out = moves.slice(0, 200).map(function (m) { return clean(game, m); }).filter(Boolean);
    if (opts && opts.replace) LIB[game][mode] = [];
    var cur = LIB[game][mode], added = 0;
    out.forEach(function (m) { var i = cur.findIndex(function (x) { return x.id === m.id; }); if (i >= 0) cur[i] = m; else cur.push(m); added++; });
    return added;
  }

  /* ---------- a different session every time ---------- */
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function histKey(game, mode) { return 'sentra_moves_hist_' + game + '_' + mode; }
  function getHist(game, mode) { try { var h = JSON.parse(w.localStorage.getItem(histKey(game, mode)) || '[]'); return Array.isArray(h) ? h.slice(0, 3) : []; } catch (_e) { return []; } }
  function setHist(game, mode, ids) { try { var h = getHist(game, mode); h.unshift(ids); w.localStorage.setItem(histKey(game, mode), JSON.stringify(h.slice(0, 3))); } catch (_e) { /* storage blocked */ } }
  // Moves used in the last 3 sessions are much less likely to come up again (last session least likely), so each session feels new.
  function weightOf(m, hist) { var AGE = [0.06, 0.3, 0.6]; for (var i = 0; i < hist.length; i++) if (hist[i].indexOf(m.id) >= 0) return AGE[i]; return 1; }
  function weighted(pool, hist, count) {
    var left = pool.slice(), out = [];
    while (out.length < count && left.length) {
      var tot = 0, ws = left.map(function (m) { var x = weightOf(m, hist); tot += x; return x; }), r = Math.random() * tot, k = 0;
      while (k < left.length - 1 && r >= ws[k]) { r -= ws[k]; k++; }
      out.push(left.splice(k, 1)[0]);
    }
    return out;
  }
  // Spread the moves so the same animation is not on screen twice in a row where possible.
  function spread(a) {
    var out = [], rest = a.slice();
    while (rest.length) {
      var prev = out.length ? out[out.length - 1].anim : null, i = rest.findIndex(function (m) { return !prev || m.anim !== prev; });
      out.push(rest.splice(i < 0 ? 0 : i, 1)[0]);
    }
    return out;
  }
  function pick(game, mode, count, opts) {
    var pool = list(game, mode); count = Math.max(1, count | 0); if (!pool.length) return [];
    var hist = getHist(game, mode), fresh = pool;
    if (hist.length && hist[0].length) {                                   // never repeat a move from the session just before this one, if enough others exist
      fresh = pool.filter(function (m) { return hist[0].indexOf(m.id) < 0; });
      if (fresh.length < count) fresh = pool;
    }
    var chosen = weighted(fresh, hist, count);
    while (chosen.length < count) chosen = chosen.concat(shuffle(pool)).slice(0, count);          // a short pool is reshuffled to fill a long session
    if (opts && opts.balanceFocus && pool.length > count) {                                       // dance: always some arm work and some leg work
      ['arms', 'legs'].forEach(function (f) {
        if (!chosen.some(function (m) { return m.focus === f; })) {
          var extra = weighted(fresh.filter(function (m) { return m.focus === f && chosen.indexOf(m) < 0; }), hist, 1)[0];
          if (extra) { var idx = chosen.findIndex(function (m) { return m.focus === 'full'; }); chosen[idx >= 0 ? idx : chosen.length - 1] = extra; }
        }
      });
    }
    chosen = spread(shuffle(chosen));
    setHist(game, mode, chosen.map(function (m) { return m.id; }));
    return chosen.map(function (m) { return JSON.parse(JSON.stringify(m)); });
  }

  /* ---------- events for integrations ---------- */
  function emit(game, type, detail) {
    try {
      var d = Object.assign({ game: game, type: type, at: Date.now() }, detail || {});
      w.dispatchEvent(new w.CustomEvent('sentra:' + type, { detail: d }));
      if (typeof CFG.onEvent === 'function') CFG.onEvent(type, d);
      // When the game is shown inside another app (a VR headset's browser view, a Unity or WebXR shell), tell that app too.
      // Only to the one origin you list, never to '*'.
      if (CFG.postMessageOrigin && w.parent && w.parent !== w) w.parent.postMessage({ source: 'sentra-moves', type: type, detail: d }, CFG.postMessageOrigin);
    } catch (_e) { /* an integration must never break an exercise session */ }
  }

  /* ---------- optional remote source ---------- */
  function loadRemote() {
    try {
      if (!CFG.remoteUrl || typeof w.fetch !== 'function') return Promise.resolve(0);
      var u = new URL(CFG.remoteUrl);
      if (u.protocol !== 'https:' || (CFG.allowedHosts || []).indexOf(u.hostname) < 0) { console.warn('Sentra moves: remote source not allowed'); return Promise.resolve(0); }
      return w.fetch(u.href, { credentials: 'omit', cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
        if (!t || t.length > 200000) return 0;
        var j = JSON.parse(t), n = 0;
        ['quest', 'dance'].forEach(function (g) { ['stand', 'seat'].forEach(function (m) { if (j && j[g] && Array.isArray(j[g][m])) n += register(g, m, j[g][m], { replace: !!(j.replace || CFG.replace) }); }); });
        return n;
      }).catch(function () { return 0; });
    } catch (_e) { return Promise.resolve(0); }
  }

  w.SentraMoves = { register: register, list: list, pick: pick, emit: emit, config: CFG, ready: loadRemote() };
})(window);
