/* One header look on every page (same as the Vitals screen), and no blue tap boxes on touch screens. */
(function () {
  var s = document.createElement('style');
  s.textContent = '@media (hover:none){nav button:focus-visible .icon{outline:none!important}*:focus,*:focus-visible{outline:none!important}*{-webkit-tap-highlight-color:transparent}}' +
    '.sx-page-head{display:flex!important;align-items:center!important;justify-content:flex-start!important;gap:8px!important;padding:5px 14px!important;min-height:54px;box-sizing:content-box;background:#fff!important;border-bottom:3px solid!important;border-image:linear-gradient(90deg,#1d4ed8,#22b8e0,#e8b84a) 1!important}' +
    '.sx-page-head img{height:44px!important;width:auto!important;margin:0 auto 0 0!important;padding:0!important;background:none!important;box-shadow:none!important;cursor:pointer}' +
    '.sx-page-head>a,.sx-page-head>span{display:none!important}' +   /* tap the logo or the phone's back button to go back */
    '.sx-page-head button{height:40px!important;min-height:0!important;margin:0!important;display:flex!important;align-items:center;justify-content:center;gap:6px;background:#eef6ff!important;border:1px solid #bcd4f6!important;color:#1d4ed8!important;box-shadow:none!important;font-weight:700;font-size:14px;cursor:pointer}' +
    '.sx-page-head .sx-reload{width:40px!important;padding:0!important;border-radius:50%!important}' +
    '.sx-page-head .sx-help{width:auto!important;padding:0 14px!important;border-radius:999px!important}';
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
  var h = !document.getElementById('applock-overlay') && document.querySelector('body > header, body > .lib-bar');   // never the main app
  if (!h || window.top !== window.self) return;   // the main app and the in-app Quest have their own header
  h.classList.add('sx-page-head');
  if (document.querySelector('.q-tabs')) s.textContent += '.q-tabs{top:68px!important}';
  var b = document.createElement('button'); b.type = 'button'; b.className = 'sx-reload'; b.setAttribute('aria-label', 'Reload');
  b.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/></svg>';
  b.onclick = function () { location.reload(); };
  h.appendChild(b);
  var help = document.createElement('button'); help.type = 'button'; help.className = 'sx-help';
  help.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg>Help';
  help.onclick = function () { location.href = '/?help=1'; };
  h.appendChild(help);
  var logo = h.querySelector('img'), back = h.querySelector('a');
  if (logo) { logo.setAttribute('role', 'button'); logo.setAttribute('aria-label', 'Go back'); logo.onclick = function () { if (back) back.click(); else location.href = '/'; }; }
})();
