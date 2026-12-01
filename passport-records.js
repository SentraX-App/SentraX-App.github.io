/* Sentra-X Health Records (Medical Passport add-on).
   Additive module: keeps a patient's own diagnoses, prescriptions, lab results, imaging reports, visits and allergies.
   - Every record is labelled "Patient-entered". Hospital-verified records need a real hospital connection, which is not built yet.
   - Saved on this phone first, then copied to the user's own account (users/{uid}/passportRecords, owner-only) when the rule is live.
   - Patients choose which linked caregivers may see their records (enforced by Firestore rules), and can see recent activity.
   - Scan or upload a report: records-scan.js (loaded from here). Switch only that off with: localStorage.setItem('sx-flag-recscan','off')
   - Tidier Passport layout: passport-tidy.js (loaded from here). Switch only that off with: localStorage.setItem('sx-flag-tidy','off')
   - Switch off any time with: localStorage.setItem('sx-flag-records','off')  (nothing else in the app depends on this file). */
(function () {
  'use strict';
  if (window.__sxRecords) return; window.__sxRecords = true;
  try { if (!window.__sxTidyLoaded && localStorage.getItem('sx-flag-tidy') !== 'off') { var td = document.createElement('script'); td.src = 'passport-tidy.js'; td.defer = true; document.head.appendChild(td); } } catch (e) { /* ignore */ }
  try { if (localStorage.getItem('sx-flag-records') === 'off') return; } catch (e) { /* ignore */ }

  var KEY = 'passportRecords', MAX = 200;
  var TYPES = [['diagnosis', 'Diagnosis'], ['prescription', 'Prescription'], ['lab', 'Lab result'], ['imaging', 'Imaging report'], ['visit', 'Hospital visit'], ['allergy', 'Allergy'], ['other', 'Other']];
  var LABEL = {}; TYPES.forEach(function (t) { LABEL[t[0]] = t[1]; });
  var selected = {}, host = null, listEl = null, noteEl = null, shareBox = null, histBox = null;
  var linked = { uids: [], info: {}, shared: [] };

  function load() { try { var a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function save(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) { /* ignore */ } }
  function uid() { try { var u = window.firebase && firebase.auth().currentUser; return u ? u.uid : null; } catch (e) { return null; } }
  function col() { var id = uid(); try { return id ? firebase.firestore().collection('users').doc(id).collection('passportRecords') : null; } catch (e) { return null; } }
  function newId() { return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function say(msg, ok) { if (noteEl) { noteEl.textContent = msg; noteEl.style.color = ok ? '#6ee7b7' : '#fcd34d'; } }

  function pushRemote(rec) {
    var c = col(); if (!c) { say('Saved on this phone. It will copy to your account when you are signed in.', false); return; }
    c.doc(rec.id).set(rec).then(function () { say('Saved to your account.', true); })
      .catch(function () { say('Saved on this phone. Copying to your account is not available yet.', false); });
  }
  function dropRemote(id) { var c = col(); if (c) c.doc(id).delete().catch(function () { /* ignore */ }); }

  function pull() {
    var c = col(); if (!c) return;
    c.get().then(function (snap) {
      var local = load(), byId = {}; local.forEach(function (r) { byId[r.id] = r; });
      snap.forEach(function (d) { var r = d.data(); if (r && r.id && !byId[r.id]) { byId[r.id] = r; } });
      var merged = Object.keys(byId).map(function (k) { return byId[k]; }).sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')) || (b.created || 0) - (a.created || 0); });
      save(merged); render();
      local.forEach(function (r) { if (!snap.docs.some(function (d) { return d.id === r.id; })) pushRemote(r); });
    }).catch(function () { /* not available: stay local */ });
  }

  function el(tag, props, kids) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) { if (k === 'style') n.style.cssText = props[k]; else if (k === 'text') n.textContent = props[k]; else n.setAttribute(k, props[k]); });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  function summary(recs) {
    var lines = ['My health records (entered by me in Sentra-X; not verified by a hospital)', ''];
    recs.forEach(function (r) {
      lines.push('• ' + (LABEL[r.type] || 'Record') + ': ' + r.title + (r.date ? ' (' + r.date + ')' : '') + (r.facility ? ' - ' + r.facility : ''));
      if (r.notes) lines.push('  ' + r.notes);
    });
    return lines.join('\n');
  }
  function chosen() { var all = load(); var s = all.filter(function (r) { return selected[r.id]; }); return s.length ? s : all; }

  function share() {
    var recs = chosen(); if (!recs.length) { say('Add a record first.', false); return; }
    var text = summary(recs);
    if (navigator.share) { navigator.share({ title: 'My health records', text: text }).catch(function () { /* cancelled */ }); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(function () { say('Copied. You can paste it into a message.', true); }).catch(function () { say('Could not copy.', false); }); }
    else say('Sharing is not supported on this device.', false);
  }

  function render() {
    if (!listEl) return;
    var recs = load(); listEl.textContent = '';
    if (!recs.length) { listEl.appendChild(el('p', { style: 'color:#94a3b8;font-size:13px;margin:6px 0 0;', text: 'No records yet. Add your first one below.' })); return; }
    recs.forEach(function (r) {
      var cb = el('input', { type: 'checkbox', 'aria-label': 'Select ' + r.title, style: 'width:20px;height:20px;margin:2px 10px 0 0;flex:0 0 auto;' });
      cb.checked = !!selected[r.id]; cb.addEventListener('change', function () { selected[r.id] = cb.checked; });
      var meta = [LABEL[r.type] || 'Record', r.date, r.facility].filter(Boolean).join(' · ');
      var del = el('button', { type: 'button', class: 'secondary', 'aria-label': 'Delete ' + r.title, style: 'width:auto;min-height:44px;padding:0 12px;margin:0 0 0 8px;color:#fca5a5;', text: '✕' });
      del.addEventListener('click', function () {
        if (!confirm('Delete this record?')) return;
        save(load().filter(function (x) { return x.id !== r.id; })); delete selected[r.id]; dropRemote(r.id); render();
      });
      var body = el('div', { style: 'flex:1;min-width:0;' }, [
        el('div', { style: 'font-weight:700;color:#e2e8f0;word-break:break-word;', text: r.title }),
        el('div', { style: 'font-size:12px;color:#93c5fd;margin-top:2px;', text: meta }),
        r.notes ? el('div', { style: 'font-size:13px;color:#cbd5e1;margin-top:4px;word-break:break-word;', text: r.notes }) : null,
        el('span', { style: 'display:inline-block;margin-top:6px;font-size:11px;font-weight:700;color:#fcd34d;border:1px solid rgba(252,211,77,.45);border-radius:99px;padding:2px 8px;', text: 'Patient-entered' })
      ]);
      listEl.appendChild(el('div', { 'data-rid': r.id, style: 'display:flex;align-items:flex-start;padding:12px;margin-top:8px;border:1px solid rgba(148,163,184,.25);border-radius:14px;background:rgba(15,23,42,.45);' }, [cb, body, del]));
    });
  }

  function add(f) {
    var title = f.title.value.trim();
    if (!title) { say('Please enter a title, for example "Malaria test".', false); f.title.focus(); return; }
    var recs = load(); if (recs.length >= MAX) { say('You have reached the limit of ' + MAX + ' records.', false); return; }
    var rec = { id: newId(), type: f.type.value, title: title.slice(0, 120), date: f.date.value || '', facility: f.facility.value.trim().slice(0, 120), notes: f.notes.value.trim().slice(0, 400), source: 'patient', created: Date.now() };
    recs.unshift(rec); save(recs); pushRemote(rec);
    f.title.value = ''; f.date.value = ''; f.facility.value = ''; f.notes.value = ''; render();
  }


  /* ---------- hook for records-scan.js (scan or upload a report) ----------
     Adds one record through the SAME save path as the manual form (local copy first, then the owner-only account copy). */
  function addRecord(f) {
    f = f || {};
    var title = String(f.title || '').trim();
    if (!title) return { ok: false, reason: 'title' };
    var recs = load(); if (recs.length >= MAX) return { ok: false, reason: 'limit' };
    var type = LABEL[f.type] ? f.type : 'other';
    var rec = { id: newId(), type: type, title: title.slice(0, 120), date: /^\d{4}-\d{2}-\d{2}$/.test(f.date || '') ? f.date : '', facility: String(f.facility || '').trim().slice(0, 120), notes: String(f.notes || '').trim().slice(0, 400), source: 'patient', created: Date.now() };
    if (f.scanned) rec.scanned = true;
    recs.unshift(rec); save(recs); pushRemote(rec); render();
    return { ok: true, id: rec.id };
  }
  window.sxRecords = { addRecord: addRecord, say: say, ids: function () { return load().map(function (r) { return r.id; }); }, types: TYPES.slice() };

  /* ---------- sharing with caregivers + activity history ---------- */
  function userRef() { var id = uid(); try { return id ? firebase.firestore().collection('users').doc(id) : null; } catch (e) { return null; } }
  function who(id) { var i = linked.info[id]; return (i && (i.email || i.name)) || 'A former caregiver'; }
  function logAccess(action) {
    var r = userRef(); if (!r) return Promise.resolve();
    return r.collection('accessLog').add({ viewerUid: uid(), role: 'patient', action: String(action).slice(0, 80), at: Date.now() }).catch(function () { /* best effort */ });
  }
  function renderSharing(state) {
    if (!shareBox) return; shareBox.textContent = '';
    shareBox.appendChild(el('p', { class: 'pp-section-label', text: 'Share with a caregiver' }));
    var msg = function (t) { shareBox.appendChild(el('p', { style: 'color:#94a3b8;font-size:13px;margin:4px 0 0;', text: t })); };
    if (state === null) { msg('Sign in to choose who can see your records.'); return; }
    if (state === false) { msg('Sharing settings are not available right now.'); return; }
    msg('Your caregivers cannot see these records unless you switch them on here. You can switch off any time.');
    if (!linked.uids.length) { msg('No caregivers linked yet. You can invite one in Family.'); return; }
    linked.uids.forEach(function (id) {
      var cb = el('input', { type: 'checkbox', 'aria-label': 'Let ' + who(id) + ' see my records', style: 'width:22px;height:22px;margin:0 12px 0 0;flex:0 0 auto;' });
      cb.checked = linked.shared.indexOf(id) !== -1;
      cb.addEventListener('change', function () {
        var on = cb.checked, r = userRef(); if (!r) { cb.checked = !on; return; }
        var FV = firebase.firestore.FieldValue;
        r.set({ recordShareUids: on ? FV.arrayUnion(id) : FV.arrayRemove(id) }, { merge: true }).then(function () {
          linked.shared = on ? linked.shared.concat([id]) : linked.shared.filter(function (x) { return x !== id; });
          return logAccess((on ? 'Shared records with ' : 'Stopped sharing records with ') + who(id));
        }).then(function () { loadHistory(); }).catch(function () { cb.checked = !on; say('Could not change sharing. Please try again.', false); });
      });
      shareBox.appendChild(el('label', { style: 'display:flex;align-items:center;margin-top:10px;font-size:14px;color:#e2e8f0;cursor:pointer;min-height:44px;' }, [cb, el('span', { style: 'word-break:break-word;', text: who(id) })]));
    });
  }
  function loadSharing() {
    var r = userRef(); if (!r) { renderSharing(null); return; }
    r.get().then(function (d) {
      var x = d.exists ? d.data() : {};
      linked = { uids: x.caregiverUids || [], info: x.caregiverInfo || {}, shared: x.recordShareUids || [] };
      renderSharing(true);
    }).catch(function () { renderSharing(false); });
  }
  function renderHistory(items) {
    if (!histBox) return; histBox.textContent = '';
    histBox.appendChild(el('p', { class: 'pp-section-label', text: 'Recent activity' }));
    if (!items || !items.length) { histBox.appendChild(el('p', { style: 'color:#94a3b8;font-size:13px;margin:4px 0 0;', text: 'No activity yet. Sharing changes and caregiver views will appear here.' })); return; }
    items.forEach(function (x) {
      var line = x.role === 'patient' ? 'You: ' + x.action : who(x.viewerUid) + ' ' + x.action;
      histBox.appendChild(el('div', { style: 'padding:8px 0;border-bottom:1px solid rgba(148,163,184,.18);' }, [
        el('div', { style: 'font-size:13px;color:#e2e8f0;word-break:break-word;', text: line }),
        el('div', { style: 'font-size:11px;color:#94a3b8;margin-top:2px;', text: new Date(x.at).toLocaleString() })
      ]));
    });
  }
  function loadHistory() {
    var r = userRef(); if (!r) { renderHistory([]); return; }
    r.collection('accessLog').orderBy('at', 'desc').limit(15).get().then(function (snap) {
      var a = []; snap.forEach(function (d) { a.push(d.data()); }); renderHistory(a);
    }).catch(function () { renderHistory([]); });
  }

  /* Cost control (free Firestore plan): the account copy, sharing list and activity list are read only while the Passport
     screen is open, and at most once every 10 minutes. Actions the person takes (switching sharing, saving) still update at once. */
  var lastSync = 0;
  function screenActive() { var s = document.getElementById('passport-screen'); return !!(s && (' ' + s.className + ' ').indexOf(' active ') !== -1); }
  function refreshRemote(force) {
    if (!uid()) return;
    if (!force && (!screenActive() || Date.now() - lastSync < 600000)) return;
    lastSync = Date.now(); pull(); loadSharing(); loadHistory();
  }

  function build() {
    var screen = document.getElementById('passport-screen'); if (!screen || document.getElementById('sx-records-card')) return;
    var lab = function (t) { return el('label', { style: 'font-size:12px;color:#93c5fd;', text: t }); };
    var f = {};
    f.type = el('select', { id: 'sx-rec-type' }, TYPES.map(function (t) { return el('option', { value: t[0], text: t[1] }); }));
    f.title = el('input', { type: 'text', id: 'sx-rec-title', maxlength: '120', placeholder: 'e.g. Malaria test' });
    f.date = el('input', { type: 'date', id: 'sx-rec-date' });
    f.facility = el('input', { type: 'text', id: 'sx-rec-facility', maxlength: '120', placeholder: 'Hospital or lab (optional)' });
    f.notes = el('input', { type: 'text', id: 'sx-rec-notes', maxlength: '400', placeholder: 'Result or short note (optional)' });
    var addBtn = el('button', { type: 'button', text: 'Add record' }); addBtn.addEventListener('click', function () { add(f); });
    var shareBtn = el('button', { type: 'button', class: 'ghost', style: 'margin-top:10px;', text: 'Share selected (or all)' }); shareBtn.addEventListener('click', share);
    var clearBtn = el('button', { type: 'button', class: 'secondary', style: 'margin-top:8px;color:#fca5a5;', text: '🗑️ Delete all records' });
    clearBtn.addEventListener('click', function () {
      if (!load().length) return; if (!confirm('Delete all your health records? This cannot be undone.')) return;
      load().forEach(function (r) { dropRemote(r.id); }); save([]); selected = {}; render(); say('All records deleted.', true);
    });
    listEl = el('div', { id: 'sx-rec-list' }); noteEl = el('div', { id: 'sx-rec-note', role: 'status', style: 'font-size:13px;min-height:16px;margin-top:8px;' });
    host = el('div', { class: 'card', id: 'sx-records-card' }, [
      el('h3', { text: 'Health Records' }),
      el('p', { style: 'color:#94a3b8;font-size:13px;margin-top:0;', text: 'Keep your diagnoses, prescriptions, lab results, scan reports and hospital visits in one place. Records you add are marked Patient-entered.' }),
      listEl,
      el('p', { class: 'pp-section-label', text: 'Add a record' }),
      lab('Type'), f.type, lab('Title'), f.title, lab('Date'), f.date, lab('Hospital or lab'), f.facility, lab('Result or note'), f.notes,
      addBtn, noteEl, shareBtn, clearBtn, shareBox = el('div', { id: 'sx-rec-share' }), histBox = el('div', { id: 'sx-rec-history' })
    ]);
    var first = screen.querySelector('.card');
    if (first && first.nextSibling) screen.insertBefore(host, first.nextSibling); else screen.appendChild(host);
    render(); refreshRemote(false);
    try { new MutationObserver(function () { refreshRemote(false); }).observe(screen, { attributes: true, attributeFilter: ['class'] }); } catch (e) { /* ignore */ }
  }

  function start() {
    build();
    try { if (!window.__sxRecScanLoaded && localStorage.getItem('sx-flag-recscan') !== 'off') { var sc = document.createElement('script'); sc.src = 'records-scan.js'; sc.defer = true; document.head.appendChild(sc); } } catch (e) { /* ignore */ }
    try { if (window.firebase && firebase.auth) firebase.auth().onAuthStateChanged(function (u) { if (u) { refreshRemote(false); } }); } catch (e) { /* ignore */ }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
