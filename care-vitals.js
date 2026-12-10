/* care-vitals.js: shared by the Sentra-X care dashboard (care.html) and the patient's "My home care" page (mycare.html).
   - Turns a set of readings into OK / WATCH / DANGER with plain reasons.
   - Symptom flags nurses and families can tick.
   - Exports an episode as an HL7 FHIR R4 Bundle (Patient + Observations with LOINC codes) so a hospital can import it into its EMR / EHR.
   The limits below are common adult defaults used as decision SUPPORT. They never replace the judgement of the nurse or doctor,
   and a clinician should adjust them for each patient's condition. Nothing here diagnoses or treats. */
(function () {
  'use strict';

  var METRICS = [
    { k: 'sys', label: 'Systolic BP', unit: 'mmHg', lo: 40, hi: 300 },
    { k: 'dia', label: 'Diastolic BP', unit: 'mmHg', lo: 20, hi: 200 },
    { k: 'pulse', label: 'Pulse', unit: '/min', lo: 20, hi: 250 },
    { k: 'spo2', label: 'Oxygen (SpO2)', unit: '%', lo: 50, hi: 100 },
    { k: 'temp', label: 'Temperature', unit: '\u00B0C', lo: 30, hi: 45 },
    { k: 'rr', label: 'Breathing rate', unit: '/min', lo: 4, hi: 70 },
    { k: 'glucose', label: 'Blood sugar', unit: 'mmol/L', lo: 1, hi: 60 },
    { k: 'weight', label: 'Weight', unit: 'kg', lo: 2, hi: 400 },
    { k: 'pain', label: 'Pain (0-10)', unit: '/10', lo: 0, hi: 10 }
  ];

  // danger: true means a DANGER sign on its own. Everything else is a WATCH sign.
  var FLAGS = [
    { id: 'chest_pain', label: 'Chest pain or pressure', danger: true },
    { id: 'stroke_signs', label: 'New weakness, face droop or speech trouble', danger: true },
    { id: 'severe_breathless', label: 'Severe shortness of breath', danger: true },
    { id: 'faint', label: 'Fainted or collapsed', danger: true },
    { id: 'confusion', label: 'New confusion or very drowsy', danger: true },
    { id: 'bleeding', label: 'Bleeding that will not stop', danger: true },
    { id: 'breathless', label: 'More breathless than usual', danger: false },
    { id: 'wound', label: 'Wound redness, pus or swelling', danger: false },
    { id: 'swelling', label: 'New leg or ankle swelling', danger: false },
    { id: 'fever', label: 'Fever or chills', danger: false },
    { id: 'vomiting', label: 'Vomiting or diarrhoea', danger: false },
    { id: 'not_eating', label: 'Not eating or drinking well', danger: false },
    { id: 'missed_meds', label: 'Missed medicines', danger: false },
    { id: 'fall', label: 'A fall', danger: false }
  ];

  function num(v) { if (v === '' || v == null) return null; var n = Number(v); return isFinite(n) ? n : null; }

  // 0 = ok, 1 = watch, 2 = danger, for one reading
  function metricLevel(k, v) {
    v = num(v); if (v == null) return 0;
    switch (k) {
      case 'sys': return v >= 180 || v <= 90 ? 2 : (v >= 160 || v <= 100 ? 1 : 0);
      case 'dia': return v >= 120 ? 2 : (v >= 100 || v <= 55 ? 1 : 0);
      case 'pulse': return v >= 130 || v <= 40 ? 2 : (v >= 110 || v <= 50 ? 1 : 0);
      case 'spo2': return v <= 91 ? 2 : (v <= 94 ? 1 : 0);
      case 'temp': return v >= 39.5 || v <= 35 ? 2 : (v >= 38 ? 1 : 0);
      case 'rr': return v >= 25 || v <= 8 ? 2 : (v >= 21 ? 1 : 0);
      case 'glucose': return v <= 3.9 || v >= 16.7 ? 2 : (v < 4.4 || v >= 10 ? 1 : 0);
      case 'pain': return v >= 8 ? 2 : (v >= 6 ? 1 : 0);
      default: return 0;
    }
  }
  var WORDS = { sys: 'systolic pressure', dia: 'diastolic pressure', pulse: 'pulse', spo2: 'oxygen level', temp: 'temperature', rr: 'breathing rate', glucose: 'blood sugar', pain: 'pain score' };

  // v: readings + flags[]; prev: earlier entries (newest first) used for weight change
  function assess(v, prev) {
    var level = 0, why = [];
    function up(l, t) { if (l > level) level = l; why.push((l === 2 ? 'DANGER: ' : 'Watch: ') + t); }
    METRICS.forEach(function (m) {
      var l = metricLevel(m.k, v[m.k]); if (!l || !WORDS[m.k]) return;
      var n = num(v[m.k]); up(l, WORDS[m.k] + ' ' + n + ' ' + m.unit);
    });
    (v.flags || []).forEach(function (id) { var f = FLAGS.filter(function (x) { return x.id === id; })[0]; if (f) up(f.danger ? 2 : 1, f.label.toLowerCase()); });
    var w = num(v.weight);
    if (w != null && prev && prev.length) {
      for (var i = 0; i < prev.length; i++) { var p = prev[i], pw = num(p.weight); if (pw == null) continue; if (v.at && p.at && v.at - p.at <= 3 * 86400000 && w - pw >= 2) up(1, 'weight up ' + (Math.round((w - pw) * 10) / 10) + ' kg in 3 days (check for fluid build-up)'); break; }
    }
    return { level: level === 2 ? 'danger' : (level === 1 ? 'watch' : 'ok'), reasons: why };
  }

  function glucoseToMmol(v, unit) { v = num(v); if (v == null) return null; return unit === 'mg' ? Math.round(v / 18 * 10) / 10 : v; }

  function fmtAt(ms) { var d = new Date(ms); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); }
  function ago(ms) { if (!ms) return 'No readings yet'; var m = Math.round((Date.now() - ms) / 60000); if (m < 2) return 'Just now'; if (m < 60) return m + ' min ago'; var h = Math.round(m / 60); if (h < 36) return h + ' h ago'; return Math.round(h / 24) + ' days ago'; }

  // "Patient or family (Patient or family)" reads badly: show the role only when it adds something.
  function who(e) {
    var n = String((e && e.byName) || '').trim(), r = String((e && e.byRole) || '').trim();
    if (!n || !r) return n || r || 'Care team';
    if (n.toLowerCase() === r.toLowerCase() || n.toLowerCase().indexOf(r.toLowerCase()) >= 0) return n;
    return n + ' (' + r + ')';
  }

  // ---------- health score (same look and bands as the patient app, built for a clinician) ----------
  // The patient app blends the latest blood pressure with medicine adherence. A clinician needs every sign, so this scores the
  // latest reading across all measures and ticked signs: no signs 95; Watch signs only 80 (less 6 per extra, floor 55);
  // any Danger sign 35 (less 5 per extra Danger sign and 2 per Watch sign, floor 10). Bands match the patient app.
  function scoreOf(e, older) {
    var a = assess(e, older), d = 0, w = 0, s;
    a.reasons.forEach(function (r) { if (r.indexOf('DANGER') === 0) d++; else w++; });
    if (d) s = Math.max(10, 35 - 5 * (d - 1) - 2 * w); else if (w) s = Math.max(55, 80 - 6 * (w - 1)); else s = 95;
    return { score: s, d: d, w: w, level: a.level, reasons: a.reasons };
  }
  function band(s) { return s >= 85 ? ['Excellent', '#34d399'] : (s >= 70 ? ['Good', '#60a5fa'] : (s >= 50 ? ['Fair', '#fbbf24'] : ['Needs Attention', '#f87171'])); }
  function healthScore(entries) {
    var real = (entries || []).filter(function (e) { return e.kind !== 'note'; }).sort(function (a, b) { return b.at - a.at; });
    if (!real.length) return null;
    var cur = scoreOf(real[0], real.slice(1)), prev = real[1] ? scoreOf(real[1], real.slice(2)) : null, bd = band(cur.score);
    return { score: cur.score, label: bd[0], color: bd[1], level: cur.level, d: cur.d, w: cur.w, reasons: cur.reasons, at: real[0].at, by: who(real[0]), kind: real[0].kind, delta: prev ? cur.score - prev.score : null };
  }

  // ---------- FHIR R4 export ----------
  // A self-contained collection Bundle an EMR can import: Organization, Patient, Condition, discharge note, an alert Flag, and every reading
  // as a coded Observation (LOINC, UCUM units, interpretation). Each entry has a fullUrl, no empty arrays, and every resource says
  // whether it was recorded by a clinician or reported by the patient or family.
  var LOINC = { pulse: ['8867-4', 'Heart rate', '/min'], spo2: ['59408-5', 'Oxygen saturation in Arterial blood by Pulse oximetry', '%'], temp: ['8310-5', 'Body temperature', 'Cel'], rr: ['9279-1', 'Respiratory rate', '/min'], glucose: ['15074-8', 'Glucose [Moles/volume] in Blood', 'mmol/L'], weight: ['29463-7', 'Body weight', 'kg'], pain: ['72514-3', 'Pain severity - 0-10 verbal numeric rating [Score] - Reported', '{score}'] };
  function uuid() {
    try { if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID(); } catch (e) { /* fall through */ }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  }
  function xml(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function interp(k, v) {
    var l = metricLevel(k, v); if (!l) return null;
    var low = (k === 'sys' && v <= 100) || (k === 'dia' && v <= 55) || (k === 'pulse' && v <= 50) || k === 'spo2' || (k === 'temp' && v <= 35) || (k === 'rr' && v <= 8) || (k === 'glucose' && v < 4.4);
    var code = low ? 'L' : 'H'; if (l === 2) code += code;
    return [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation', code: code, display: { H: 'High', HH: 'Critical high', L: 'Low', LL: 'Critical low' }[code] }] }];
  }
  function fhirBundle(ep, entries) {
    var now = new Date().toISOString(), list = (entries || []).slice().sort(function (a, b) { return a.at - b.at; }), bundle = { resourceType: 'Bundle', id: uuid(), meta: { lastUpdated: now }, type: 'collection', timestamp: now, entry: [] };
    function add(res) { var id = uuid(); res.id = id; bundle.entry.push({ fullUrl: 'urn:uuid:' + id, resource: res }); return 'urn:uuid:' + id; }
    var orgRef = add({ resourceType: 'Organization', name: ep.orgName || 'Care provider' });
    var sex = String(ep.sex || '').toLowerCase(), real = list.filter(function (e) { return e.kind !== 'note'; }), latest = real[real.length - 1];
    var nar = '<div xmlns="http://www.w3.org/1999/xhtml"><p><b>' + xml(ep.patientName) + '</b>' + (ep.age ? ', ' + xml(ep.age) + ' years' : '') + (ep.sex ? ', ' + xml(ep.sex) : '') + '. Home care from ' + xml(ep.orgName) + (ep.condition ? ' for ' + xml(ep.condition) : '') + '.</p>' +
      (latest ? '<p>Latest reading ' + xml(new Date(latest.at).toISOString()) + ': ' + xml(METRICS.filter(function (m) { return num(latest[m.k]) != null; }).map(function (m) { return m.label + ' ' + latest[m.k] + ' ' + m.unit; }).join(', ') || 'signs only') + '. Level: ' + xml(latest.level || 'ok') + '.</p>' : '') + '</div>';
    var pRef = add({ resourceType: 'Patient', meta: { tag: [{ system: 'https://sentra-x.app/fhir/source', code: 'sentra-x-care', display: 'Sentra-X Care home monitoring' }] }, text: { status: 'generated', div: nar },
      identifier: [{ system: 'https://sentra-x.app/care-episode', value: String(ep.id || '') }], active: ep.status !== 'closed', name: [{ use: 'official', text: ep.patientName }],
      gender: sex === 'male' || sex === 'female' ? sex : 'unknown', telecom: ep.phone ? [{ system: 'phone', value: ep.phone, use: 'mobile' }] : undefined, address: ep.address ? [{ text: ep.address }] : undefined,
      extension: ep.age ? [{ url: 'https://sentra-x.app/fhir/StructureDefinition/age-years', valueInteger: Math.round(Number(ep.age)) }] : undefined, managingOrganization: { reference: orgRef, display: ep.orgName } });
    if (ep.condition) add({ resourceType: 'Condition', clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'active', display: 'Active' }] }, code: { text: ep.condition }, subject: { reference: pRef, display: ep.patientName } });
    if (ep.dischargeNote) add({ resourceType: 'Observation', status: 'final', code: { text: 'Discharge note (written at discharge, not the current condition)' }, subject: { reference: pRef }, effectiveDateTime: ep.dischargeDate || new Date(ep.at || Date.now()).toISOString().slice(0, 10), valueString: String(ep.dischargeNote).slice(0, 900) });
    if (ep.status !== 'closed' && (ep.alert === 'danger' || ep.alert === 'watch')) add({ resourceType: 'Flag', status: 'active', category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/flag-category', code: 'clinical', display: 'Clinical' }] }], code: { text: (ep.alert === 'danger' ? 'DANGER' : 'Watch') + ' signs on home care' + (ep.alertReason ? ': ' + ep.alertReason : '') }, subject: { reference: pRef, display: ep.patientName }, period: ep.lastVitalsAt ? { start: new Date(ep.lastVitalsAt).toISOString() } : undefined });
    list.forEach(function (e) {
      var when = new Date(e.at).toISOString(), selfRep = e.kind === 'self', perf = [{ display: who(e) }], tag = { system: 'https://sentra-x.app/fhir/source', code: selfRep ? 'patient-reported' : 'clinician-recorded', display: selfRep ? 'Reported by the patient or family' : 'Recorded by the care team' };
      function obs(code, display, extra, cat) { var o = { resourceType: 'Observation', meta: { tag: [tag] }, status: 'final', category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: cat || 'vital-signs', display: cat === 'laboratory' ? 'Laboratory' : 'Vital Signs' }] }], code: { coding: [{ system: 'http://loinc.org', code: code, display: display }], text: display }, subject: { reference: pRef, display: ep.patientName }, effectiveDateTime: when, performer: perf }; for (var k in extra) o[k] = extra[k]; add(o); }
      function q(v, unit, ucum) { return { value: num(v), unit: unit, system: 'http://unitsofmeasure.org', code: ucum }; }
      if (num(e.sys) != null && num(e.dia) != null) obs('85354-9', 'Blood pressure panel', { component: [
        { code: { coding: [{ system: 'http://loinc.org', code: '8480-6', display: 'Systolic blood pressure' }] }, valueQuantity: q(e.sys, 'mmHg', 'mm[Hg]'), interpretation: interp('sys', num(e.sys)) },
        { code: { coding: [{ system: 'http://loinc.org', code: '8462-4', display: 'Diastolic blood pressure' }] }, valueQuantity: q(e.dia, 'mmHg', 'mm[Hg]'), interpretation: interp('dia', num(e.dia)) }] });
      Object.keys(LOINC).forEach(function (k) { if (num(e[k]) != null) obs(LOINC[k][0], LOINC[k][1], { valueQuantity: q(e[k], LOINC[k][2], LOINC[k][2]), interpretation: interp(k, num(e[k])) }, k === 'glucose' ? 'laboratory' : 'vital-signs'); });
      var fl = (e.flags || []).map(function (id) { var f = FLAGS.filter(function (x) { return x.id === id; })[0]; return f ? f.label : id; });
      var lvl = e.kind !== 'note' && e.level && e.level !== 'ok' ? 'Sentra-X check: ' + e.level.toUpperCase() + (e.reasons && e.reasons.length ? ' (' + e.reasons.join('; ') + ')' : '') : '';
      var txt = [lvl, fl.length ? 'Signs ticked: ' + fl.join('; ') : '', e.note ? 'Note: ' + e.note : ''].filter(Boolean).join('. ');
      if (txt) add({ resourceType: 'Observation', meta: { tag: [tag] }, status: 'final', code: { text: 'Home care visit note, signs and alert level' }, subject: { reference: pRef, display: ep.patientName }, effectiveDateTime: when, performer: perf, valueString: txt.slice(0, 900) });
    });
    return bundle;
  }

  // A reassuring note ("good", "nothing serious") must never sit next to danger or watch readings: the screen would say two opposite things.
  // In that case the note is folded away behind a plain warning and the readings lead.
  var CALM_RE = /\b(good|well|fine|ok|okay|normal|stable|healthy|great|improving|better|nothing serious|not serious|nothing wrong|no problem|no issues?|all is well|all good)\b/i;
  function calm(t) { return CALM_RE.test(String(t || '')); }
  function noteHtml(text, level, esc) {
    if ((level === 'danger' || level === 'watch') && calm(text)) return '<details class="nfold"><summary style="cursor:pointer;color:#fcd34d">Note hidden: it does not match the ' + level + ' readings</summary>' + esc(text) + '</details>';
    return esc(text);
  }
  window.SXVitals = { calm: calm, noteHtml: noteHtml, who: who, healthScore: healthScore, METRICS: METRICS, FLAGS: FLAGS, metricLevel: metricLevel, assess: assess, glucoseToMmol: glucoseToMmol, fmtAt: fmtAt, ago: ago, fhirBundle: fhirBundle, num: num };
})();
