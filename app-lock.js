/* app-lock.js: asks for the PIN every time Sentra-X is opened (including every refresh) and again when
   the person comes back after leaving the app for a short while, even though they are still signed in.
   This keeps patient information away from someone who just picks up the phone.

   How it fits in (nothing existing is changed):
   - It reuses the PIN the person already set up (More > Set / Change PIN). No PIN set = no lock.
   - It only CHECKS the PIN on the phone (the same encrypted PIN vault auth.js made). It never signs in or out
     by itself and needs no internet, so it also works offline and if Firebase is slow to load.
   - Signed out? There is nothing to protect, so the lock steps aside and the normal login screen shows.
   - "Use email & password instead" is the way back in if the PIN is forgotten: it signs out, you log in with email and password,
     and your PIN is KEPT (it is not reset). To choose a new PIN: More > Set / Change PIN.
   - More > App lock can turn it off, but only after entering the PIN.

   Honest limit: this is a screen lock for a phone that is picked up, not encryption of the data stored in the browser. */
(function () {
  'use strict';

  var GRACE_MS = 30 * 1000;       // away from the app for longer than this = lock again on return
  var FREE_TRIES = 5;             // wrong PINs in a row before a short wait is forced
  var WAIT_STEPS = [30, 60, 120, 300, 900]; // seconds to wait after the 5th, 6th, 7th... wrong PIN in a row

  var overlay = document.getElementById('applock-overlay');
  if (!overlay) return;

  function $(id) { return document.getElementById(id); }
  function hideOverlay() { overlay.style.display = 'none'; }

  var buf = '', busy = false, locked = false, purpose = 'open', signedIn, waitTimer = 0;
  var hiddenAt = 0, bootUid = null, bootSignIn = null, seenUser = false, leaving = false;   // leaving: "Use email & password instead" is in progress, keep the cover up until the page reloads

  try {
    var canCrypto = !!(window.crypto && crypto.subtle && window.TextEncoder);

    function store(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function put(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
    function pinIsSet() { return store('pinEnrolledOnThisDevice') === 'true' && !!store('pinVaultV1'); }
    // Set when the person just chose "Use email & password instead" / signed out: the sign-in page must show, not the lock.
    function skipLockOnce() { try { return sessionStorage.getItem('sx_skip_pin_prompt') === '1'; } catch (e) { return false; } }
    // Known to be signed out on this phone: there is nothing to protect, and the sign-in page (with its own PIN keypad) shows instead.
    function signedOutHint() { return store('sx_auth_hint') === 'out'; }
    function lockIsOn() { return canCrypto && pinIsSet() && store('appLockOff') !== '1' && !skipLockOnce() && !signedOutHint(); }

    /* ---------- check the PIN against the on-device vault (same recipe as auth.js) ---------- */
    function b64uToBuf(s) {
      var clean = String(s).replace(/\s+/g, '').replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/');
      if (clean.length % 4 === 1 || /[^A-Za-z0-9+/]/.test(clean)) throw new Error('bad value');
      var bin = atob(clean + '=='.slice(0, (4 - (clean.length % 4)) % 4)), out = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out.buffer;
    }
    // resolves true (right PIN), false (wrong PIN) or 'broken' (vault unreadable: do not trap the person out)
    function checkPin(pin) {
      var vault, salt, iv, data;
      try {
        vault = JSON.parse(store('pinVaultV1'));
        salt = new Uint8Array(b64uToBuf(vault.salt)); iv = new Uint8Array(b64uToBuf(vault.iv)); data = b64uToBuf(vault.data);
      } catch (e) { return Promise.resolve('broken'); }
      return crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey'])
        .then(function (k) { return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: 250000, hash: 'SHA-256' }, k, { name: 'AES-GCM', length: 256 }, false, ['decrypt']); })
        .then(function (key) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, data); })
        .then(function () { return true; }, function () { return false; });
    }

    /* ---------- wrong-PIN counter (kept on the phone, so refreshing does not reset it) ---------- */
    function fails() { return parseInt(store('appLockFails'), 10) || 0; }
    function waitLeftMs() { return Math.max(0, (parseInt(store('appLockUntil'), 10) || 0) - Date.now()); }
    function clearFails() { put('appLockFails', null); put('appLockUntil', null); }

    /* ---------- screen ---------- */
    function say(msg) { var e = $('al-error'); if (e) e.textContent = msg || ''; }
    function drawDots() {
      var d = overlay.querySelectorAll('.al-dot');
      for (var i = 0; i < d.length; i++) d[i].classList.toggle('on', i < buf.length);
    }
    function shake() {
      var d = $('al-dots'); if (!d) return;
      d.classList.remove('al-shake'); void d.offsetWidth; d.classList.add('al-shake');
    }
    function setKeys(enabled) { overlay.classList.toggle('al-wait', !enabled); }

    function tickWait() {
      var left = waitLeftMs();
      if (left <= 0) { clearInterval(waitTimer); waitTimer = 0; setKeys(true); say(''); buf = ''; drawDots(); return; }
      setKeys(false);
      var s = Math.ceil(left / 1000);
      say('Too many wrong tries. Try again in ' + (s >= 60 ? Math.ceil(s / 60) + ' min' : s + ' s') + '.');
    }
    function startWaitIfAny() {
      if (waitTimer) { clearInterval(waitTimer); waitTimer = 0; }
      if (waitLeftMs() > 0) { tickWait(); waitTimer = setInterval(tickWait, 1000); } else setKeys(true);
    }

    function paint() {
      var off = purpose === 'disable';
      $('al-title').textContent = off ? 'Turn off app lock' : 'Sentra-X is locked';
      $('al-sub').textContent = off ? 'Enter your PIN to confirm' : 'Enter your PIN to open';
      $('al-forgot').textContent = off ? 'Cancel' : 'Use email & password instead';
      say(''); buf = ''; busy = false; drawDots(); startWaitIfAny();
    }

    function show(p) {
      purpose = p || 'open';
      try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) { /* ignore */ }
      paint();
      overlay.style.display = 'flex';
    }
    function lock() {
      if (!lockIsOn()) { hideOverlay(); return; }
      locked = true; show('open');
    }
    function release() { locked = false; buf = ''; try { drawDots(); } catch (e) { /* ignore */ } hideOverlay(); }   // dots are emptied too, so the next lock screen never starts with old yellow dots

    /* ---------- keypad ---------- */
    function submit() {
      busy = true;
      var tried = buf;
      checkPin(tried).then(function (r) {
        busy = false;
        if (r === true || r === 'broken') {
          clearFails();
          // Signed out (or sign-in not restored yet) but this phone has a PIN: auth.js is about to show its own PIN keypad.
          // Hand it the PIN just typed so the person does not have to enter it a second time.
          if (purpose === 'open' && r === true && signedIn !== true) {
            try { window.__sxCarriedPin = { pin: tried, at: Date.now() }; setTimeout(function () { window.__sxCarriedPin = null; }, 20000); } catch (e) { /* ignore */ }
          }
          if (purpose === 'disable' && r === true) { put('appLockOff', '1'); updateLabel(); hideOverlay(); alert('App lock is off. Turn it back on any time from More > App lock.'); purpose = 'open'; return; }
          release(); return;
        }
        var n = fails() + 1; put('appLockFails', String(n));
        if (n >= FREE_TRIES) put('appLockUntil', String(Date.now() + WAIT_STEPS[Math.min(n - FREE_TRIES, WAIT_STEPS.length - 1)] * 1000));
        buf = ''; drawDots(); shake();
        if (waitLeftMs() > 0) startWaitIfAny(); else say('Incorrect PIN. Try again.');
      }).catch(function () { busy = false; buf = ''; drawDots(); say('Could not check the PIN. Try again.'); });
    }
    function press(d) {
      if (busy || buf.length >= 4 || waitLeftMs() > 0) return;
      buf += d; drawDots(); say('');
      if (buf.length === 4) submit();
    }
    function back() { if (busy) return; buf = buf.slice(0, -1); drawDots(); }

    $('al-keypad').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null;
      if (!b || !this.contains(b)) return;
      var k = b.getAttribute('data-k');
      if (k === 'del') back(); else if (k) press(k);
    });

    $('al-forgot').addEventListener('click', function () {
      if (purpose === 'disable') { hideOverlay(); purpose = 'open'; buf = ''; return; }
      try {
        if (window.firebase && firebase.auth) {
          leaving = true;
          try { sessionStorage.setItem('sx_skip_pin_prompt', '1'); } catch (e) { /* ignore */ }
          put('sx_auth_hint', 'out');
          window.__sxLeavingToLogin = true;
          try { if (typeof window.showAuthScreen === 'function') window.showAuthScreen(); var ao = document.getElementById('auth-overlay'); if (ao) ao.style.display = 'flex'; } catch (e) { /* ignore */ }
          hideOverlay();   // the sign-in page is already up underneath, so this shows it at once (no reload, no blank page)
          firebase.auth().signOut().then(function () { try { if (window.sxWipeDeviceData) window.sxWipeDeviceData(); } catch (e) { /* ignore */ } put('sx_auth_hint', 'out'); leaving = false; }).catch(function () { leaving = false; window.__sxLeavingToLogin = false; put('sx_auth_hint', 'in'); var ao2 = document.getElementById('auth-overlay'); if (ao2) ao2.style.display = 'none'; overlay.style.display = 'flex'; say('Could not sign out right now. Check your connection and try again.'); });
          return;
        }
      } catch (e) { /* fall through */ }
      say('Signing out needs a connection. Connect and try again.');
    });

    /* ---------- More menu: turn the lock on or off ---------- */
    function updateLabel() {
      var s = $('nav-applock-state'); if (!s) return;
      s.textContent = !pinIsSet() ? ': no PIN' : (store('appLockOff') === '1' ? ': off' : ': on');
    }
    window.sxToggleAppLock = function () {
      if (!pinIsSet()) {
        if (confirm('App lock uses your PIN. Set a PIN now?') && typeof window.openQuickUnlockSettings === 'function') window.openQuickUnlockSettings();
        return;
      }
      if (store('appLockOff') === '1') {
        put('appLockOff', null); updateLabel();
        alert('App lock is on. Sentra-X will ask for your PIN each time it opens, and after you have been away from it for 30 seconds.');
        return;
      }
      show('disable');
    };
    updateLabel();
    setInterval(function () { if (!document.hidden) updateLabel(); }, 3000);

    /* ---------- when to lock ---------- */
    // 1) Opening or refreshing the app: covered immediately (the page already showed the lock before this file loaded).
    // Coming straight back from Pharmacy, Lab tests or My care team (Back button): they were just using the app, so no PIN.
    function fromModule() {
      try { var t = Number(store('sx_module_left') || 0); put('sx_module_left', null); return !!t && Date.now() - t < 600000; } catch (e) { return false; }
    }
    if (lockIsOn() && !fromModule()) lock(); else hideOverlay();

    // 2) Coming back after leaving the app for a while.
    function maybeLockOnReturn() {
      var away = hiddenAt ? Date.now() - hiddenAt : 0; hiddenAt = 0;
      if (away >= GRACE_MS && fromModule()) return;
      if (away >= GRACE_MS && signedIn !== false && !locked && lockIsOn()) lock();
    }
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now(); else maybeLockOnReturn();
    });
    window.addEventListener('pagehide', function () { hiddenAt = Date.now(); });
    window.addEventListener('pageshow', function (e) { if (e.persisted) maybeLockOnReturn(); });

    // 3) Sign-in state: signed out = nothing to protect; a fresh login (password or PIN) = just proved who they are.
    try {
      if (window.firebase && firebase.auth) {
        firebase.auth().onAuthStateChanged(function (user) {
          signedIn = !!user;
          if (!user) {
            if (locked && purpose === 'open' && !leaving) {
              try { if (localStorage.getItem('pinEnrolledOnThisDevice') === 'true' && sessionStorage.getItem('sx_skip_pin_prompt') !== '1' && typeof window.openPinUnlock === 'function') window.openPinUnlock(true); } catch (e) { /* the login page below is the fallback */ }   // same look, so there is no visible change
              put('sx_auth_hint', 'out');
              release();
            }
            return;
          }
          var t = user.metadata && user.metadata.lastSignInTime;
          if (!seenUser) { seenUser = true; bootUid = user.uid; bootSignIn = t; return; }    // session restored at launch: stay locked
          if (locked && purpose === 'open' && (user.uid !== bootUid || t !== bootSignIn)) release(); // new sign-in this session
        });
      }
    } catch (e) { /* the lock still works without the sign-in listener */ }
  } catch (err) {
    // Never trap anyone behind a lock screen that is not working.
    hideOverlay();
    try { console.error('Sentra-X app lock failed to start:', err && err.message); } catch (e) { /* ignore */ }
  }
})();
