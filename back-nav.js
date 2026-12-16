/*
 * back-nav.js: makes the phone's Back button and Back gesture behave like a normal app.
 *
 * Before: opening a screen from the More menu added nothing to the browser history, so Back left the app and landed on whatever page
 * came before it (sometimes a page that was not available). Now:
 *   - Opening a screen adds one history entry, so Back returns to the screen you came from.
 *   - Popups (help, messages, scanner, upgrade sheet and so on) close first, then Back moves on to the screen.
 *   - Tapping the Vitals tab goes home and clears the extra entries, so Back never replays a long trail.
 *   - At the Vitals home screen nothing is added, so Back leaves the app exactly as before.
 * Popups that already manage their own history entry (More menu, rating, passport card, marketplace, articles) are left alone.
 *
 * Safety: everything is wrapped so that if anything here fails, the app carries on as it did before.
 */
(function () {
  'use strict';
  try {
    if (typeof window.showScreen !== 'function' || !window.history || !history.pushState || window.__sxBackNav) return;
    window.__sxBackNav = true;

    var MAX_STACK = 25;
    var stack = [];                      // screens we came from; one history entry for each
    var openOverlays = [];               // popups we gave an entry to, in the order they opened
    var lastState = history.state, restoring = false, unwinding = false, ignorePops = 0;
    var OWN = /^(moreSheet|ratingOverlay|sxPassportOverlay|sxMktOverlay|sxArticleOverlay)$/;   // these manage their own entry

    var nativePush = history.pushState.bind(history), nativeReplace = history.replaceState.bind(history);
    history.pushState = function (s, t, u) { lastState = s; return nativePush(s, t, u); };
    history.replaceState = function (s, t, u) { lastState = s; return nativeReplace(s, t, u); };

    function activeScreen() {
      var el = document.querySelector('.screen.active');
      return el && el.id ? el.id.replace(/-screen$/, '') : 'vitals';
    }
    function ownsEntry(state) { return !!state && Object.keys(state).some(function (k) { return OWN.test(k); }); }

    /* ---------- a visible Back button on every screen opened from the More menu ----------
       It does exactly what the phone's Back button does (see __sxHandleBack below), so the two can never disagree:
       it returns to the screen you came from, and falls back to Home if there is nothing to return to. */
    var MORE_SCREENS = /^(care|ai|firstaid|maternal|tips|passport|articles|marketplace|rewards)$/;
    function goBack() {
      var handled = false;
      try { handled = !!(window.__sxHandleBack && window.__sxHandleBack()); } catch (_e) { handled = false; }
      if (!handled) { try { window.showScreen('vitals'); } catch (_e) { /* ignore */ } }
    }
    function ensureBackBar(name) {
      var scr = document.getElementById(name + '-screen');
      if (!scr) return;
      var head = document.querySelector('header');
      if (head && head.offsetHeight) document.documentElement.style.setProperty('--sx-head-h', head.offsetHeight + 'px');   // keeps the bar just under the top bar
      for (var i = 0; i < scr.children.length; i++) if (scr.children[i].classList && scr.children[i].classList.contains('sx-back-bar')) return;
      var bar = document.createElement('div'), b = document.createElement('button');
      bar.className = 'sx-back-bar';
      b.type = 'button'; b.className = 'sx-back-btn'; b.setAttribute('aria-label', 'Back');
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg><span>Back</span>';
      b.addEventListener('click', goBack);
      bar.appendChild(b);
      scr.insertBefore(bar, scr.firstChild);
    }

    /* ---------- the same quick blink as coming back from My care team, Lab tests and Pharmacy ----------
       Those pages are separate pages, so Back reloads Home: a very short dark blink, then Vitals fades in.
       Every other screen used to swap to Vitals with no blink at all. Now returning to Vitals from any screen shows the
       same kind of subtle blink (a light dip that fades away quickly). Nothing is reloaded and no data or login is touched. */
    var blinkEl = null, blinkTimer = 0;
    function startBlink(name, from) {
      return false;   // the dark dip on returning to Vitals is switched off: screens just show
      if (name !== 'vitals' || from === 'vitals') return false;
      try { if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return false; } catch (_e) { /* ignore */ }
      if (!blinkEl) {
        blinkEl = document.createElement('div');
        blinkEl.id = 'sx-blink';
        blinkEl.setAttribute('aria-hidden', 'true');
        blinkEl.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;background:#0b1220;z-index:900;pointer-events:none;opacity:.45;transition:none;';
      }
      clearTimeout(blinkTimer);
      blinkEl.style.transition = 'none'; blinkEl.style.opacity = '.45';
      if (!blinkEl.parentNode) document.body.appendChild(blinkEl);
      return true;
    }
    function endBlink() {
      var el = blinkEl; if (!el) return;
      clearTimeout(blinkTimer);
      blinkTimer = setTimeout(function () {            // a light dip (not a dark cover) that fades away quickly
        try { el.style.transition = 'opacity .16s ease-out'; el.style.opacity = '0'; } catch (_e) { /* ignore */ }
        blinkTimer = setTimeout(function () { try { if (el.parentNode) el.parentNode.removeChild(el); } catch (_e) { /* ignore */ } }, 220);
      }, 30);
    }

    /* ---------- screens ---------- */
    var original = window.showScreen;
    window.showScreen = function (name) {
      var from = activeScreen(), tracked = false;
      try {
        if (!restoring && name && name !== from && name !== 'vitals') {
          if (stack.length >= MAX_STACK) { stack.shift(); nativeReplace({ sxScreen: name }, ''); lastState = { sxScreen: name }; }
          else if (history.state && history.state.moreSheet) history.replaceState({ sxScreen: name }, '');   // the open More menu's entry becomes this screen's entry
          else history.pushState({ sxScreen: name }, '');
          stack.push(from); tracked = true;
        }
      } catch (_e) { /* never block navigation */ }
      var blink = false;
      try { blink = startBlink(name, from); } catch (_e) { blink = false; }
      var result;
      try { result = original.apply(this, arguments); } finally { if (blink) { try { endBlink(); } catch (_e) { /* ignore */ } } }
      try { if (MORE_SCREENS.test(name)) ensureBackBar(name); } catch (_e) { /* the screen works without the button */ }
      try {
        if (!restoring && !tracked && name === 'vitals' && stack.length) {   // going home: drop the trail
          var n = stack.length; stack = []; unwinding = true; history.go(-n);
        }
      } catch (_e) { unwinding = false; }
      return result;
    };

    /* ---------- popups that have no history entry of their own ---------- */
    function esc() { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); }
    function hide(el) { el.style.display = 'none'; }
    var POPUPS = [
      { id: 'sx-module-overlay', close: function (el) { if (window.sxCloseModule) window.sxCloseModule(); else hide(el); } },   // Pharmacy / Labs / My care team opened over Home
      { id: 'sx-public-overlay', close: function (el) { if (window.sxClosePublicArticles) window.sxClosePublicArticles(); else el.remove(); } },   // free articles opened over the sign-in page
      { id: 'sx-modal', close: esc },
      { id: 'sx-help', close: esc },
      { id: 'sos-wa-overlay', close: function (el) { el.remove(); } },
      { id: 'pp-scan-overlay', close: function (el) { if (window.SentraXPassportScan && window.SentraXPassportScan.close) window.SentraXPassportScan.close(); else hide(el); } },
      { id: 'ai-history-overlay', close: hide },
      { id: 'care-sheet', close: hide },
      { id: 'quest-overlay', close: function (el) { var b = el.querySelector('#quest-close'); if (b) b.click(); else el.remove(); } },   // Move & Play games
      { id: 'caregiver-patient-picker', close: hide },
      { id: 'quick-unlock-enroll-overlay', close: function (el) { if (typeof window.dismissQuickUnlockEnroll === 'function') window.dismissQuickUnlockEnroll(); else hide(el); } }
    ];
    function popup(id) { for (var i = 0; i < POPUPS.length; i++) if (POPUPS[i].id === id) return POPUPS[i]; return null; }
    function shown(el) { return !!el && el.isConnected && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'; }

    function scan() {
      var nowOpen = POPUPS.filter(function (p) { return shown(document.getElementById(p.id)); }).map(function (p) { return p.id; });
      nowOpen.forEach(function (id) {
        if (openOverlays.indexOf(id) === -1) { openOverlays.push(id); try { history.pushState({ sxOverlay: id }, ''); } catch (_e) { /* ignore */ } }
      });
      openOverlays = openOverlays.filter(function (id) {
        if (nowOpen.indexOf(id) !== -1) return true;
        // Closed by its own button: take its history entry away, but only if it is the newest one.
        if (history.state && history.state.sxOverlay === id) { ignorePops++; try { history.back(); } catch (_e) { ignorePops--; } }
        return false;
      });
    }
    var queued = false;
    function queueScan() { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; try { scan(); } catch (_e) { /* ignore */ } }); }
    new MutationObserver(queueScan).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });

    /* ---------- More-menu tiles that open popups (Move & Play, PIN, App lock, Caregiver view...) ----------
       These tiles used to close the menu (an asynchronous history step back) and open their popup in the same tap.
       The two collided, so the popup could vanish at once or the app landed on whatever screen was behind it
       (for example Family). Now the menu closes first and the tile's action runs only once history has settled. */
    var moreEl = document.getElementById('more-sheet');
    if (moreEl) moreEl.addEventListener('click', function (e) {
      try {
        var b = e.target && e.target.closest ? e.target.closest('button') : null;
        if (!b || b.__sxRun || !moreEl.contains(b)) return;
        var code = b.getAttribute('onclick') || '';
        if (!code || /showScreen\(/.test(code) || !(history.state && history.state.moreSheet)) return;   // screens are handled by showScreen above
        e.stopImmediatePropagation(); e.preventDefault();
        var bd = document.getElementById('more-sheet-backdrop'), done = false;
        moreEl.style.display = 'none'; if (bd) bd.style.display = 'none';
        var fin = function () {
          if (done) return; done = true; window.removeEventListener('popstate', onPop);
          b.__sxRun = true;
          try { if (typeof b.onclick === 'function') b.onclick.call(b, e); } catch (_e) { /* ignore */ } finally { b.__sxRun = false; }
        };
        var onPop = function () { setTimeout(fin, 0); };
        window.addEventListener('popstate', onPop);
        setTimeout(fin, 500);                                   // safety net if the step back never reports
        history.back();
      } catch (_e) { /* fall through: the tile runs as it did before */ }
    }, true);

    /* ---------- the Back button itself ---------- */
    window.addEventListener('popstate', function (e) {
      var popped = lastState; lastState = e.state;
      try {
        if (unwinding) { unwinding = false; return; }
        if (ignorePops > 0) { ignorePops--; return; }
        if (popped && popped.sxOverlay) {                       // Back closes the popup first
          var id = popped.sxOverlay; openOverlays = openOverlays.filter(function (x) { return x !== id; });
          var p = popup(id), el = document.getElementById(id); if (p && el) p.close(el);
          return;
        }
        if (ownsEntry(popped)) return;                           // the More menu, rating, passport card, marketplace or articles close themselves
        if (popped && popped.sxScreen && stack.length) {         // Back returns to the previous screen
          var back = stack.pop(); restoring = true;
          try { window.showScreen(back); } finally { restoring = false; }
        }
      } catch (_e) { restoring = false; }
    });

    /* ---------- safety net: Back never drops you out of the app from inside a screen ----------
       The app keeps a "home" entry under the current page. If Back ever lands on the very bottom (for example after
       the page reloaded on a screen), a screen is taken back to Home instead of leaving the app, and on Home the
       first Back shows a hint so the app is not closed by accident; pressing Back again inside 3 seconds leaves. */
    var guardTimer = 0;
    function pushGuard() { try { nativePush({ sxGuard: true }, ''); lastState = { sxGuard: true }; } catch (_e) { /* ignore */ } }
    function hint(msg) {
      var t = document.getElementById('sx-back-hint');
      if (!t) {
        t = document.createElement('div'); t.id = 'sx-back-hint'; t.setAttribute('role', 'status');
        t.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(96px + env(safe-area-inset-bottom,0px));background:#0f2238;color:#fff;border:1px solid rgba(255,255,255,.25);padding:11px 18px;border-radius:999px;font:600 14px system-ui,sans-serif;z-index:2147483000;box-shadow:0 6px 20px rgba(0,0,0,.4);transition:opacity .25s;pointer-events:none';
        document.body.appendChild(t);
      }
      t.textContent = msg; t.style.opacity = '1';
      setTimeout(function () { t.style.opacity = '0'; }, 2600);
    }
    if (!history.state) { try { nativeReplace({ sxBase: true }, ''); lastState = { sxBase: true }; pushGuard(); } catch (_e) { /* ignore */ } }
    window.addEventListener('popstate', function (e) {
      try {
        if (!(e.state && e.state.sxBase)) return;
        clearTimeout(guardTimer);
        var sheet = document.getElementById('more-sheet');
        if (activeScreen() !== 'vitals') {                      // inside a screen: go Home, stay in the app
          stack = []; restoring = true;
          try { window.showScreen('vitals'); } finally { restoring = false; }
          pushGuard(); return;
        }
        if (openOverlays.length || (sheet && sheet.style.display === 'block')) { pushGuard(); return; }   // a popup is still open: keep the app
        hint('Press Back again to exit');                       // idle on Home: the next Back press leaves the app
        guardTimer = setTimeout(function () { if (history.state && history.state.sxBase) pushGuard(); }, 3000);
      } catch (_e) { /* ignore */ }
    });

    /* ---------- used by the Android app's Back button (native-shim.js) ----------
       Returns true when Back was used inside the app (popup closed, screen left); false means "already on Home". */
    window.__sxBackHint = hint;
    window.__sxHandleBack = function () {
      try {
        if (typeof window.__sxPinGateClose === 'function') { window.__sxPinGateClose(); return true; }   // the password step before changing the PIN
        var st = history.state, sheet = document.getElementById('more-sheet');
        if (st && (st.sxOverlay || st.sxScreen || ownsEntry(st))) { history.back(); return true; }
        if (openOverlays.length) {
          var id = openOverlays[openOverlays.length - 1], pp = popup(id), el = document.getElementById(id);
          openOverlays = openOverlays.filter(function (x) { return x !== id; });
          if (pp && el) { pp.close(el); return true; }
        }
        if (sheet && sheet.style.display === 'block') { sheet.style.display = 'none'; var bd = document.getElementById('more-sheet-backdrop'); if (bd) bd.style.display = 'none'; return true; }
        if (activeScreen() !== 'vitals') { stack = []; restoring = true; try { window.showScreen('vitals'); } finally { restoring = false; } return true; }
      } catch (_e) { /* ignore */ }
      return false;
    };
  } catch (_e) { /* if anything fails the app simply keeps its old behaviour */ }
})();
