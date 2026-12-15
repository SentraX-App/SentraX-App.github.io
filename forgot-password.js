/* forgot-password.js: adds "Forgot password?" to the login screen (web + Android app). */
(function () {
  'use strict';
  try {
    function ready(fn) { if (document.readyState !== 'loading') fn(); else document.addEventListener('DOMContentLoaded', fn); }
    ready(function () {
      var btn = document.getElementById('auth-submit-btn');
      if (!btn) return;
      var box = btn.parentNode;
      /* The button now lives in index.html so the sign-in card is full size from the first paint; it is only created here on pages that lack it. */
      var link = document.getElementById('auth-forgot-btn');
      if (link && link.getAttribute('data-sx-wired')) return;
      if (!link) {
        var sw = box.querySelector('button.switch'); /* the real Sign Up / Log In toggle: never reuse its class */
        link = document.createElement('button');
        link.id = 'auth-forgot-btn';
        link.type = 'button';
        link.className = 'auth-forgot';
        link.textContent = 'Forgot password?';
        box.insertBefore(link, sw || null);
      }
      link.setAttribute('data-sx-wired', '1');

      var heading = document.getElementById('auth-heading');
      function syncVisible() {
        var t = heading ? heading.textContent : '';
        link.style.display = /create|sign\s?up|join/i.test(t) ? 'none' : '';
      }
      syncVisible();
      if (heading && window.MutationObserver) new MutationObserver(syncVisible).observe(heading, { childList: true, characterData: true, subtree: true });

      var errEl = document.getElementById('auth-error');
      function msg(text, ok) {
        if (!errEl) { alert(text); return; }
        errEl.textContent = text;
        errEl.style.color = ok ? '#34d399' : '';
      }
      var SENT = function (email) { return 'If an account exists for ' + email + ', a reset link is on its way. Check your inbox and spam folder.'; };

      link.addEventListener('click', function () {
        var emailEl = document.getElementById('auth-email');
        var email = ((emailEl && emailEl.value) || '').trim();
        if (!email) { msg('Type your email address above, then tap Forgot password? again.', false); if (emailEl) emailEl.focus(); return; }
        if (!window.firebase || !firebase.auth) { msg('Please try again in a moment.', false); return; }
        link.disabled = true;
        msg('Sending…', true);
        firebase.auth().sendPasswordResetEmail(email).then(function () {
          msg(SENT(email), true);
        }).catch(function (e) {
          var c = e && e.code;
          if (c === 'auth/invalid-email') msg('That email address does not look right.', false);
          else if (c === 'auth/network-request-failed') msg('No connection. Check your signal and try again.', false);
          else if (c === 'auth/too-many-requests') msg('Too many attempts. Please wait a few minutes and try again.', false);
          else msg(SENT(email), true);
        }).then(function () { link.disabled = false; });
      });

      /* Android app only: a PIN made in the web app does not exist here */
      if (window.__sxNative && !localStorage.getItem('pinEnrolledOnThisDevice') && !document.getElementById('auth-native-pin-hint')) {
        var sub = document.getElementById('auth-subheading');
        if (sub) {
          var hint = document.createElement('p');
          hint.style.cssText = 'font-size:12.5px;color:#94a3b8;margin:0 0 10px;';
          hint.textContent = 'A PIN from the web app is not shared with this app. Log in with your email and password, then set a new PIN.';
          sub.parentNode.insertBefore(hint, sub.nextSibling);
        }
      }
    });
  } catch (e) { /* never break the app */ }
})();
