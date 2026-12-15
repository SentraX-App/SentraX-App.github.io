/* One header look on every page (same as the Vitals screen), and no blue tap boxes on touch screens. */
(function () {
  var s = document.createElement('style');
  s.textContent = '@media (hover:none){nav button:focus-visible .icon{outline:none!important}*:focus,*:focus-visible{outline:none!important}*{-webkit-tap-highlight-color:transparent}}' +
    /* exact copy of the Vitals header sizes (medical-ui.css and ui-fixes.css) */
    '.sx-page-head{display:flex!important;align-items:center!important;justify-content:flex-start!important;gap:12px!important;box-sizing:border-box!important;height:auto!important;min-height:0!important;margin:0!important;padding:8px 14px!important;padding-top:calc(8px + env(safe-area-inset-top,0px))!important;background:linear-gradient(90deg,#1d4ed8,#22b8e0 55%,#f5b942) left bottom/100% 3px no-repeat border-box,#fff!important;border:0!important;border-bottom:1px solid #dbe6f1!important;box-shadow:0 1px 8px rgba(10,23,39,.18)!important}' +
    '.sx-page-head img{height:40px!important;width:auto!important;display:block;margin:0 auto 0 0!important;padding:0!important;border-radius:0!important;background:none!important;box-shadow:none!important;cursor:pointer}' +
    '.sx-page-head>a,.sx-page-head>span{display:none!important}' +
    '.sx-page-head button{flex:0 0 auto!important;height:40px!important;min-height:40px!important;margin:0!important;display:inline-flex!important;align-items:center;justify-content:center;gap:7px;background:linear-gradient(180deg,#f2f7ff,#e0ecff)!important;border:1px solid #bcd3f2!important;color:#1d4ed8!important;box-shadow:none!important;font:700 14px/1 inherit;font-family:inherit!important;letter-spacing:0!important;cursor:pointer}' +
    '.sx-page-head .sx-reload{width:40px!important;padding:0!important;border-radius:50%!important;margin-right:-2px!important}' +
    '.sx-page-head .sx-help{width:auto!important;padding:0 14px 0 11px!important;border-radius:999px!important;font-size:14px!important;font-weight:700!important}' +
    '#sx-help button[class*=close],#sx-help>div:first-child button{width:auto!important;flex:0 0 auto!important;margin:0 0 0 auto!important;padding:10px 20px!important;border-radius:999px!important}';
  document.head.appendChild(s);
  s.textContent += '.sx-back-bar,.art-reader-back{display:none!important}';   // the phone's Back button does this
  setTimeout(function () {   // never leave someone staring at "Loading"
    [].forEach.call(document.querySelectorAll('main .mut'), function (p) { if (/^Loading/.test(p.textContent)) p.textContent = 'Still loading. Check your internet, then tap reload.'; });
  }, 10000);
  if (document.getElementById('applock-overlay') && /[?&]help=1/.test(location.search)) {   // Help tapped on another page
    var tries = 0, t = setInterval(function () {
      if (typeof window.sxOpenHelp === 'function') { clearInterval(t); history.replaceState(history.state, '', location.pathname); window.sxOpenHelp(false); }
      else if (++tries > 40) clearInterval(t);
    }, 250);
  }
  // "New" tags: gone for good once that item has been opened (works however the menu is drawn).
  function tagKey(btn) { return 'sx_seen_' + btn.textContent.replace(/\bnew\b/ig, '').replace(/\s+/g, ' ').trim().slice(0, 30); }
  function stripSeen() {
    [].forEach.call(document.querySelectorAll('.more-tag'), function (t) {
      var b = t.closest('button, a'); if (!b) return;
      try { if (localStorage.getItem(tagKey(b))) t.remove(); } catch (e) { /* ignore */ }
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button, a');
    if (b && b.querySelector('.more-tag')) { try { localStorage.setItem(tagKey(b), '1'); } catch (x) { /* ignore */ } setTimeout(stripSeen, 0); }
  }, true);
  stripSeen(); try { new MutationObserver(stripSeen).observe(document.body, { childList: true, subtree: true }); } catch (e) { /* ignore */ }
  // Reloading any page other than the main app goes back through the main app, so sign-in or the PIN lock always decides.
  try {
    var navT = (performance.getEntriesByType('navigation')[0] || {}).type;
    if (navT === 'reload' && !document.getElementById('applock-overlay') && window.top === window.self && !/^\/(care|partner|b2b|download|about|contact|privacy|terms|delete-account|editorial-policy|articles)/.test(location.pathname)) {
      sessionStorage.setItem('sx_force_login', '1'); location.replace('/'); return;
    }
  } catch (e) { /* ignore */ }
  var h = !document.getElementById('applock-overlay') && document.querySelector('body > header, body > .lib-bar');   // never the main app
  if (!h || window.top !== window.self) return;   // the main app and the in-app Quest have their own header
  h.classList.add('sx-page-head');
  if (document.querySelector('.q-tabs')) s.textContent += '.q-tabs{top:58px!important}';
  if (!h.querySelector('.sx-reload')) {   /* pages that do not carry the buttons in their own markup get them here */
  var b = document.createElement('button'); b.type = 'button'; b.className = 'sx-reload'; b.setAttribute('aria-label', 'Reload');
  b.innerHTML = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>';
  b.onclick = function () { location.reload(); };
  h.appendChild(b);
  var help = document.createElement('button'); help.type = 'button'; help.className = 'sx-help';
  help.innerHTML = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg>Help';
  help.onclick = function () { location.href = '/?help=1'; };
  h.appendChild(help);
  }
  var logo = h.querySelector('img'), back = h.querySelector('a');
  if (logo) { logo.setAttribute('role', 'button'); logo.setAttribute('aria-label', 'Go back'); logo.onclick = function () { if (back) back.click(); else location.href = '/'; }; }
})();
