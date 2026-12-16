// Sentra-X auth.js — handles login, signup, logout, and loading saved data from Firestore.
// Expects: firebase (compat SDK) already initialized in index.html before this file loads.
// Expects HTML elements: #auth-overlay, #auth-email, #auth-password, #auth-error,
// #onboarding-overlay. Expects script.js to define window.refreshAllUI (optional).

(function() {
  if (typeof firebase === 'undefined') {
    console.error('Sentra-X: firebase SDK not found. Check that the Firebase <script> tags in index.html load before auth.js.');
    return;
  }

  window.showAuthScreen = function() {
    const el = document.getElementById('auth-overlay');
    if (el) el.style.display = 'flex';
  };

  window.hideAuthScreen = function() {
    const el = document.getElementById('auth-overlay');
    if (el) el.style.display = 'none';
  };

  // Tracks whether the shared login/signup screen is currently in "log in"
  // or "sign up" mode, so the consent checkbox only ever shows when someone
  // is actually creating an account — never during an ordinary login.
  let authMode = 'login';

  window.toggleAuthMode = function() {
    authMode = authMode === 'login' ? 'signup' : 'login';
    const heading = document.getElementById('auth-heading');
    const subheading = document.getElementById('auth-subheading');
    const consentRow = document.getElementById('auth-consent-row');
    const submitBtn = document.getElementById('auth-submit-btn');
    const switchBtn = document.querySelector('#auth-overlay .switch');
    const errorEl = document.getElementById('auth-error');
    if (errorEl) errorEl.textContent = '';
    try { var ov = document.getElementById('auth-overlay'); if (ov) ov.classList.toggle('is-signup', authMode === 'signup'); } catch (_e) { /* cosmetic only */ }
    if (authMode === 'signup') {
      if (heading) heading.textContent = 'Create Account';
      if (subheading) subheading.textContent = 'Create your free Sentra-X account in a minute.';
      if (consentRow) consentRow.style.display = 'flex';
      if (submitBtn) submitBtn.textContent = 'Sign Up';
      if (switchBtn) switchBtn.textContent = 'Already have an account? Log In';
    } else {
      if (heading) heading.textContent = 'Welcome Back';
      if (subheading) subheading.textContent = 'Log in or create your Sentra-X account.';
      if (consentRow) consentRow.style.display = 'none';
      if (submitBtn) submitBtn.textContent = 'Log In';
      if (switchBtn) switchBtn.textContent = "Don't have an account? Sign Up";
    }
  };

  // Log In / Sign Up button: shows it is working and cannot be tapped twice while it is.
  function authBusy(on) {
    try {
      const b = document.getElementById('auth-submit-btn'); if (!b) return;
      b.disabled = !!on;
      b.textContent = on ? (authMode === 'signup' ? 'Creating account…' : 'Logging in…') : (authMode === 'signup' ? 'Sign Up' : 'Log In');
    } catch (_e) { /* cosmetic only */ }
  }
  // Plain-English sign-in errors (Firebase's own wording looks like "Firebase: Error (auth/invalid-credential).").
  function friendlyAuthError(err) {
    const c = (err && err.code) || '';
    if (c === 'auth/invalid-credential' || c === 'auth/wrong-password' || c === 'auth/user-not-found' || c === 'auth/invalid-login-credentials') return 'Email or password is not right. Please check and try again.';
    if (c === 'auth/invalid-email') return 'That email address does not look right.';
    if (c === 'auth/email-already-in-use') return 'An account with this email already exists. Please log in instead.';
    if (c === 'auth/weak-password') return 'Please use at least 6 characters for your password.';
    if (c === 'auth/too-many-requests') return 'Too many attempts. Please wait a few minutes, or reset your password.';
    if (c === 'auth/network-request-failed') return 'No connection. Check your signal and try again.';
    if (c === 'auth/user-disabled') return 'This account has been disabled. Please contact support.';
    return 'Something went wrong. Please try again.';
  }
  // Right after a fresh sign-in this phone has none of the person's data yet. Without this, the Home screen shows for a moment
  // as empty ("No readings yet", no name) and then fills in. The cover holds the Sentra-X logo until the data has arrived
  // (never longer than 6 seconds) and then fades away.
  function sxSettleOn() {
    try {
      if (document.getElementById('sx-settle')) return;
      const st = document.createElement('style'); st.id = 'sx-settle-css';
      st.textContent = '@keyframes sxSettlePulse{0%,100%{opacity:.55;transform:scale(.96)}50%{opacity:1;transform:scale(1)}}';
      document.head.appendChild(st);
      const d = document.createElement('div'); d.id = 'sx-settle'; d.setAttribute('aria-hidden', 'true');
      d.style.cssText = 'position:fixed;inset:0;z-index:99990;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 30% 20%,#1e40af 0%,#0b1220 70%) #0b1220;';
      d.innerHTML = '<img src="icon-192-1.png" alt="" width="64" height="64" style="border-radius:16px;animation:sxSettlePulse 1.2s ease-in-out infinite">';
      document.body.appendChild(d);
      setTimeout(sxSettleOff, 6000);
    } catch (_e) { /* cosmetic only */ }
  }
  function sxSettleOff() {
    try {
      const d = document.getElementById('sx-settle'); if (!d) return;
      d.style.transition = 'opacity .2s ease'; d.style.opacity = '0';
      setTimeout(function () { try { d.remove(); const s = document.getElementById('sx-settle-css'); if (s) s.remove(); } catch (_e) { /* ignore */ } }, 230);
    } catch (_e) { /* ignore */ }
  }

  window.submitAuth = function() {
    if (authMode === 'signup') { window.signUp(); } else { window.logIn(); }
  };

  // Shared across every sign-in path below (password, biometric, PIN) —
  // all four ultimately need a real network call to Firebase to finish,
  // even PIN unlock's local decryption step. Checking upfront gives a
  // clear, specific reason instead of Firebase's generic network-error
  // message, which doesn't tell someone offline what's actually wrong.
  function requireOnlineOrExplain(errorEl) {
    if (navigator.onLine) return true;
    if (errorEl) errorEl.textContent = "You're offline — connect to the internet to log in.";
    return false;
  }

  window.signUp = function() {
    const emailEl = document.getElementById('auth-email');
    const passwordEl = document.getElementById('auth-password');
    const errorEl = document.getElementById('auth-error');
    if (!emailEl || !passwordEl || !errorEl) { console.error('Sentra-X: auth form elements missing from page.'); return; }

    const email = emailEl.value.trim();
    const password = passwordEl.value;
    errorEl.textContent = '';
    if (!requireOnlineOrExplain(errorEl)) return;

    if (!email || !password) { errorEl.textContent = 'Please enter both email and password.'; return; }
    const consentEl = document.getElementById('auth-consent');
    if (consentEl && !consentEl.checked) { errorEl.textContent = 'Please agree to the Privacy Policy to create an account.'; return; }
    // Captured synchronously, before the async call — signInWithEmailAndPassword's
    // promise and Firebase's onAuthStateChanged listener don't have a
    // guaranteed order relative to each other, so waiting for the promise
    // to resolve to set this risks onAuthStateChanged (and the quick-unlock
    // prompt it can trigger) firing first and finding nothing here yet.
    window.__lastAuthEmail = email;
    window.__lastAuthPassword = password;
    authBusy(true);
    firebase.auth().createUserWithEmailAndPassword(email, password)
      .then(function() {
        setTimeout(function () { authBusy(false); }, 1500);
        console.log('Sentra-X: sign up successful.');
        // Keep a dated record of what the person agreed to (version of the policy and when).
        try { if (typeof syncToFirestore === 'function') syncToFirestore({ consents: { privacy: { version: '2026-11-18', at: Date.now(), ageConfirmed: true } } }); } catch (_e) { /* not critical */ }
      })
      .catch(function(err) {
        console.error('Sentra-X sign up error:', err.code, err.message);
        authBusy(false);
        errorEl.textContent = friendlyAuthError(err);
        window.__lastAuthEmail = null;
        window.__lastAuthPassword = null;
      });
  };

  // SESSION KEEPING (this was the cause of "kicked back to the login page for no reason").
  // Persistence used to be NONE: the sign-in lived only in memory, so ANY page reload threw the person back to the
  // login screen. Reloads happen on their own in normal use: Android reclaiming the app's memory while it sits in the
  // background, the automatic update reload in sw-update.js, pull-down-to-refresh, the Refresh button, and the offline
  // retry page. Now:
  //   - Android app (Capacitor): LOCAL, the person stays signed in until they tap Sign Out. It is their own phone's app.
  //   - Browser / installed web app: SESSION, which survives reloads and background/foreground switches but still
  //     asks for a fresh login after the tab or app is fully closed (good for a shared family phone).
  // The old code also signed out any saved session on every start; that is removed, otherwise it would undo the above.
  (function () {
    var isApp = false;
    try { isApp = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform()); } catch (_e) { isApp = false; }
    var mode = isApp ? firebase.auth.Auth.Persistence.LOCAL : firebase.auth.Auth.Persistence.SESSION;
    firebase.auth().setPersistence(mode).catch(function (err) {
      console.error('Sentra-X: could not set sign-in persistence:', err.message);
      // fall back to session storage so a reload still does not log the person out
      try { return firebase.auth().setPersistence(firebase.auth.Auth.Persistence.SESSION); } catch (_e) { /* give up quietly */ }
    });
  })();

  // ======================================================================
  // Quick Unlock — fingerprint/face (WebAuthn) and PIN, as two independent
  // shortcuts on top of ordinary email/password login. Neither ever
  // replaces it; persistence stays NONE (a shared family device still
  // requires re-authenticating each time), this just makes that required
  // re-authentication faster on a device someone actually owns.
  // ======================================================================

  function base64urlToBuffer(base64url) {
    // Tolerant decoder: ignores whitespace and any existing '=' padding, accepts
    // both base64 and base64url. (The old one blindly appended '=' and let
    // atob() throw on anything unexpected — the cause of the enrollment error.)
    const clean = String(base64url).replace(/\s+/g, '').replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/');
    if (clean.length % 4 === 1 || /[^A-Za-z0-9+/]/.test(clean)) throw new Error('invalid base64 value');
    const padded = clean + '=='.slice(0, (4 - (clean.length % 4)) % 4);
    const binary = atob(padded);
    const buffer = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) buffer[i] = binary.charCodeAt(i);
    return buffer.buffer;
  }
  function bufferToBase64url(buffer) {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  // --- PIN Unlock ---------------------------------------------------------
  // Genuinely different security shape from fingerprint, and it's
  // important to be honest about that rather than dress it up as
  // equivalent: a 4-digit PIN has far fewer possible combinations than a
  // biometric match, so this is a convenience layer appropriate for a
  // personal device, not a strong security boundary. What it IS built
  // properly: the PIN is never stored anywhere, on this device or any
  // server. Instead it derives an encryption key (PBKDF2, 250,000
  // iterations, random salt) used to encrypt the account's email/password
  // into a local-only "vault". A wrong PIN doesn't get compared against
  // anything — it just derives the wrong key, and AES-GCM's built-in
  // integrity check makes decryption fail outright. Everything here stays
  // on-device; the Worker/backend is never involved in PIN unlock at all.
  async function deriveKeyFromPin(pin, saltBytes) {
    const pinKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: saltBytes, iterations: 250000, hash: 'SHA-256' },
      pinKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function setupPinUnlock(pin, email, password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKeyFromPin(pin, salt);
    const plaintext = new TextEncoder().encode(JSON.stringify({ email: email, password: password }));
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, plaintext);
    localStorage.setItem('pinVaultV1', JSON.stringify({
      salt: bufferToBase64url(salt.buffer),
      iv: bufferToBase64url(iv.buffer),
      data: bufferToBase64url(ciphertext)
    }));
    localStorage.setItem('pinEnrolledOnThisDevice', 'true');
    // Remember WHICH account this PIN belongs to, so a different account signing in on this phone can never inherit it.
    try { const cu = firebase.auth().currentUser; if (cu) localStorage.setItem('pinOwnerUid', cu.uid); } catch (_e) { /* ignore */ }
  }

  // The PIN no longer matches the account (for example the password was changed): clear it so the person can set a fresh one.
  function sxDropStalePin() {
    try { ['pinVaultV1', 'pinEnrolledOnThisDevice', 'pinOwnerUid'].forEach(function (k) { localStorage.removeItem(k); }); } catch (_e) { /* ignore */ }
    try { sessionStorage.removeItem('quickUnlockEnrollDismissed'); } catch (_e) { /* ignore */ }
    try { updateAuthScreenQuickUnlockButtons(); } catch (_e) { /* ignore */ }
  }

  async function unlockWithPin(pin) {
    const vaultRaw = localStorage.getItem('pinVaultV1');
    if (!vaultRaw) throw new Error('No PIN set up on this device.');
    const vault = JSON.parse(vaultRaw);
    const salt = new Uint8Array(base64urlToBuffer(vault.salt));
    const iv = new Uint8Array(base64urlToBuffer(vault.iv));
    const key = await deriveKeyFromPin(pin, salt);
    const ciphertext = base64urlToBuffer(vault.data);
    // Throws here — via AES-GCM's authentication tag — if the PIN (and so
    // the derived key) is wrong. That failure IS the "wrong PIN" check;
    // there's no separate comparison to bypass.
    const plaintextBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, ciphertext);
    const creds = JSON.parse(new TextDecoder().decode(plaintextBuf));
    return firebase.auth().signInWithEmailAndPassword(creds.email, creds.password).catch(function (e) {
      // The PIN was right (it decrypted) but the saved password is not accepted any more: it was changed or reset.
      const c = e && e.code;
      if (c === 'auth/wrong-password' || c === 'auth/invalid-credential' || c === 'auth/invalid-login-credentials' || c === 'auth/user-not-found' || c === 'auth/user-disabled') {
        const err = new Error('stale-pin'); err.sxStalePin = true; throw err;
      }
      throw e;
    });
  }

  // PIN entry-screen state machine — shared between first-time setup
  // (two steps: enter, then confirm) and everyday unlock (one step).
  let pinScreenMode = null; // 'setup-enter' | 'setup-confirm' | 'unlock'
  let pinBuffer = '';
  let pinFirstEntry = '';
  let pinFailedAttempts = 0;

  function updatePinDots() {
    for (let i = 0; i < 4; i++) {
      const dot = document.getElementById('pin-dot-' + i);
      if (dot) dot.classList.toggle('filled', i < pinBuffer.length);
    }
  }
  function shakePinDots() {
    for (let i = 0; i < 4; i++) {
      const dot = document.getElementById('pin-dot-' + i);
      if (dot) {
        dot.classList.add('error-shake');
        setTimeout(function() { dot.classList.remove('error-shake'); }, 400);
      }
    }
  }

  window.openPinSetup = function() {
    try { document.getElementById('pin-screen-overlay').classList.remove('pl-look'); } catch (_e) { /* cosmetic */ }   // creating a PIN keeps its own look
    pinScreenMode = 'setup-enter';
    pinBuffer = '';
    pinFirstEntry = '';
    document.getElementById('pin-screen-title').textContent = 'Create a PIN';
    document.getElementById('pin-screen-subtitle').textContent = 'Choose a 4-digit PIN for this device';
    document.getElementById('pin-screen-error').textContent = '';
    document.getElementById('pin-screen-cancel').textContent = 'Cancel';
    updatePinDots();
    document.getElementById('pin-screen-overlay').style.display = 'flex';
  };

  // PIN setup needs the account password once (to lock it into the PIN). If the session was simply restored, ask for it here.
  var _openPinSetup = window.openPinSetup;
  window.openPinSetup = function () {
    var u = window.firebase && firebase.auth().currentUser;
    if (window.__lastAuthPassword || !u || !u.email) { _openPinSetup(); return; }
    var o = document.createElement('div'); o.id = 'pin-pw-overlay';
    o.style.cssText = 'position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(5,10,20,.85)';
    o.innerHTML = '<div style="max-width:340px;width:100%;padding:22px;border-radius:20px;background:#0f1b33;border:1px solid #243457;color:#fff"><h2 style="margin:0 0 6px;font-size:20px">Confirm your password</h2><p style="margin:0 0 12px;font-size:13.5px;color:#94a3b8">Needed once, to set up your PIN on this phone.</p><input id="pin-pw" type="password" placeholder="Password" autocomplete="current-password" style="width:100%;margin:0 0 8px"><div id="pin-pw-err" style="color:#fca5a5;font-size:13px;min-height:18px"></div><button id="pin-pw-go" style="width:100%;margin:6px 0">Continue</button><button id="pin-pw-no" class="switch" style="width:100%;margin:0">Cancel</button></div>';
    document.body.appendChild(o);
    document.getElementById('pin-pw-no').onclick = function () { o.remove(); };
    document.getElementById('pin-pw-go').onclick = function () {
      var pw = document.getElementById('pin-pw').value; if (!pw) return;
      u.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(u.email, pw)).then(function () {
        window.__lastAuthEmail = u.email; window.__lastAuthPassword = pw; o.remove(); _openPinSetup();
      }).catch(function () { document.getElementById('pin-pw-err').textContent = 'That password is not right.'; });
    };
  };

  window.openPinUnlock = function(fromLaunch) {
    if (fromLaunch !== true && !requireOnlineOrExplain(document.getElementById('auth-error'))) return;   // a tap on the button while offline: say so on the login page
    pinScreenMode = 'unlock';   // opens even if the phone reports offline for a moment at launch; the note below says what to do, and nothing flips to another screen
    pinBuffer = '';
    try { document.getElementById('pin-screen-overlay').classList.add('pl-look'); } catch (_e) { /* cosmetic */ }   // same look as the lock screen
    document.getElementById('pin-screen-title').textContent = 'Sentra-X is locked';
    document.getElementById('pin-screen-subtitle').textContent = 'Enter your PIN to open';
    document.getElementById('pin-screen-error').style.color = '';
    document.getElementById('pin-screen-error').textContent = navigator.onLine === false ? "You're offline. Connect to the internet to log in." : '';
    document.getElementById('pin-screen-cancel').textContent = 'Use email & password instead';
    updatePinDots();
    document.getElementById('pin-screen-overlay').style.display = 'flex';
    // The lock screen (app-lock.js) already accepted this PIN a moment ago: use it once instead of asking again.
    try {
      var carried = window.__sxCarriedPin; window.__sxCarriedPin = null;
      if (carried && /^\d{4}$/.test(carried.pin || '') && Date.now() - carried.at < 20000 && pinFailedAttempts < 5) {
        pinBuffer = carried.pin; updatePinDots();
        setTimeout(function () { if (pinScreenMode === 'unlock' && pinBuffer.length === 4) handlePinComplete(); }, 120);
      }
    } catch (_e) { /* the keypad simply stays open for manual entry */ }
  };

  window.cancelPinScreen = function() {
    try { document.documentElement.classList.remove('sx-auth-pending'); } catch (_e) { /* ignore */ }
    try { var ao = document.getElementById('auth-overlay'); var cu = window.firebase && firebase.auth && firebase.auth().currentUser; if (ao && !cu && pinScreenMode !== 'setup') ao.style.display = 'flex'; } catch (_e) { /* ignore */ }
    document.getElementById('pin-screen-overlay').style.display = 'none';
    pinScreenMode = null;
    pinBuffer = '';
    pinFirstEntry = '';
  };

  window.pinKeyBackspace = function() {
    pinBuffer = pinBuffer.slice(0, -1);
    updatePinDots();
  };

  window.pinKeyPress = function(digit) {
    if (pinBuffer.length >= 4) return;
    pinBuffer += digit;
    updatePinDots();
    if (pinBuffer.length === 4) handlePinComplete();
  };

  function handlePinComplete() {
    const errorEl = document.getElementById('pin-screen-error');
    if (pinScreenMode === 'setup-enter') {
      pinFirstEntry = pinBuffer;
      pinBuffer = '';
      pinScreenMode = 'setup-confirm';
      document.getElementById('pin-screen-title').textContent = 'Confirm Your PIN';
      document.getElementById('pin-screen-subtitle').textContent = 'Enter it once more';
      setTimeout(updatePinDots, 120);
      return;
    }
    if (pinScreenMode === 'setup-confirm') {
      if (pinBuffer !== pinFirstEntry) {
        if (errorEl) errorEl.textContent = "PINs didn't match — try again.";
        shakePinDots();
        pinScreenMode = 'setup-enter';
        pinBuffer = '';
        pinFirstEntry = '';
        document.getElementById('pin-screen-title').textContent = 'Create a PIN';
        document.getElementById('pin-screen-subtitle').textContent = 'Choose a 4-digit PIN for this device';
        setTimeout(updatePinDots, 400);
        return;
      }
      const finalPin = pinBuffer;
      setupPinUnlock(finalPin, window.__lastAuthEmail, window.__lastAuthPassword)
        .then(function() {
          window.cancelPinScreen();
          window.dismissQuickUnlockEnroll();
        })
        .catch(function(err) {
          console.error('Sentra-X PIN setup error:', err && err.message);
          if (errorEl) errorEl.textContent = "Couldn't set up your PIN — please try again.";
          pinBuffer = '';
          updatePinDots();
        });
      return;
    }
    if (pinScreenMode === 'unlock') {
      if (pinFailedAttempts >= 5) {
        if (errorEl) errorEl.textContent = 'Too many attempts — please use email & password.';
        pinBuffer = '';
        updatePinDots();
        return;
      }
      const attemptedPin = pinBuffer;
      if (navigator.onLine === false) {
        if (errorEl) errorEl.textContent = "You're offline. Connect to the internet to log in, or try again when you're back online.";
        pinBuffer = ''; updatePinDots();
        return;
      }
      const unlockTimeout = new Promise(function (_res, rej) { setTimeout(function () { const e = new Error('timeout'); e.code = 'auth/network-request-failed'; rej(e); }, 12000); });
      if (errorEl) { errorEl.style.color = '#93c5fd'; errorEl.textContent = 'Signing in…'; }   // visible feedback the moment the 4th digit is in
      Promise.race([unlockWithPin(attemptedPin), unlockTimeout])
        .then(function() {
          window.cancelPinScreen();
          pinFailedAttempts = 0;
        })
        .catch(function(err) {
          if (errorEl) errorEl.style.color = '';
          console.error('Sentra-X PIN unlock failed:', err && err.message);
          if (err && err.sxStalePin) {
            sxDropStalePin();
            if (errorEl) errorEl.textContent = 'Your password has changed, so this PIN no longer works. Log in with your email and password, then set a new PIN.';
            pinBuffer = '';
            updatePinDots();
            return;
          }
          if (err && (err.code === 'auth/network-request-failed' || err.code === 'auth/too-many-requests')) {
            // Not a wrong PIN: do not count it as a failed try.
            if (errorEl) errorEl.textContent = err.code === 'auth/too-many-requests' ? 'Too many attempts. Please wait a few minutes, or use email & password.' : 'No connection. Check your signal and try again.';
            pinBuffer = '';
            updatePinDots();
            return;
          }
          pinFailedAttempts++;
          if (errorEl) {
            errorEl.textContent = pinFailedAttempts >= 5
              ? 'Too many attempts — please use email & password.'
              : 'Incorrect PIN — try again.';
          }
          shakePinDots();
          pinBuffer = '';
          setTimeout(updatePinDots, 400);
        });
    }
  }

  // Reachable anytime from the More menu — unlike the one-time post-login
  // prompt (which, once dismissed, never offers again), this always works.
  // Biometric setup needs no password (uses the live Firebase session
  // directly); PIN setup does need it, since the PIN encrypts a copy of
  // it — if this isn't right after a fresh login, that plaintext password
  // may no longer be held in memory, so it's re-confirmed here instead.
  window.openQuickUnlockSettings = function() {
    const user = firebase.auth().currentUser;
    if (!user) { alert('Please log in first.'); return; }
    if (document.getElementById('sx-pin-gate')) return;
    const pinEnrolled = localStorage.getItem('pinEnrolledOnThisDevice') === 'true';
    // One full-screen step on the app's own background (no browser pop-ups, no page showing behind it, and the password is hidden as you type).
    const gate = document.createElement('div');
    gate.id = 'sx-pin-gate';
    gate.setAttribute('role', 'dialog'); gate.setAttribute('aria-modal', 'true');
    gate.style.cssText = 'position:fixed;inset:0;z-index:12000;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;background:radial-gradient(120% 80% at 20% 0%,#1e3a8a 0%,#0b1220 60%);overflow:auto;';
    gate.innerHTML =
      '<div style="width:100%;max-width:380px;background:linear-gradient(180deg,#14284a,#0c1728);border:1px solid rgba(148,163,184,.25);border-radius:22px;padding:26px 22px;color:#fff;box-sizing:border-box;">' +
      '<h2 style="margin:0 0 8px;font-size:22px;">' + (pinEnrolled ? 'Change your PIN' : 'Set up a PIN') + '</h2>' +
      '<p style="margin:0 0 16px;color:#93c5fd;font-size:14px;line-height:1.45;">' + (pinEnrolled ? 'Confirm your password first. Then you will choose a new 4-digit PIN.' : 'Confirm your password first. Then you will choose a 4-digit PIN for this phone.') + '</p>' +
      '<input id="sx-pin-gate-pw" type="password" autocomplete="current-password" placeholder="Password" style="width:100%;box-sizing:border-box;padding:14px;border-radius:14px;border:1px solid rgba(148,163,184,.35);background:#1e2d4a;color:#fff;font-size:16px;">' +
      '<div id="sx-pin-gate-err" style="min-height:20px;margin:8px 0 6px;color:#fca5a5;font-size:13px;" role="alert"></div>' +
      '<button id="sx-pin-gate-ok" type="button" style="width:100%;padding:14px;border:0;border-radius:14px;background:linear-gradient(180deg,#4f9bff,#2f6fe4);color:#fff;font-size:16px;font-weight:700;">Continue</button>' +
      '<button id="sx-pin-gate-cancel" type="button" style="width:100%;margin-top:10px;padding:13px;border-radius:14px;border:1px solid rgba(148,163,184,.35);background:transparent;color:#cbd5e1;font-size:15px;font-weight:600;">Cancel</button>' +
      '</div>';
    document.body.appendChild(gate);
    const pwEl = gate.querySelector('#sx-pin-gate-pw'), errEl = gate.querySelector('#sx-pin-gate-err'), okEl = gate.querySelector('#sx-pin-gate-ok');
    function close() { window.__sxPinGateClose = null; if (gate.parentNode) gate.parentNode.removeChild(gate); }
    window.__sxPinGateClose = close;   // the phone's Back button closes it too (back-nav.js)
    gate.querySelector('#sx-pin-gate-cancel').addEventListener('click', close);
    let busy = false;
    function go() {
      if (busy) return;
      const pw = pwEl.value;
      if (!pw) { errEl.textContent = 'Enter your password.'; return; }
      if (navigator.onLine === false) { errEl.textContent = "You're offline. Connect to the internet to continue."; return; }
      busy = true; okEl.disabled = true; okEl.textContent = 'Checking…'; errEl.textContent = '';
      firebase.auth().signInWithEmailAndPassword(user.email, pw)
        .then(function () {
          window.__lastAuthEmail = user.email;
          window.__lastAuthPassword = pw;
          close();
          window.openPinSetup();
        })
        .catch(function (err) {
          busy = false; okEl.disabled = false; okEl.textContent = 'Continue';
          errEl.textContent = (err && err.code === 'auth/network-request-failed') ? 'No connection. Check your signal and try again.' : (err && err.code === 'auth/too-many-requests') ? 'Too many attempts. Please wait a few minutes.' : 'Incorrect password. Please try again.';
          pwEl.value = ''; pwEl.focus();
        });
    }
    okEl.addEventListener('click', go);
    pwEl.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
    setTimeout(function () { try { pwEl.focus(); } catch (_e) { /* ignore */ } }, 50);
  };

  // --- Unified enrollment prompt ------------------------------------------
  function updateHomeQuickUnlockCard() {
    const card = document.getElementById('quickunlock-home-card');
    if (!card) return;
    const alreadyHasOne = localStorage.getItem('pinEnrolledOnThisDevice') === 'true';
    card.style.display = alreadyHasOne ? 'none' : 'block';
  }

  window.dismissQuickUnlockEnroll = function() {
    sessionStorage.setItem('quickUnlockEnrollDismissed', 'true');   // only for this visit: it asks again next time until a PIN is set
    const el = document.getElementById('quick-unlock-enroll-overlay');
    if (el) el.style.display = 'none';
    updateHomeQuickUnlockCard();
    // Credentials only ever needed transiently, to offer/complete PIN
    // setup right after a real login — cleared the moment that's done or
    // declined, regardless of which option (or neither) was chosen.
    window.__lastAuthEmail = null;
    window.__lastAuthPassword = null;
  };

  function maybeOfferQuickUnlockEnroll() {
    const alreadyHasOne = localStorage.getItem('pinEnrolledOnThisDevice') === 'true';
    if (alreadyHasOne || sessionStorage.getItem('quickUnlockEnrollDismissed') === 'true') return;
    const overlay = document.getElementById('quick-unlock-enroll-overlay');
    if (overlay) overlay.style.display = 'flex';
  }

  // Show the PIN button on the login screen when this device has set one up,
  // and open the PIN keypad straight away in that case (password login stays
  // available as the fallback).
  function updateAuthScreenQuickUnlockButtons() {
    const pinBtn = document.getElementById('auth-pin-btn');
    const pinEnrolled = localStorage.getItem('pinEnrolledOnThisDevice') === 'true';
    if (pinBtn) pinBtn.style.display = pinEnrolled ? 'block' : 'none';
    // The PIN keypad is no longer opened here at page load: a saved session may be restored a moment later, and the
    // keypad would then cover an app the person is already signed in to. It is opened from the auth-state callback
    // below, only when Firebase confirms nobody is signed in.
  }
  // document.addEventListener('DOMContentLoaded', ...) alone was the bug —
  // if auth.js finishes loading after that event already fired (common
  // depending on script placement/caching), the listener never runs at all,
  // which is why this appeared to "work once then stop." Checking
  // readyState first makes this run reliably regardless of timing.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', updateAuthScreenQuickUnlockButtons);
  } else {
    updateAuthScreenQuickUnlockButtons();
  }
  // ======================================================================
  // end Quick Unlock
  // ======================================================================

  window.logIn = function() {
    const emailEl = document.getElementById('auth-email');
    const passwordEl = document.getElementById('auth-password');
    const errorEl = document.getElementById('auth-error');
    if (!emailEl || !passwordEl || !errorEl) { console.error('Sentra-X: auth form elements missing from page.'); return; }

    const email = emailEl.value.trim();
    const password = passwordEl.value;
    errorEl.textContent = '';
    if (!requireOnlineOrExplain(errorEl)) return;

    if (!email || !password) { errorEl.textContent = 'Please enter both email and password.'; return; }

    // Captured synchronously, before the async call — see identical note
    // in signUp() above for why this can't wait for the promise to resolve.
    window.__lastAuthEmail = email;
    window.__lastAuthPassword = password;
    authBusy(true);
    firebase.auth().signInWithEmailAndPassword(email, password)
      .then(function() {
        console.log('Sentra-X: log in successful.');
        setTimeout(function () { authBusy(false); }, 1500);
      })
      .catch(function(err) {
        console.error('Sentra-X log in error:', err.code, err.message);
        authBusy(false);
        errorEl.textContent = friendlyAuthError(err);
        window.__lastAuthEmail = null;
        window.__lastAuthPassword = null;
      });
  };

  // Logging out removes this person's health data from the phone, then restarts the page so nothing stays in memory.
  window.logOut = function() {
    // Deliberate Sign Out also erases the PIN on this phone (safer if the phone is handed to someone else).
    // "Use email & password instead" on the lock screen does NOT come through here, so it keeps the PIN.
    const finish = function () { try { window.sxWipeDeviceData(true); } catch (_e) { /* ignore */ } location.reload(); };
    try { firebase.auth().signOut().then(finish, finish); } catch (_e) { finish(); }
  };

  // Sends a password-reset email to the signed-in account rather than
  // handling re-authentication + a new password in-app — simpler and
  // avoids building a custom current-password/new-password flow.
  window.changeAccountPassword = function() {
    const user = firebase.auth().currentUser;
    if (!user || !user.email) { alert('Please log in first.'); return; }
    firebase.auth().sendPasswordResetEmail(user.email)
      .then(function() { alert('A password reset link has been sent to ' + user.email + '.'); })
      .catch(function(err) { alert('Could not send reset email: ' + err.message); });
  };

  window.loadFromFirestore = function(uid) {
    return firebase.firestore().collection('users').doc(uid).get().then(function(doc) {
      if (doc.exists) {
        const data = doc.data();
        if (data.userName) localStorage.setItem('userName', data.userName);
        try { if (typeof sxApplyCloudConsents === 'function') sxApplyCloudConsents(data, firebase.auth().currentUser); } catch (_e) { /* never block login */ }
        if (data.userCondition) localStorage.setItem('userCondition', data.userCondition);
        if (data.meds) localStorage.setItem('meds', JSON.stringify(data.meds));
        if (data.medLogs) localStorage.setItem('medLogs', JSON.stringify(data.medLogs));
        if (data.vitals) localStorage.setItem('vitals', JSON.stringify(data.vitals));
        if (data.waterLogs) localStorage.setItem('waterLogs', JSON.stringify(data.waterLogs));
        if (data.streak) localStorage.setItem('streak', data.streak);
        if (data.lastActive) localStorage.setItem('lastActive', data.lastActive);
        if (Array.isArray(data.caregivers)) localStorage.setItem('caregivers', JSON.stringify(data.caregivers));
        if (data.cgName) localStorage.setItem('cgName', data.cgName);
        if (data.cgPhone) localStorage.setItem('cgPhone', data.cgPhone);
        if (data.cgEmail) localStorage.setItem('cgEmail', data.cgEmail);
        if (data.medHistory) localStorage.setItem('medHistory', JSON.stringify(data.medHistory));
        if (data.passport) localStorage.setItem('passport', JSON.stringify(data.passport));
        if (data.passportPhoto) localStorage.setItem('passportPhoto', data.passportPhoto);
        if (data.maternalData) localStorage.setItem('maternalData', JSON.stringify(data.maternalData));
        if (data.maternalLog) localStorage.setItem('maternalLog', JSON.stringify(data.maternalLog));
        if (data.quickSleep) localStorage.setItem('quick_sleep', JSON.stringify(data.quickSleep));
        if (data.quickActivity) localStorage.setItem('quick_activity', JSON.stringify(data.quickActivity));
        if (data.quickMood) localStorage.setItem('quick_mood', JSON.stringify(data.quickMood));
        // Caregiver-set toggle: whether this patient must attach a photo to
        // mark a dose taken, or it's optional (the default). Written by the
        // caregiver dashboard (caregiver.html), read here on every login.
        localStorage.setItem('photoProofRequired', data.photoProofRequired ? '1' : '0');
        console.log('Sentra-X: account data loaded.');
        window.__sxOwnDataPending = false;
        return 'loaded';
      }
      console.log('Sentra-X: no saved data yet (normal for a brand new account).');
      window.__sxOwnDataPending = false;
      return 'new';
    }).catch(function(err) {
      // The account could NOT be read (weak signal, timeout). That is not the same as "new account": nothing is shown as new,
      // and saving stays blocked until a retry succeeds, so nothing on the phone can overwrite the real account data.
      console.error('Sentra-X Firestore load failed:', err && err.message);
      return 'failed';
    });
  };

  // ---- Whose data is on this phone? ---------------------------------------
  // The app keeps a copy of the signed-in person's health data on the phone (medicines, readings, caregivers,
  // passport and so on). Signing out leaves that copy in place, so a different account signing in afterwards
  // used to inherit it: the first person's caregivers, medicines and readings showed up, and could even be saved
  // into the new account. We now remember which account the copy belongs to and clear it the moment a
  // different account signs in. The same person signing back in keeps everything, as before.
  const SX_OWNER_KEY = 'sentrax-data-owner';
  const SX_PERSONAL_KEYS = [
    'userName', 'userCondition', 'userState', 'meds', 'medLogs', 'medHistory', 'medPhotoLog', 'vitals', 'waterLogs',
    'streak', 'lastActive', 'cgName', 'cgPhone', 'cgEmail', 'caregivers', 'passport', 'passportPhoto', 'passportRecords',
    'passportRecordPhotos', 'maternalData', 'maternalLog', 'quick_sleep', 'quick_mood', 'quick_activity',
    'photoProofRequired', 'ai-chat-threads', 'ai-chat-history',
    'aiShareHealth', 'aiConsentV1', 'aiConsentDeclined', 'aiNoticePending', 'mkt-orders', 'mkt-cart', 'rwd-data',
    'hrRecent', 'notified-set', 'final-warned-v1', 'sxcare_draft', 'sxcare_claim', 'sxcare_consent_v1',
    'sxcare_ent_cache', 'sxcare_use_v1', 'sx_pay_pending', 'sx_pay_email', 'sx_refill_name', 'sx_drop_addr',
    'sx_care_name', 'sx_vr_log', 'sentra_vr_last', 'lastKnownLat', 'lastKnownLng', 'lastKnownAt', 'lastKnownLocationAt',
    'lastKnownAccuracy'
  ];
  const SX_PERSONAL_PREFIXES = ['sx_bank_', 'sxcare_bp_'];
  function sxWipePersonalData() {
    try {
      SX_PERSONAL_KEYS.forEach(function (k) { localStorage.removeItem(k); });
      const doomed = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && SX_PERSONAL_PREFIXES.some(function (p) { return k.indexOf(p) === 0; })) doomed.push(k);
      }
      doomed.forEach(function (k) { localStorage.removeItem(k); });
    } catch (_e) { /* storage blocked: nothing to clear */ }
  }
  window.sxWipePersonalData = sxWipePersonalData;
  // Signing out removes the person's health data from this phone.
  // The PIN is the person's own quick-unlock choice for this phone, so signing out and logging back in with email must NOT
  // reset it (that used to force "set a PIN or skip" every time). The data-owner marker is kept with it, so a DIFFERENT account
  // signing in later still clears the PIN (see sxClaimLocalData). Pass true to erase the PIN too.
  window.sxWipeDeviceData = function (alsoErasePin) {
    sxWipePersonalData();
    let keepPin = false;
    try { keepPin = !alsoErasePin && localStorage.getItem('pinEnrolledOnThisDevice') === 'true' && !!localStorage.getItem('pinVaultV1'); } catch (_e) { keepPin = false; }
    try {
      const doomed = ['sentrax-view-mode', 'sentrax-caregiver-patient'];
      if (!keepPin) doomed.push('pinVaultV1', 'pinEnrolledOnThisDevice', 'pinOwnerUid', SX_OWNER_KEY);
      if (!keepPin) doomed.forEach(function (k) { localStorage.removeItem(k); });
    } catch (_e) { /* ignore */ }
    try { sessionStorage.clear(); } catch (_e) { /* ignore */ }
    // They chose to sign out, so the next screen is the email sign-in page (the PIN button is still there), not a PIN keypad.
    if (keepPin) { try { sessionStorage.setItem('sx_skip_pin_prompt', '1'); } catch (_e) { /* ignore */ } }
    try { localStorage.setItem('sx_auth_hint', 'out'); } catch (_e) { /* ignore */ }   // remembered so the next open goes straight to the sign-in page (see index.html)
    window.__lastAuthEmail = null; window.__lastAuthPassword = null; window.__sentraxCaregiverLinks = null;
  };
  // Called once per sign-in, before any of the person's data is loaded or saved.
  function sxClaimLocalData(user) {
    let owner = null;
    try { owner = localStorage.getItem(SX_OWNER_KEY); } catch (_e) { owner = null; }
    if (owner && owner !== user.uid) {
      sxWipePersonalData();
      // The PIN on this phone unlocks the PREVIOUS account, so it must not carry over to the new one.
      try { ['pinVaultV1', 'pinEnrolledOnThisDevice', 'pinOwnerUid', 'sentrax-view-mode', 'sentrax-caregiver-patient'].forEach(function (k) { localStorage.removeItem(k); }); } catch (_e) { /* ignore */ }
      try { sessionStorage.removeItem('quickUnlockEnrollDismissed'); } catch (_e) { /* ignore */ }
      window.__sentraxCaregiverLinks = null;
    } else {
      // Older installs may not have an owner marker, but a PIN that records its own account is still checked.
      try {
        const pinOwner = localStorage.getItem('pinOwnerUid');
        if (pinOwner && pinOwner !== user.uid) { ['pinVaultV1', 'pinEnrolledOnThisDevice', 'pinOwnerUid'].forEach(function (k) { localStorage.removeItem(k); }); }
      } catch (_e) { /* ignore */ }
    }
    if (owner !== user.uid) { try { localStorage.setItem(SX_OWNER_KEY, user.uid); } catch (_e) { /* ignore */ } }
  }

  let firstAuthEvent = true;
  firebase.auth().onAuthStateChanged(function(user) {
    const wasFirstEvent = firstAuthEvent; firstAuthEvent = false;
    // "Use email & password instead" was just tapped and the sign-out is still finishing: the account is still signed in for a moment,
    // but the sign-in page must stay up (no flash of the home page). The signed-out event that follows continues as normal.
    if (user && window.__sxLeavingToLogin) return;
    if (!user) window.__sxLeavingToLogin = false;
    // Until a PIN is set on this phone, every fresh open or reload of the app starts at the email sign-in page.
    // Moving around inside the app, the phone's Back button and the app's own refresh button do not count.
    // Once a PIN exists, the PIN lock (app-lock.js) takes over and email sign-in stays as the second choice.
    if (user && wasFirstEvent && localStorage.getItem('pinEnrolledOnThisDevice') !== 'true') {
      let ask = false;
      try {
        const nav = (performance.getEntriesByType && performance.getEntriesByType('navigation')[0]) || {};
        const inApp = !!document.referrer && new URL(document.referrer).origin === location.origin;
        const force = sessionStorage.getItem('sx_force_login') === '1'; sessionStorage.removeItem('sx_force_login');   // set when another page was reloaded
        ask = force || nav.type === 'reload' || (nav.type === 'navigate' && !inApp);
      } catch (_e) { ask = false; }
      if (ask) {
        try { localStorage.setItem('sx_auth_hint', 'out'); } catch (_e) { /* ignore */ }
        try { sxWipePersonalData(); } catch (_e) { /* ignore */ }
        firebase.auth().signOut().catch(function () { /* ignore */ });
        // Make sure the sign-in page is what the person sees (and stays), not the last screen they were on.
        const guard = setInterval(function () { if (firebase.auth().currentUser) { clearInterval(guard); return; } window.showAuthScreen(); }, 300);
        setTimeout(function () { clearInterval(guard); }, 4000);
        return;
      }
    }
    if (user) {
      console.log('Sentra-X: auth state -> logged in.');
      try { sessionStorage.removeItem('sx_skip_pin_prompt'); } catch (_e) { /* ignore */ }
      try { localStorage.setItem('sx_auth_hint', 'in'); } catch (_e) { /* ignore */ }
      try { sxClaimLocalData(user); } catch (_e) { /* never block login */ }
      try { if (!localStorage.getItem('userName')) sxSettleOn(); } catch (_e) { /* cosmetic */ }   // fresh sign-in: hold the logo until the data is in
      window.hideAuthScreen();
      try { const po = document.getElementById('pin-screen-overlay'); if (po && po.style.display === 'flex' && (pinScreenMode === 'unlock' || pinScreenMode === null)) window.cancelPinScreen(); } catch (_e) { /* cosmetic */ }

      // Check whether this account is a linked caregiver before loading the
      // normal patient flow. Existing patients simply won't have any of
      // these docs, so this adds a couple of reads and falls through
      // unchanged for them.
      //
      // Two lookups run here for one reason: the ORIGINAL design keyed a
      // caregiver's link doc by their own uid — one doc ID per caregiver,
      // which meant a caregiver could only ever be linked to a single
      // patient, ever, for their whole account. New links are now created
      // with an auto-generated ID plus an explicit caregiverUid field
      // instead, so one caregiver can hold multiple links (one per
      // patient). The old doc.id-keyed lookup stays here purely so anyone
      // already linked before this change keeps working exactly as before.
      // Each lookup survives on its own, so if one is denied (say the new
      // security rules aren't published yet) links found by the other still
      // work instead of the whole check failing.
      const legacyLinkLookup = firebase.firestore().collection('caregiverLinks').doc(user.uid).get()
        .catch(function (e) { console.warn('Sentra-X: legacy link lookup failed:', e.message); return { exists: false, failed: e }; });
      const multiLinkLookup = firebase.firestore().collection('caregiverLinks').where('caregiverUid', '==', user.uid).get()
        .catch(function (e) { console.warn('Sentra-X: link query failed:', e.message); return { failed: e, forEach: function () {} }; });
      Promise.all([legacyLinkLookup, multiLinkLookup]).then(function (results) {
        const legacyDoc = results[0];
        const queried = results[1];
        if (legacyDoc.failed && queried.failed) throw legacyDoc.failed;
        const links = [];
        queried.forEach(function (d) { links.push({ id: d.id, patientUid: d.data().patientUid }); });
        if (legacyDoc.exists && !links.some(function (l) { return l.patientUid === legacyDoc.data().patientUid; })) {
          links.push({ id: user.uid, patientUid: legacyDoc.data().patientUid });
        }

        if (links.length === 0) {
          window.__sentraxCaregiverLinks = null;
          const sw0 = document.getElementById('nav-caregiver-switch');
          if (sw0) sw0.style.display = 'none';
        }
        if (links.length > 0) {
          // Remembered so a dual-role account can switch back into caregiver
          // view on demand later, without a fresh Firestore read each time.
          window.__sentraxCaregiverLinks = links;
          const navSwitch = document.getElementById('nav-caregiver-switch');
          if (navSwitch) navSwitch.style.display = '';
          // The switch now lives in the More menu only (nav-caregiver-switch above), so the top of Home
          // stays free for the admin tools. Clear any older top button left from a previous version.
          const oldCgCard = document.getElementById('sx-cg-card');
          if (oldCgCard) oldCgCard.remove();

          // First time ever seeing this account, there's no saved preference
          // yet — default to caregiver mode (unchanged behavior for anyone
          // who's purely a caregiver with no patient data of their own).
          // Once they've explicitly chosen a side even once, respect that
          // choice on every future sign-in instead of forcing caregiver mode
          // every single time.
          const preferredMode = localStorage.getItem('sentrax-view-mode');
          if (preferredMode !== 'patient') {
            const preferredPatient = localStorage.getItem('sentrax-caregiver-patient');
            const startLink = links.find(function (l) { return l.patientUid === preferredPatient; }) || links[0];
            // This person's OWN data is not loaded on this phone yet. Until it is, nothing may be saved to their own account
            // (see syncToFirestore), so opening caregiver view first can never overwrite their own readings or medicines.
            window.__sxOwnDataPending = true;
            if (typeof window.showCaregiverMode === 'function') window.showCaregiverMode(startLink.patientUid, startLink.id);
            // A caregiver who is not using a PIN yet should still be offered one.
            try { maybeOfferQuickUnlockEnroll(); updateHomeQuickUnlockCard(); } catch (_e) { /* optional */ }
            sxSettleOff();
            return;
          }
        }
        loadPatientFlow();
      }).catch(function(err) {
        console.error('Sentra-X: caregiver link check failed:', err.message);
        // Fail safe: a Firestore hiccup here should never lock a real
        // patient out of their own app — fall through to normal flow.
        loadPatientFlow();
      });

      function loadPatientFlow(attempt) {
        attempt = (typeof attempt === 'number') ? attempt : 0;
        window.__sxOwnDataPending = true;   // nothing is saved to the account until it has been read successfully
        window.loadFromFirestore(user.uid).then(function(status) {
          if (status === 'failed') {
            // Could not reach the account. Show what is on the phone, never the "Welcome / set up" questions, and keep trying quietly.
            const ob0 = document.getElementById('onboarding-overlay'); if (ob0) ob0.style.display = 'none';
            try { if (typeof window.refreshAllUI === 'function') window.refreshAllUI(); } catch (_e) { /* ignore */ }
            sxSettleOff();
            // Say something only when it is really needed: still failing after a few tries, never on the sign-in page, and it goes away by itself.
            try {
              if (attempt >= 2 && document.visibilityState === 'visible' && firebase.auth().currentUser) {
                let t = document.getElementById('sx-sync-note');
                if (!t) { t = document.createElement('div'); t.id = 'sx-sync-note'; t.setAttribute('role', 'status'); t.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(90px + env(safe-area-inset-bottom,0px));z-index:9000;background:#0b1220;color:#e2e8f0;border:1px solid rgba(148,163,184,.35);padding:10px 16px;border-radius:14px;font-size:13px;max-width:86%;text-align:center;'; document.body.appendChild(t); }
                t.textContent = 'Your account is slow to respond. Still trying…';
                clearTimeout(window.__sxSyncNoteT); window.__sxSyncNoteT = setTimeout(function () { try { t.remove(); } catch (_e) { /* ignore */ } }, 5000);
              }
            } catch (_e) { /* ignore */ }
            if (attempt < 6) {
              setTimeout(function () { const cu = firebase.auth().currentUser; if (cu && cu.uid === user.uid) loadPatientFlow(attempt + 1); }, [3000, 6000, 12000, 20000, 30000, 45000][attempt]);
            }
            return;
          }
          try { const t2 = document.getElementById('sx-sync-note'); if (t2) t2.remove(); } catch (_e) { /* ignore */ }
          const onboarding = document.getElementById('onboarding-overlay');
          if (onboarding) {
            onboarding.style.display = localStorage.getItem('userName') ? 'none' : 'flex';
          }
          if (typeof window.refreshAllUI === 'function') {
            window.refreshAllUI();
          } else {
            console.warn('Sentra-X: refreshAllUI() not found — check that script.js loaded before auth.js.');
          }
          sxSettleOff();
          // Re-sync the push subscription now that auth is actually
          // confirmed. The old call for this lived at the top level of
          // script.js, which runs the instant that file is parsed —
          // before auth.js has even attached this listener, let alone
          // before Firebase has restored the session. That meant
          // firebase.auth().currentUser was guaranteed null every time,
          // so syncToFirestore() inside ensurePushSubscription() silently
          // no-opped on every single run — pushSubscription never once
          // reached Firestore. Calling it here, after auth is confirmed,
          // is what actually lets it save.
          if (typeof window.ensurePushSubscription === 'function') {
            window.ensurePushSubscription();
          }
          maybeOfferQuickUnlockEnroll();
          updateHomeQuickUnlockCard();
        });
      }
      window.loadPatientFlow = loadPatientFlow;
    } else {
      console.log('Sentra-X: auth state -> logged out');
      try { const sn = document.getElementById('sx-sync-note'); if (sn) sn.remove(); } catch (_e) { /* ignore */ }
      sxSettleOff();
      try { Object.keys(sessionStorage).filter(function (k) { return k.indexOf('sxc:') === 0; }).forEach(function (k) { sessionStorage.removeItem(k); }); } catch (_e) { /* ignore */ }
      try { localStorage.setItem('sx_auth_hint', 'out'); } catch (_e) { /* ignore */ }
      window.__sentraxCaregiverLinks = null;
      const sw1 = document.getElementById('nav-caregiver-switch');
      if (sw1) sw1.style.display = 'none';
      if (typeof window.hideCaregiverMode === 'function') window.hideCaregiverMode();
      window.showAuthScreen();
      const onboarding = document.getElementById('onboarding-overlay');
      if (onboarding) onboarding.style.display = 'none';
      // First check after opening the app and nobody is signed in: offer the PIN keypad if this device has one.
      let skipPinKeypad = false;
      try { skipPinKeypad = sessionStorage.getItem('sx_skip_pin_prompt') === '1'; } catch (_e) { /* ignore */ }
      if (wasFirstEvent && !skipPinKeypad && localStorage.getItem('pinEnrolledOnThisDevice') === 'true') { try { window.openPinUnlock(true); } catch (_e) { /* ignore */ } }
      // index.html may already be showing the PIN keypad before this point (to avoid a flash). If it could not be opened
      // (for example offline), take it down again so the sign-in page is usable.
      if (wasFirstEvent) { try { const po2 = document.getElementById('pin-screen-overlay'); if (po2 && po2.style.display === 'flex' && pinScreenMode !== 'unlock') window.cancelPinScreen(); } catch (_e) { /* cosmetic */ } }
    }
  });
})();
