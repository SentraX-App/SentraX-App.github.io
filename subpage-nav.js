/* subpage-nav.js: a proper Back button for the pages that open outside the main app screen
 * (Pharmacy, Lab tests, My care team).
 *
 * Before: the only way out was the "Sentra-X" link, and the phone's Back button reloaded the app, which
 * asked for the PIN or login again. Now:
 *   - The header link says "Back" and goes to the page you came from (or the app home if there is none).
 *   - Leaving one of these pages leaves a short note on the phone so the app does NOT ask for the PIN again
 *     when you come straight back (see app-lock.js). It only lasts a few minutes.
 * Everything is wrapped so a failure here can never block the page.
 */
(function () {
  'use strict';
  var KEY = 'sx_module_left';
  function stamp() { try { if (window.top !== window.self) return; localStorage.setItem(KEY, String(Date.now())); } catch (_e) { /* storage blocked */ } }   // only when opened as a full page; inside the app the PIN rules never change
  try { window.addEventListener('pagehide', stamp); } catch (_e) { /* ignore */ }

  function cameFromApp() {
    try { return !!document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1; } catch (_e) { return false; }
  }
  function back(e) {
    try { e.preventDefault(); stamp(); } catch (_e) { /* ignore */ }
    if (cameFromApp()) history.back(); else location.href = '/';
  }
  function wire() {
    var a = document.querySelector('header a[href="/"]');
    if (!a) return;
    a.innerHTML = '&larr; Back';
    a.setAttribute('aria-label', 'Back');
    a.addEventListener('click', back);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();
