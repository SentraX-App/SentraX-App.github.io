/* Reload button for the menu pages, and no blue tap boxes on touch screens (keyboard users keep their focus outline). */
(function () {
  var s = document.createElement('style');
  s.textContent = '@media (hover:none){*:focus,*:focus-visible{outline:none!important}*{-webkit-tap-highlight-color:transparent}}' +
    '.sx-reload{flex:0 0 40px;width:40px!important;height:40px!important;min-height:0!important;margin:0 10px 0 auto!important;padding:0!important;border-radius:50%!important;display:flex;align-items:center;justify-content:center;background:#eef6ff!important;border:1px solid #bcd4f6!important;color:#1d4ed8!important;box-shadow:none!important;cursor:pointer}';
  document.head.appendChild(s);
  if (/(^\/$|index(\.html)?$)/.test(location.pathname)) return;   // the main app already has one
  var b = document.createElement('button'); b.type = 'button'; b.className = 'sx-reload'; b.setAttribute('aria-label', 'Reload');
  b.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/></svg>';
  b.onclick = function () { location.reload(); };
  var h = document.querySelector('header, .top, .topbar');
  if (h && h.lastElementChild) { h.insertBefore(b, h.lastElementChild); }
  else { b.style.cssText = 'position:fixed;right:14px;top:calc(12px + env(safe-area-inset-top,0px));z-index:50'; document.body.appendChild(b); }
})();
