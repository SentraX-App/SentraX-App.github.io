/* Sentra-X: scan or upload a report into Health Records.
   Additive module, loaded by passport-records.js. Nothing else depends on it.
   - Adds a "Scan or upload a report" button inside the Health Records card.
   - The person takes a photo, or picks one from the gallery.
   - If the report reader is set up (RECORD_SCAN_URL below), the details are read and pre-filled. If not, the same screen
     opens empty so the person can type them. Either way the person reviews and edits everything before anything is saved.
   - Saved through the same path as the manual "Add a record" form (window.sxRecords.addRecord), labelled "Patient-entered".
   - The photo itself stays on this phone only (never sent to the account, never shown to caregivers).
   - Reading a photo with AI uses the same consent and the same free monthly scan allowance as the Passport scanner.
   Switch off any time with: localStorage.setItem('sx-flag-recscan','off') */
(function () {
  'use strict';
  if (window.__sxRecScanLoaded) return; window.__sxRecScanLoaded = true;
  try { if (localStorage.getItem('sx-flag-recscan') === 'off') return; } catch (e) { /* ignore */ }

  // Paste the URL of the deployed "sentrax-records-scan" Worker here (see workers/records-scan/README.md).
  // Leave it empty and the button still works: the photo is attached and the person types the details.
  var RECORD_SCAN_URL = 'https://sentrax-records-scan.alecedoh1994.workers.dev';

  var PHOTO_KEY = 'passportRecordPhotos', MAX_PHOTOS = 6;
  var SEND_PX = 1280, KEEP_PX = 800;            // smaller photos cost less to read and leave room on the phone
  var STORAGE_BUDGET = 3000000;                 // characters; stop keeping photos before the phone's 5 MB site limit can hurt vitals or medicines
  var TYPE_KEYS = ['diagnosis', 'prescription', 'lab', 'imaging', 'visit', 'allergy', 'other'];
  var TYPE_LABEL = { diagnosis: 'Diagnosis', prescription: 'Prescription', lab: 'Lab result', imaging: 'Imaging report', visit: 'Hospital visit', allergy: 'Allergy', other: 'Other' };

  /* ---------- pure helpers (also used by the tests) ---------- */
  function cleanDate(s) {
    s = String(s || '').trim(); var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (!m) return '';
    var y = +m[1], mo = +m[2], d = +m[3]; if (y < 1900 || y > new Date().getFullYear() + 1 || mo < 1 || mo > 12 || d < 1 || d > 31) return '';
    return m[1] + '-' + m[2] + '-' + m[3];
  }
  function normalize(raw) {
    // Accepts {record:{...}}, {records:[{...}]} or the record itself. Never trusts the shape; always returns a clean draft.
    var r = raw && (raw.record || (Array.isArray(raw.records) && raw.records[0]) || raw) || {};
    var t = String(r.type || '').toLowerCase();
    return {
      type: TYPE_KEYS.indexOf(t) !== -1 ? t : 'other',
      title: String(r.title || '').replace(/\s+/g, ' ').trim().slice(0, 120),
      date: cleanDate(r.date),
      facility: String(r.facility || '').replace(/\s+/g, ' ').trim().slice(0, 120),
      notes: String(r.notes || '').replace(/[ \t]+/g, ' ').trim().slice(0, 400)
    };
  }
  function hasContent(d) { return !!(d.title || d.date || d.facility || d.notes); }

  /* ---------- photos kept on this phone ---------- */
  function loadPhotos() { try { var o = JSON.parse(localStorage.getItem(PHOTO_KEY) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } }
  function savePhotos(o) { try { localStorage.setItem(PHOTO_KEY, JSON.stringify(o)); return true; } catch (e) { return false; } }
  function prunePhotos() {
    // Drop photos whose record was deleted. Only runs when the record list is available.
    if (!window.sxRecords || !window.sxRecords.ids) return;
    var ids = window.sxRecords.ids(), p = loadPhotos(), changed = false;
    Object.keys(p).forEach(function (k) { if (ids.indexOf(k) === -1) { delete p[k]; changed = true; } });
    if (changed) savePhotos(p);
  }
  function storageUsed() { var n = 0; try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } } catch (e) { /* ignore */ } return n; }
  function keepPhoto(id, dataUrl) {
    if (storageUsed() + dataUrl.length > STORAGE_BUDGET) return false;   // never crowd out the rest of the app
    var p = loadPhotos(); p[id] = { d: dataUrl, t: Date.now() };
    var keys = Object.keys(p).sort(function (a, b) { return p[b].t - p[a].t; });
    keys.slice(MAX_PHOTOS).forEach(function (k) { delete p[k]; });
    if (savePhotos(p)) return true;
    // Phone storage full: try again with only this photo.
    var one = {}; one[id] = p[id]; return savePhotos(one);
  }

  /* ---------- image handling ---------- */
  function readImage(file, maxPx, quality) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type || 'image/')) { reject(new Error('Please choose a photo (JPG or PNG). For a PDF, open it and take a screenshot of each page.')); return; }
      var fr = new FileReader();
      fr.onerror = function () { reject(new Error('Could not read that file.')); };
      fr.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('Could not open that image.')); };
        img.onload = function () {
          var w = img.width, h = img.height, k = Math.min(1, maxPx / Math.max(w, h));
          w = Math.round(w * k); h = Math.round(h * k);
          var c = document.createElement('canvas'); c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL('image/jpeg', quality));
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }

  /* ---------- tiny DOM helper (text only, never innerHTML, so nothing read from a photo can run as code) ---------- */
  function el(tag, props, kids) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) { if (k === 'style') n.style.cssText = props[k]; else if (k === 'text') n.textContent = props[k]; else if (k === 'value') n.value = props[k]; else n.setAttribute(k, props[k]); });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  /* ---------- the sheet (same element id as the Passport scanner, so the phone's Back button already closes it) ---------- */
  function overlay() {
    var o = document.getElementById('pp-scan-overlay');
    if (!o) { o = document.createElement('div'); o.id = 'pp-scan-overlay'; o.className = 'mkt-sheet-backdrop'; document.body.appendChild(o); }
    return o;
  }
  function closeSheet() { var o = document.getElementById('pp-scan-overlay'); if (o) { o.style.display = 'none'; o.textContent = ''; } }
  function sheet(title, kids, canClose) {
    var o = overlay(); o.textContent = '';
    var head = [el('h3', { text: title })];
    if (canClose !== false) { var x = el('button', { type: 'button', class: 'mkt-sheet-close', 'aria-label': 'Close', text: '✕' }); x.addEventListener('click', closeSheet); head.push(x); }
    o.appendChild(el('div', { class: 'mkt-sheet' }, [el('div', { class: 'mkt-sheet-handle' }), el('div', { class: 'mkt-sheet-header' }, head), el('div', { class: 'mkt-sheet-body' }, kids)]));
    o.style.display = 'block';
  }
  var P = 'font-size:13px;color:#94a3b8;margin:0 0 14px;line-height:1.5;';

  /* ---------- step 1: choose a photo ---------- */
  function pickStep(errorText) {
    var cam = el('input', { type: 'file', accept: 'image/*', capture: 'environment', style: 'display:none;' });
    var gal = el('input', { type: 'file', accept: 'image/*', style: 'display:none;' });
    cam.addEventListener('change', function () { onFile(cam); }); gal.addEventListener('change', function () { onFile(gal); });
    var b1 = el('button', { type: 'button', class: 'rwd-redeem-btn', style: 'width:100%;', text: '📷 Take a photo of the report' });
    var b2 = el('button', { type: 'button', class: 'secondary', style: 'width:100%;margin-top:10px;', text: '🖼️ Choose a photo from the gallery' });
    b1.addEventListener('click', function () { cam.click(); }); b2.addEventListener('click', function () { gal.click(); });
    sheet('Scan or upload a report', [
      el('p', { style: P, text: 'Lab result, prescription, scan report, discharge note. ' + (RECORD_SCAN_URL ? 'We read the photo and fill in the details for you. You check and fix them before anything is saved.' : 'The photo is attached and you type the details. You check them before anything is saved.') }),
      el('p', { style: P + 'margin-top:-6px;', text: 'Tip: lay the page flat in good light, fill the frame, keep it sharp. One report at a time.' }),
      cam, gal, b1, b2,
      el('div', { role: 'alert', style: 'color:#fca5a5;font-size:13px;margin-top:12px;min-height:16px;', text: errorText || '' })
    ]);
  }

  /* ---------- reading the photo (optional AI) ---------- */
  var busy = false;
  function onFile(input) {
    var file = input.files && input.files[0]; try { input.value = ''; } catch (e) { /* ignore */ }
    if (!file || busy) return;
    busy = true;
    var keep = null, send = null;
    readImage(file, KEEP_PX, 0.6).then(function (k) { keep = k; return readImage(file, SEND_PX, 0.78); }).then(function (s) { send = s; })
      .then(function () {
        if (!RECORD_SCAN_URL) return { draft: normalize({}), ai: false };
        return askAi(send).then(function (res) { return res; });
      })
      .then(function (res) { busy = false; if (res) reviewStep(res.draft, keep, res.ai, res.note); })
      .catch(function (err) { busy = false; pickStep((err && err.message) || 'Something went wrong with that photo.'); });
  }
  function askAi(dataUrl) {
    // Same gates as the Passport scanner: the person's AI consent, then the free monthly scan allowance.
    var care = window.SXCare;
    if (care && care.scanAllowed && !care.scanAllowed()) { closeSheet(); if (care.scanLimitSheet) care.scanLimitSheet(); return Promise.resolve(null); }
    var consented = !(window.sxAiConsentOk && !window.sxAiConsentOk() && window.sxShowAiConsent);
    var go = consented ? Promise.resolve(true) : new Promise(function (ok) { window.sxShowAiConsent('scan', function () { ok(true); }, function () { ok(false); }); });
    return go.then(function (agreed) {
      if (!agreed) return { draft: normalize({}), ai: false, note: 'You chose not to use AI, so nothing was sent. Type the details below.' };
      sheet('Reading the report…', [el('img', { src: dataUrl, alt: '', style: 'width:100%;border-radius:12px;margin-bottom:14px;max-height:220px;object-fit:cover;' }), el('p', { style: P + 'text-align:center;', text: 'This takes a few seconds…' })], false);
      return (window.sxWorkerFetch || fetch)(RECORD_SCAN_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image: dataUrl }) })
        .then(function (res) { return res.json().then(function (data) { if (!res.ok || data.error) throw new Error(data.error || 'bad'); return data; }); })
        .then(function (data) {
          var d = normalize(data);
          if (care && care.scanUsed) care.scanUsed();
          return { draft: d, ai: true, note: hasContent(d) ? '' : 'We could not read this one. Try a clearer photo, or type the details below.' };
        })
        .catch(function () { return { draft: normalize({}), ai: false, note: 'The report reader is not reachable right now. Your photo is attached; type the details below.' }; });
    });
  }

  /* ---------- step 2: review, edit, save ---------- */
  function reviewStep(d, keepUrl, usedAi, note) {
    var L = function (t) { return el('label', { style: 'font-size:12px;color:#93c5fd;display:block;margin-top:10px;', text: t }); };
    var type = el('select', {}, TYPE_KEYS.map(function (k) { return el('option', { value: k, text: TYPE_LABEL[k] }); })); type.value = d.type;
    var title = el('input', { type: 'text', maxlength: '120', value: d.title, placeholder: 'e.g. Full blood count' });
    var date = el('input', { type: 'date', value: d.date });
    var fac = el('input', { type: 'text', maxlength: '120', value: d.facility, placeholder: 'Hospital or lab (optional)' });
    var notes = el('textarea', { maxlength: '400', rows: '4', style: 'width:100%;', placeholder: 'Key results, for example: Hb 11.2 g/dL (low), WBC 6.1' }); notes.value = d.notes;
    var keep = el('input', { type: 'checkbox', style: 'width:20px;height:20px;margin:0 10px 0 0;flex:0 0 auto;' }); keep.checked = true;
    var err = el('div', { role: 'alert', style: 'color:#fca5a5;font-size:13px;min-height:16px;margin-top:8px;' });
    var save = el('button', { type: 'button', style: 'width:100%;margin-top:14px;', text: 'Save to Health Records' });
    var back = el('button', { type: 'button', class: 'secondary', style: 'width:100%;margin-top:8px;', text: 'Use a different photo' });
    back.addEventListener('click', function () { pickStep(''); });
    save.addEventListener('click', function () {
      var api = window.sxRecords; if (!api || !api.addRecord) { err.textContent = 'Health Records is not ready. Close this and try again.'; return; }
      if (!title.value.trim()) { err.textContent = 'Please give it a title, for example "Full blood count".'; title.focus(); return; }
      var r = api.addRecord({ type: type.value, title: title.value, date: date.value, facility: fac.value, notes: notes.value, scanned: !!usedAi });
      if (!r.ok) { err.textContent = r.reason === 'limit' ? 'You have reached the limit of saved records. Delete an old one first.' : 'Could not save. Please try again.'; return; }
      var kept = true; if (keep.checked && keepUrl) kept = keepPhoto(r.id, keepUrl);
      closeSheet(); decorate(); 
      if (api.say) api.say(kept ? 'Saved. Check it against the paper copy.' : 'Saved. There is not enough free space on this phone to keep the photo; delete old photos in Passport to make room.', kept);
    });
    sheet('Check the details', [
      el('p', { style: 'font-size:12.5px;color:#fcd34d;margin:0 0 6px;line-height:1.5;', text: usedAi ? 'Read by AI, so it can make mistakes, especially with handwriting. Check every line against the paper before saving.' : 'Type or correct the details from the paper copy.' }),
      note ? el('p', { style: 'font-size:12.5px;color:#fca5a5;margin:0 0 6px;', text: note }) : null,
      keepUrl ? el('img', { src: keepUrl, alt: 'Your photo of the report', style: 'width:100%;border-radius:12px;max-height:160px;object-fit:cover;margin-top:6px;' }) : null,
      L('Type'), type, L('Title'), title, L('Date on the report'), date, L('Hospital or lab'), fac, L('Key results or note'), notes,
      el('label', { style: 'display:flex;align-items:center;margin-top:14px;font-size:13px;color:#e2e8f0;cursor:pointer;min-height:44px;' }, [keep, el('span', { text: 'Keep the photo on this phone (it is never uploaded or shown to caregivers)' })]),
      err, save, back
    ]);
  }

  /* ---------- photo viewer on saved records ---------- */
  function viewPhoto(id) {
    var p = loadPhotos()[id]; if (!p) return;
    var del = el('button', { type: 'button', class: 'secondary', style: 'width:100%;color:#fca5a5;', text: '🗑️ Delete this photo' });
    del.addEventListener('click', function () { if (!window.confirm('Delete this photo? The record stays.')) return; var all = loadPhotos(); delete all[id]; savePhotos(all); closeSheet(); decorate(); });
    sheet('Report photo', [el('img', { src: p.d, alt: 'Report photo', style: 'width:100%;border-radius:12px;margin-bottom:14px;' }), del]);
  }
  function decorate() {
    // Adds "View photo" under each record that has one, and "Scan or upload" inside the card. Safe to run any number of times.
    var card = document.getElementById('sx-records-card'); if (!card) return false;
    if (!document.getElementById('sx-recscan-btn')) {
      var btn = el('button', { type: 'button', id: 'sx-recscan-btn', class: 'rwd-redeem-btn', style: 'width:100%;margin:6px 0 4px;', text: '📷 Scan or upload a report' });
      btn.addEventListener('click', function () { pickStep(''); });
      var labels = card.querySelectorAll('.pp-section-label'), anchor = null;
      for (var i = 0; i < labels.length; i++) if (/add a record/i.test(labels[i].textContent)) { anchor = labels[i]; break; }
      if (anchor) anchor.parentNode.insertBefore(btn, anchor); else card.appendChild(btn);
    }
    var photos = loadPhotos(), rows = card.querySelectorAll('[data-rid]');
    for (var j = 0; j < rows.length; j++) {
      var id = rows[j].getAttribute('data-rid'), has = !!photos[id], mark = rows[j].querySelector('.sx-recscan-view');
      if (has && !mark) {
        var body = rows[j].children[1]; if (!body) continue;
        var v = el('button', { type: 'button', class: 'secondary sx-recscan-view', 'data-for': id, style: 'width:auto;min-height:36px;padding:0 12px;margin-top:6px;font-size:12px;', text: '📎 View photo' });
        v.addEventListener('click', (function (rid) { return function () { viewPhoto(rid); }; })(id));
        body.appendChild(v);
      } else if (!has && mark) mark.remove();
    }
    return true;
  }

  function start() {
    var queued = false;
    function run() { queued = false; try { if (decorate()) prunePhotos(); } catch (e) { /* never break the app */ } }
    function queue() { if (!queued) { queued = true; setTimeout(run, 60); } }
    try { new MutationObserver(queue).observe(document.body, { childList: true, subtree: true }); } catch (e) { /* ignore */ }
    queue();
  }
  window.SXRecordsScan = { open: function () { pickStep(''); }, _normalize: normalize, _cleanDate: cleanDate };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
