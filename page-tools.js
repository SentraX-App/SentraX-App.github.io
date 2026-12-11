/* One header look on every page (same as the Vitals screen), and no blue tap boxes on touch screens. */
(function () {
  var s = document.createElement('style');
  s.textContent = 'html body{background:radial-gradient(circle at 30% 20%,#1e40af 0%,#0b1220 70%) fixed #0b1220!important}' +   /* same colour as the lock screen */
    '@media (hover:none){nav button:focus-visible .icon{outline:none!important}*:focus,*:focus-visible{outline:none!important}*{-webkit-tap-highlight-color:transparent}}' +
    '.sx-page-head{display:flex!important;align-items:center!important;justify-content:flex-start!important;gap:10px!important;background:#fff!important;border-bottom:3px solid!important;border-image:linear-gradient(90deg,#1d4ed8,#22b8e0,#e8b84a) 1!important}' +
    '.sx-page-head img{order:0;height:42px!important;width:auto!important;margin:0 auto 0 0!important;padding:0!important;background:none!important;box-shadow:none!important}' +
    '.sx-page-head .sx-reload,.sx-page-head a{background:#eef6ff!important;border:1px solid #bcd4f6!important;color:#1d4ed8!important;box-shadow:none!important;height:40px!important;min-height:0!important;margin:0!important;display:flex!important;align-items:center;justify-content:center;font-weight:700;text-decoration:none}' +
    '.sx-page-head .sx-reload{order:1;flex:0 0 40px;width:40px!important;padding:0!important;border-radius:50%!important;cursor:pointer}' +
    '.sx-page-head a{order:2;padding:0 14px!important;border-radius:999px!important;font-size:14px}';
  document.head.appendChild(s);
  setTimeout(function () {   // never leave someone staring at "Loading"
    [].forEach.call(document.querySelectorAll('main .mut'), function (p) { if (/^Loading/.test(p.textContent)) p.textContent = 'Still loading. Check your internet, then tap reload.'; });
  }, 10000);
  var h = !document.getElementById('applock-overlay') && document.querySelector('body > header, body > .lib-bar');   // never the main app
  if (!h || window.top !== window.self) return;   // the main app and the in-app Quest have their own header
  h.classList.add('sx-page-head');
  if (document.querySelector('.q-tabs')) s.textContent += '.q-tabs{top:68px!important}';
  var b = document.createElement('button'); b.type = 'button'; b.className = 'sx-reload'; b.setAttribute('aria-label', 'Reload');
  b.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/></svg>';
  b.onclick = function () { location.reload(); };
  h.appendChild(b);
})();
