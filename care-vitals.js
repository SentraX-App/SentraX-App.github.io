/* care-vitals.js: shared by the Sentra-X care dashboard (care.html) and the patient's "My home care" page (mycare.html).
   - Turns a set of readings into OK / WATCH / DANGER with plain reasons.
   - Symptom flags nurses and families can tick.
   - Exports an episode as an HL7 FHIR R4 Bundle (Patient + Observations with LOINC codes) so a hospital can import it into its EMR / EHR.
   Blood pressure follows the WHO / ISH classification (Optimal, Normal, High-normal, Grade 1, 2 and 3 hypertension, isolated systolic
   hypertension, plus low blood pressure). Pulse, breathing rate, oxygen and the low end of blood pressure follow the NEWS2 bands used in
   hospitals. Blood sugar follows ADA / WHO limits, and fever and low temperature follow the usual adult definitions.
   The limits are adult defaults used as decision SUPPORT. They never replace the judgement of the nurse or doctor,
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

  // ---------- blood pressure: WHO / ISH classification ----------
  // Optimal <120 and <80 | Normal 120-129 and/or 80-84 | High-normal 130-139 and/or 85-89
  // Grade 1 140-159 and/or 90-99 | Grade 2 160-179 and/or 100-109 | Grade 3 >=180 and/or >=110
  // When the top and bottom numbers fall in different groups, the HIGHER group applies. Top >=140 with bottom <90 is isolated systolic hypertension.
  // Low blood pressure: NEWS2 treats a top number of 90 or less as a red sign and 91-100 as a warning; under 60 at the bottom is low.
  var BP_GROUPS = [
    { g: 0, label: 'Optimal', level: 0 }, { g: 1, label: 'Normal', level: 0 }, { g: 2, label: 'High-normal', level: 0 },
    { g: 3, label: 'Grade 1 hypertension', level: 1 }, { g: 4, label: 'Grade 2 hypertension', level: 1 }, { g: 5, label: 'Grade 3 (severe) hypertension', level: 2 }
  ];
  function bpGroup(sys, dia) {
    var gs = sys == null ? -1 : (sys >= 180 ? 5 : sys >= 160 ? 4 : sys >= 140 ? 3 : sys >= 130 ? 2 : sys >= 120 ? 1 : 0);
    var gd = dia == null ? -1 : (dia >= 110 ? 5 : dia >= 100 ? 4 : dia >= 90 ? 3 : dia >= 85 ? 2 : dia >= 80 ? 1 : 0);
    return Math.max(gs, gd);
  }
  // returns { level 0/1/2, label, who } or null when there is no pressure reading
  function bpClass(sys, dia) {
    sys = num(sys); dia = num(dia); if (sys == null && dia == null) return null;
    var lowS = sys != null && sys <= 90 ? 2 : (sys != null && sys <= 100 ? 1 : 0);
    var lowD = dia != null && dia <= 40 ? 2 : (dia != null && dia < 60 ? 1 : 0);
    var low = Math.max(lowS, lowD);
    if (low) return { level: low, label: low === 2 ? 'Very low blood pressure' : 'Low blood pressure', who: 'NEWS2 low blood pressure band', low: true };
    var g = bpGroup(sys, dia), grp = BP_GROUPS[g], label = grp.label;
    if (sys != null && dia != null && sys >= 140 && dia < 90) label = 'Isolated systolic hypertension (' + grp.label.replace(' hypertension', '') + ')';
    if (g <= 2 && sys != null && dia != null && sys <= dia) label = label + ' (check the numbers: top should be higher than bottom)';
    return { level: grp.level, label: label, who: 'WHO / ISH classification', low: false };
  }

  // 0 = ok, 1 = watch, 2 = danger, for one reading
  function metricLevel(k, v) {
    v = num(v); if (v == null) return 0;
    switch (k) {
      case 'sys': var a = bpClass(v, null); return a ? a.level : 0;
      case 'dia': var b = bpClass(null, v); return b ? b.level : 0;
      case 'pulse': return v >= 131 || v <= 40 ? 2 : (v >= 101 || v <= 50 ? 1 : 0);                 // NEWS2: 41-50 and 91-130 score; resting adult 60-100
      case 'spo2': return v <= 91 ? 2 : (v <= 94 ? 1 : 0);                                           // NEWS2 scale 1: 91 or less red; BTS target 94-98
      case 'temp': return v >= 39.5 || v < 35 ? 2 : (v >= 38 || v < 36 ? 1 : 0);                      // fever 38.0+, hypothermia under 35.0
      case 'rr': return v >= 25 || v <= 8 ? 2 : (v >= 21 || v <= 11 ? 1 : 0);                        // NEWS2: normal 12-20
      case 'glucose': return v < 3 || v >= 16.7 ? 2 : (v < 3.9 || v >= 11.1 ? 1 : 0);                // ADA: under 3.9 hypoglycaemia alert, under 3.0 serious; WHO: 11.1+ random = diabetes range; 16.7 = 300 mg/dL
      case 'pain': return v >= 8 ? 2 : (v >= 6 ? 1 : 0);
      default: return 0;
    }
  }
  // Plain-English name of the band a single reading falls in (shown under each tile).
  function metricLabel(k, v) {
    v = num(v); if (v == null) return '';
    switch (k) {
      case 'pulse': return v >= 131 ? 'Very fast' : v >= 101 ? 'Fast' : v <= 40 ? 'Very slow' : v <= 50 ? 'Slow' : 'Normal';
      case 'spo2': return v <= 91 ? 'Very low' : v <= 94 ? 'Low' : 'Normal';
      case 'temp': return v < 35 ? 'Hypothermia range' : v < 36 ? 'Low' : v >= 39.5 ? 'High fever' : v >= 38 ? 'Fever' : 'Normal';
      case 'rr': return v >= 25 ? 'Very fast' : v >= 21 ? 'Fast' : v <= 8 ? 'Very slow' : v <= 11 ? 'Slow' : 'Normal';
      case 'glucose': return v < 3 ? 'Very low' : v < 3.9 ? 'Low' : v >= 16.7 ? 'Very high' : v >= 11.1 ? 'High' : 'In range';
      case 'pain': return v >= 8 ? 'Severe' : v >= 6 ? 'Moderate to severe' : 'Mild or none';
      default: return '';
    }
  }
  var WORDS = { pulse: 'pulse', spo2: 'oxygen level', temp: 'temperature', rr: 'breathing rate', glucose: 'blood sugar', pain: 'pain score' };

  // v: readings + flags[]; prev: earlier entries (newest first) used for weight change
  function assess(v, prev) {
    var level = 0, why = [];
    function up(l, t) { if (l > level) level = l; why.push((l === 2 ? 'DANGER: ' : 'Watch: ') + t); }
    var bp = bpClass(v.sys, v.dia);
    if (bp && bp.level) up(bp.level, 'blood pressure ' + (num(v.sys) != null ? v.sys : '?') + '/' + (num(v.dia) != null ? v.dia : '?') + ' mmHg: ' + bp.label);
    METRICS.forEach(function (m) {
      if (!WORDS[m.k]) return;
      var l = metricLevel(m.k, v[m.k]); if (!l) return;
      var n = num(v[m.k]); up(l, WORDS[m.k] + ' ' + n + ' ' + m.unit + ' (' + metricLabel(m.k, n).toLowerCase() + ')');
    });
    (v.flags || []).forEach(function (id) { var f = FLAGS.filter(function (x) { return x.id === id; })[0]; if (f) up(f.danger ? 2 : 1, f.label.toLowerCase()); });
    var w = num(v.weight);
    if (w != null && prev && prev.length) {
      for (var i = 0; i < prev.length; i++) { var p = prev[i], pw = num(p.weight); if (pw == null) continue; if (v.at && p.at && v.at - p.at <= 3 * 86400000 && w - pw >= 2) up(1, 'weight up ' + (Math.round((w - pw) * 10) / 10) + ' kg in 3 days (check for fluid build-up)'); break; }
    }
    return { level: level === 2 ? 'danger' : (level === 1 ? 'watch' : 'ok'), reasons: why };
  }

  // Readings saved earlier carry the level worked out by the rules of that day. Every screen re-works the level from the raw numbers,
  // so what a clinician sees always follows today's rules and can never disagree with the numbers beside it.
  // entries: any order. Returns the same objects (level and reasons refreshed), newest first.
  function reassess(entries) {
    var list = (entries || []).slice().sort(function (a, b) { return b.at - a.at; });
    var real = list.filter(function (e) { return e.kind !== 'note'; });
    real.forEach(function (e, i) { var a = assess(e, real.slice(i + 1)); e.level = a.level; e.reasons = a.reasons.slice(0, 14); });
    list.forEach(function (e) { if (e.kind === 'note') { e.level = 'ok'; e.reasons = []; } });
    return list;
  }
  var RK = { ok: 0, watch: 1, danger: 2 };
  // The reading that is behind the current alert: the worst reading since the last clinician visit or "Mark reviewed".
  // A nurse or doctor visit is authoritative (what they measured replaces anything older). Patient or family readings can raise the alert, never lower it.
  // Returns the entry (already reassessed) or null when everything is clear.
  function heldAlert(ep, entries) {
    var list = (entries || []).filter(function (e) { return e.kind !== 'note'; }).sort(function (a, b) { return b.at - a.at; }), held = null, rev = (ep && ep.reviewedAt) || 0;
    for (var i = 0; i < list.length; i++) {
      var e = list[i]; if (e.at <= rev) break;
      if (e.level !== 'ok' && (!held || RK[e.level] > RK[held.level])) held = e;
      if (e.kind === 'visit') break;
    }
    return held;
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
    v = num(v); var l = metricLevel(k, v); if (!l) return null;
    var low = (k === 'sys' && v <= 100) || (k === 'dia' && v < 60) || (k === 'pulse' && v <= 50) || k === 'spo2' || (k === 'temp' && v < 36) || (k === 'rr' && v <= 11) || (k === 'glucose' && v < 3.9);
    var code = low ? 'L' : 'H'; if (l === 2) code += code;
    return [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation', code: code, display: { H: 'High', HH: 'Critical high', L: 'Low', LL: 'Critical low' }[code] }] }];
  }
  function withInterp(o, k, v) { var i = interp(k, v); if (i) o.interpretation = i; return o; }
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
      function obs(code, display, extra, cat) { var isBp = cat === 'bp'; if (isBp) cat = 'vital-signs'; var o = { resourceType: 'Observation', meta: { tag: [tag] }, status: 'final', category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: cat || 'vital-signs', display: cat === 'laboratory' ? 'Laboratory' : 'Vital Signs' }] }], code: { coding: [{ system: 'http://loinc.org', code: code, display: display }], text: display }, subject: { reference: pRef, display: ep.patientName }, effectiveDateTime: when, performer: perf }; for (var k in extra) o[k] = extra[k];
        if (isBp) { var bc = bpClass(e.sys, e.dia); if (bc) { o.note = [{ text: 'Classification: ' + bc.label + ' (' + bc.who + ')' }]; if (bc.level) { var lowbp = bc.low; var cd = (lowbp ? 'L' : 'H') + (bc.level === 2 ? (lowbp ? 'L' : 'H') : ''); o.interpretation = [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation', code: cd, display: { H: 'High', HH: 'Critical high', L: 'Low', LL: 'Critical low' }[cd] }], text: bc.label }]; } } }
        add(o); }
      function q(v, unit, ucum) { return { value: num(v), unit: unit, system: 'http://unitsofmeasure.org', code: ucum }; }
      if (num(e.sys) != null && num(e.dia) != null) obs('85354-9', 'Blood pressure panel', { component: [
        { code: { coding: [{ system: 'http://loinc.org', code: '8480-6', display: 'Systolic blood pressure' }] }, valueQuantity: q(e.sys, 'mmHg', 'mm[Hg]') },
        { code: { coding: [{ system: 'http://loinc.org', code: '8462-4', display: 'Diastolic blood pressure' }] }, valueQuantity: q(e.dia, 'mmHg', 'mm[Hg]') }] }, 'bp');
      Object.keys(LOINC).forEach(function (k) { if (num(e[k]) != null) obs(LOINC[k][0], LOINC[k][1], withInterp({ valueQuantity: q(e[k], LOINC[k][2], LOINC[k][2]) }, k, e[k]), k === 'glucose' ? 'laboratory' : 'vital-signs'); });
      var fl = (e.flags || []).map(function (id) { var f = FLAGS.filter(function (x) { return x.id === id; })[0]; return f ? f.label : id; });
      var lvl = e.kind !== 'note' && e.level && e.level !== 'ok' ? 'Sentra-X check: ' + e.level.toUpperCase() + (e.reasons && e.reasons.length ? ' (' + e.reasons.join('; ') + ')' : '') : '';
      var txt = [lvl, fl.length ? 'Signs ticked: ' + fl.join('; ') : '', e.note ? 'Note: ' + e.note : ''].filter(Boolean).join('. ');
      if (txt) add({ resourceType: 'Observation', meta: { tag: [tag] }, status: 'final', code: { text: 'Home care visit note, signs and alert level' }, subject: { reference: pRef, display: ep.patientName }, effectiveDateTime: when, performer: perf, valueString: txt.slice(0, 900) });
    });
    return bundle;
  }

  // A reassuring note ("good", "nothing serious") must never sit next to danger or watch readings: the screen would say two opposite things.
  // In that case the note is folded away behind a plain warning and the readings lead.
  var CALM_RE = /\b(good|well|fine|ok|okay|alright|all right|normal|stable|healthy|great|improving|improved|better|recovering|recovered|comfortable|satisfactory|no complaints?|nothing serious|not serious|nothing wrong|no problems?|no issues?|all is well|all good|doing well|feeling well)\b/i;
  function calm(t) { return CALM_RE.test(String(t || '')); }
  function noteHtml(text, level, esc) {
    if ((level === 'danger' || level === 'watch') && calm(text)) return '<div class="nwarn">\u26A0 This note says all is well, but the readings are in the ' + level + ' range. Go by the readings.</div><details class="nfold"><summary>Show the note as written</summary>' + esc(text) + '</details>';
    return esc(text);
  }

  // ---------- a plain-text PDF that works on every phone ----------
  // Printing the page from a phone browser can give an empty file. This builds the PDF itself (Helvetica text, A4, as many pages as needed)
  // so the download always has the readings in it. lines: [{ t: text, size, bold, color: [r,g,b] 0..1, gap }]
  function pdfSafe(t) {
    var map = { '\u00B0': '\\260', '\u00B7': '\\267', '\u2022': '\\267', '\u00E9': '\\351', '\u00E8': '\\350', '\u00E1': '\\341', '\u00F1': '\\361', '\u00FC': '\\374', '\u00F6': '\\366' };
    t = String(t == null ? '' : t).replace(/\u2192/g, '->').replace(/[\u2013\u2014]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\u2265/g, '>=').replace(/\u2264/g, '<=').replace(/\u26A0\uFE0F?/g, '!').replace(/[\r\n\t]+/g, ' ');
    var out = '';
    for (var i = 0; i < t.length; i++) { var c = t.charAt(i); if (c === '\\' || c === '(' || c === ')') out += '\\' + c; else if (map[c]) out += map[c]; else if (t.charCodeAt(i) < 32 || t.charCodeAt(i) > 126) out += '?'; else out += c; }
    return out;
  }
  function pdfWidth(t, size, bold) { return String(t).replace(/\\[0-7]{3}/g, '?').replace(/\\(.)/g, '$1').length * size * (bold ? 0.56 : 0.52); }
  function pdfWrap(t, size, bold, maxW) {
    var words = String(t == null ? '' : t).split(/\s+/).filter(Boolean), lines = [], cur = '';
    words.forEach(function (w) { var nx = cur ? cur + ' ' + w : w; if (pdfWidth(nx, size, bold) > maxW && cur) { lines.push(cur); cur = w; } else cur = nx; });
    if (cur) lines.push(cur); return lines.length ? lines : [''];
  }
  function makePdf(items, footer) {
    var W = 595, H = 842, M = 42, maxW = W - 2 * M, pages = [[]], y = H - M, cur = pages[0];
    function np() { cur = []; pages.push(cur); y = H - M; }
    items.forEach(function (it) {
      var size = it.size || 10, lead = size * 1.38, bold = !!it.bold, col = it.color || [0.1, 0.12, 0.16], indent = it.indent || 0;
      if (it.rule) { if (y - 10 < M + 24) np(); cur.push('0.8 0.83 0.88 RG 0.6 w ' + M + ' ' + (y - 4).toFixed(1) + ' m ' + (W - M) + ' ' + (y - 4).toFixed(1) + ' l S'); y -= 12; return; }
      if (it.gap) { y -= it.gap; return; }
      pdfWrap(it.t, size, bold, maxW - indent).forEach(function (ln) {
        if (y - lead < M + 24) np();
        y -= lead; cur.push('BT /' + (bold ? 'F2' : 'F1') + ' ' + size + ' Tf ' + col.join(' ') + ' rg ' + (M + indent) + ' ' + y.toFixed(1) + ' Td (' + pdfSafe(ln) + ') Tj ET');
      });
    });
    var objs = [], n = pages.length;
    // 1 catalog, 2 pages, 3 F1, 4 F2, then per page: page object + content object
    objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    var kids = []; for (var i = 0; i < n; i++) kids.push((5 + i * 2) + ' 0 R');
    objs[2] = '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + n + ' >>';
    objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    pages.forEach(function (ops, i) {
      var f = 'BT /F1 8 Tf 0.45 0.5 0.56 rg ' + M + ' 24 Td (' + pdfSafe((footer || '') + '   Page ' + (i + 1) + ' of ' + n) + ') Tj ET', body = ops.join('\n') + '\n' + f;
      objs[5 + i * 2] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + (6 + i * 2) + ' 0 R >>';
      objs[6 + i * 2] = '<< /Length ' + body.length + ' >>\nstream\n' + body + '\nendstream';
    });
    var out = '%PDF-1.4\n', offs = [];
    for (var k = 1; k < objs.length; k++) { offs[k] = out.length; out += k + ' 0 obj\n' + objs[k] + '\nendobj\n'; }
    var xr = out.length; out += 'xref\n0 ' + objs.length + '\n0000000000 65535 f \n';
    for (var j = 1; j < objs.length; j++) out += ('0000000000' + offs[j]).slice(-10) + ' 00000 n \n';
    out += 'trailer\n<< /Size ' + objs.length + ' /Root 1 0 R >>\nstartxref\n' + xr + '\n%%EOF';
    var bytes = new Uint8Array(out.length); for (var b = 0; b < out.length; b++) bytes[b] = out.charCodeAt(b) & 255;
    return new Blob([bytes], { type: 'application/pdf' });
  }

  // The content of the PDF / printed summary: patient, today's alert, latest readings with their bands, then the full visit history.
  function reportItems(ep, entries, held, orgLabel) {
    var list = reassess((entries || []).slice()), real = list.filter(function (e) { return e.kind !== 'note'; }), last = real[0], it = [];
    var LC = { ok: [0.06, 0.55, 0.35], watch: [0.75, 0.45, 0.02], danger: [0.8, 0.1, 0.1] };
    it.push({ t: 'Sentra-X Care: patient summary', size: 18, bold: true, color: [0.08, 0.2, 0.5] });
    it.push({ t: 'Generated ' + new Date().toLocaleString('en-GB') + (orgLabel ? ' by ' + orgLabel : ''), size: 9, color: [0.4, 0.45, 0.5] }); it.push({ rule: 1 });
    it.push({ t: ep.patientName || 'Patient', size: 15, bold: true });
    it.push({ t: [ep.age ? ep.age + ' years' : '', ep.sex, ep.condition].filter(Boolean).join('  |  ') || 'Home care', size: 10 });
    it.push({ t: (ep.dischargeDate ? 'Discharged ' + ep.dischargeDate + ' from ' : 'Home care from ') + (ep.orgName || ''), size: 10 });
    if (ep.phone || ep.address) it.push({ t: [ep.phone, ep.address].filter(Boolean).join('  |  '), size: 10 });
    it.push({ gap: 4 });
    var cur = held ? held.level : (last ? last.level : 'ok');
    it.push({ t: 'Current status: ' + (ep.status === 'closed' ? 'home care ended' : (held ? held.level.toUpperCase() : 'No Watch or Danger signs')), size: 12, bold: true, color: LC[held ? held.level : 'ok'] });
    if (held) { it.push({ t: 'From the reading of ' + fmtAt(held.at) + ' (' + ago(held.at) + ')', size: 9.5 }); held.reasons.forEach(function (r) { it.push({ t: '- ' + r, size: 10, indent: 8, color: LC[r.indexOf('DANGER') === 0 ? 'danger' : 'watch'] }); }); }
    it.push({ gap: 6 });
    if (last) {
      it.push({ t: 'Latest reading: ' + fmtAt(last.at) + ' by ' + who(last) + (last.kind === 'self' ? ' (sent from the patient app)' : ''), size: 11, bold: true });
      var bp = bpClass(last.sys, last.dia);
      if (bp) it.push({ t: 'Blood pressure ' + (num(last.sys) != null ? last.sys : '?') + '/' + (num(last.dia) != null ? last.dia : '?') + ' mmHg: ' + bp.label + ' (' + bp.who + ')', size: 10, indent: 8, color: LC[['ok', 'watch', 'danger'][bp.level]] });
      METRICS.forEach(function (m) { if (m.k === 'sys' || m.k === 'dia' || num(last[m.k]) == null) return; var lb = metricLabel(m.k, last[m.k]); it.push({ t: m.label + ' ' + last[m.k] + ' ' + m.unit + (lb ? ': ' + lb : ''), size: 10, indent: 8, color: LC[['ok', 'watch', 'danger'][metricLevel(m.k, last[m.k])]] }); });
      if ((last.flags || []).length) it.push({ t: 'Signs ticked: ' + last.flags.map(function (id) { var f = FLAGS.filter(function (x) { return x.id === id; })[0]; return f ? f.label : id; }).join('; '), size: 10, indent: 8 });
      if (last.note) it.push({ t: 'Note (not a clinical assessment): ' + last.note + (last.level !== 'ok' && calm(last.note) ? '  [Go by the readings: they are in the ' + last.level + ' range.]' : ''), size: 10, indent: 8 });
    } else it.push({ t: 'No readings recorded yet.', size: 10 });
    if (ep.dischargeNote) { it.push({ gap: 6 }); it.push({ t: 'Written at discharge' + (ep.dischargeDate ? ' (' + ep.dischargeDate + ')' : '') + ', not the current condition:', size: 9.5, bold: true }); it.push({ t: ep.dischargeNote, size: 10, indent: 8 }); }
    it.push({ gap: 4 }); it.push({ rule: 1 });
    it.push({ t: 'Visit history (' + list.length + ', newest first)', size: 12, bold: true });
    list.forEach(function (e) {
      var parts = []; METRICS.forEach(function (m) { if (m.k === 'dia' || num(e[m.k]) == null) return; parts.push(m.k === 'sys' ? 'BP ' + e.sys + '/' + (num(e.dia) != null ? e.dia : '?') : m.label.replace(/ \(.*\)/, '') + ' ' + e[m.k]); });
      it.push({ gap: 3 }); it.push({ t: fmtAt(e.at) + '  |  ' + who(e) + (e.kind === 'self' ? ' (patient app)' : e.kind === 'note' ? ' (note)' : '') + (e.kind !== 'note' ? '  |  ' + e.level.toUpperCase() : ''), size: 10, bold: true, color: e.kind === 'note' ? [0.3, 0.35, 0.4] : LC[e.level] });
      if (parts.length) it.push({ t: parts.join('  |  '), size: 9.5, indent: 8 });
      if (e.kind !== 'note' && e.level !== 'ok') (e.reasons || []).forEach(function (r) { it.push({ t: '- ' + r, size: 9, indent: 8, color: [0.35, 0.3, 0.3] }); });
      if ((e.flags || []).length) it.push({ t: 'Signs: ' + e.flags.map(function (id) { var f = FLAGS.filter(function (x) { return x.id === id; })[0]; return f ? f.label : id; }).join('; '), size: 9, indent: 8 });
      if (e.note) it.push({ t: 'Note: ' + e.note + (e.kind !== 'note' && e.level !== 'ok' && calm(e.note) ? '  [Go by the readings]' : ''), size: 9, indent: 8 });
    });
    it.push({ gap: 8 }); it.push({ rule: 1 });
    it.push({ t: 'Blood pressure: WHO / ISH classification. Pulse, breathing, oxygen: NEWS2 bands. Blood sugar: ADA / WHO limits. Adult defaults for decision support only; they never replace clinical judgement or an emergency call.', size: 8.5, color: [0.4, 0.45, 0.5] });
    return it;
  }

  window.SXVitals = { calm: calm, noteHtml: noteHtml, who: who, healthScore: healthScore, METRICS: METRICS, FLAGS: FLAGS, metricLevel: metricLevel, metricLabel: metricLabel, bpClass: bpClass, assess: assess, reassess: reassess, heldAlert: heldAlert, glucoseToMmol: glucoseToMmol, fmtAt: fmtAt, ago: ago, fhirBundle: fhirBundle, makePdf: makePdf, reportItems: reportItems, num: num };
})();
