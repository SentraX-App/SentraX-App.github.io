/* Sentra-X: tidier Medical Passport screen.
   Additive and cosmetic only. It folds the long sections of the Passport screen into tap-to-open headers
   (Identity, Medical Details, Care Team & Emergency, Add a record, Share with a caregiver, Recent activity)
   and hides the Share / Delete-all buttons while there are no records.
   - No field is moved, renamed or removed. Folded fields stay in the page, so Save Passport, the scanner, SOS and the QR code read exactly the same values.
   - Each passport section shows "2 of 4 filled" so people can see what is missing without opening it.
   - Only inline styles are used (no stylesheet), so nothing can clash with the app's own CSS.
   Switch off any time with: localStorage.setItem('sx-flag-tidy','off') */
(function () {
  'use strict';
  if (window.__sxTidyLoaded) return; window.__sxTidyLoaded = true;
  try { if (localStorage.getItem('sx-flag-tidy') === 'off') return; } catch (e) { /* ignore */ }

  var openState = {};   // remembered while the app is open, so a section does not snap shut when it refreshes

  function isSectionLabel(n) { return !!(n && n.tagName && (' ' + (n.className || '') + ' ').indexOf(' pp-section-label ') !== -1); }
  function members(label) {
    var out = [], n = label.nextSibling, stop = label._sx.stop;
    while (n) {
      if (n.tagName) { if (isSectionLabel(n) || (stop && stop(n))) break; out.push(n); }
      n = n.nextSibling;
    }
    return out;
  }
  function filledSummary(list) {
    var total = 0, filled = 0;
    list.forEach(function (n) { if (n.tagName === 'INPUT' || n.tagName === 'SELECT' || n.tagName === 'TEXTAREA') { total++; if (String(n.value || '').trim()) filled++; } });
    return total ? filled + ' of ' + total + ' filled' : '';
  }
  function apply(label) {
    var s = label._sx, open = !!openState[s.key], list = members(label);
    list.forEach(function (n) { if (n.getAttribute('data-sx-hidden') === '1' || !open) { n.style.display = open ? '' : 'none'; if (open) n.removeAttribute('data-sx-hidden'); else n.setAttribute('data-sx-hidden', '1'); } });
    label.setAttribute('aria-expanded', open ? 'true' : 'false');
    // Only write when the text really changed: any write is a page change, and the page-change watcher below would call this again forever.
    var chev = open ? '▴' : '▾', meta = s.summary ? filledSummary(list) : '';
    if (s.chev.textContent !== chev) s.chev.textContent = chev;
    if (s.meta.textContent !== meta) s.meta.textContent = meta;
  }
  function toggle(label) { var s = label._sx; openState[s.key] = !openState[s.key]; apply(label); }
  function fold(label, stop, summary) {
    if (label._sx) return;
    var key = String(label.textContent || '').trim().toLowerCase();
    var meta = document.createElement('span'), chev = document.createElement('span');
    meta.style.cssText = 'margin-left:auto;font-weight:500;text-transform:none;letter-spacing:0;color:#94a3b8;font-size:13.5px;';
    chev.style.cssText = 'font-size:13px;color:#93c5fd;'; chev.setAttribute('aria-hidden', 'true');
    label._sx = { key: key, stop: stop, meta: meta, chev: chev, summary: !!summary };
    label.style.cssText += 'display:flex;align-items:center;gap:8px;cursor:pointer;min-height:44px;-webkit-tap-highlight-color:transparent;';
    label.setAttribute('role', 'button'); label.setAttribute('tabindex', '0');
    label.appendChild(meta); label.appendChild(chev);
    label.addEventListener('click', function () { toggle(label); });
    label.addEventListener('keydown', function (e) { if (e && (e.key === 'Enter' || e.key === ' ')) { if (e.preventDefault) e.preventDefault(); toggle(label); } });
  }

  function decorate() {
    var screen = document.getElementById('passport-screen'); if (!screen) return;
    // 1. the passport form (first card): fold each section up to the Save button
    var pc = screen.querySelector('.card');
    if (pc) pc.querySelectorAll('.pp-section-label').forEach(function (l) { fold(l, function (n) { return n.tagName === 'BUTTON'; }, true); });
    // 2. health records card: "Add a record", "Share with a caregiver", "Recent activity"
    var rc = document.getElementById('sx-records-card');
    if (rc) {
      rc.querySelectorAll('.pp-section-label').forEach(function (l) { fold(l, /add a record/i.test(l.textContent) ? function (n) { return n.id === 'sx-rec-note'; } : null, false); });
      var list = document.getElementById('sx-rec-list'), has = !!(list && list.querySelectorAll('[data-rid]').length);
      for (var i = 0; i < rc.childNodes.length; i++) {
        var c = rc.childNodes[i];
        if (c.tagName === 'BUTTON' && /share selected|delete all records/i.test(c.textContent || '')) c.style.display = has ? '' : 'none';
      }
    }
    var all = screen.querySelectorAll('.pp-section-label');
    for (var j = 0; j < all.length; j++) if (all[j]._sx) apply(all[j]);
  }

  function start() {
    var queued = false;
    function run() { queued = false; try { decorate(); } catch (e) { /* never break the app */ } }
    function queue() { if (!queued) { queued = true; Promise.resolve().then(run); } }
    try { new MutationObserver(queue).observe(document.body, { childList: true, subtree: true }); } catch (e) { /* ignore */ }
    // Values set by the scanner or by "load my passport" do not fire events, so refresh the "x of y filled" counts now and then while the screen is open.
    setInterval(function () { var s = document.getElementById('passport-screen'); if (s && (' ' + s.className + ' ').indexOf(' active ') !== -1) queue(); }, 1500);
    queue();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
