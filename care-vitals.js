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

  // ---------- FHIR R4 export ----------
  var LOINC = { pulse: ['8867-4', 'Heart rate', '/min'], spo2: ['59408-5', 'Oxygen saturation in Arterial blood by Pulse oximetry', '%'], temp: ['8310-5', 'Body temperature', 'Cel'], rr: ['9279-1', 'Respiratory rate', '/min'], glucose: ['15074-8', 'Glucose [Moles/volume] in Blood', 'mmol/L'], weight: ['29463-7', 'Body weight', 'kg'], pain: ['72514-3', 'Pain severity - 0-10 verbal numeric rating [Score] - Reported', '{score}'] };
  function fhirBundle(ep, entries) {
    var pid = 'sx-' + ep.id, bundle = { resourceType: 'Bundle', type: 'collection', timestamp: new Date().toISOString(), entry: [] };
    var sexMap = { male: 'male', female: 'female' };
    bundle.entry.push({ fullUrl: 'urn:uuid:' + pid, resource: { resourceType: 'Patient', id: pid, name: [{ text: ep.patientName }], gender: sexMap[String(ep.sex || '').toLowerCase()] || 'unknown', telecom: ep.phone ? [{ system: 'phone', value: ep.phone }] : [], managingOrganization: { display: ep.orgName } } });
    (entries || []).slice().sort(function (a, b) { return a.at - b.at; }).forEach(function (e, i) {
      var when = new Date(e.at).toISOString(), by = { display: (e.byName || 'Care team') + (e.byRole ? ' (' + e.byRole + ')' : '') };
      function obs(id, code, display, comp) { var o = { resourceType: 'Observation', id: pid + '-' + i + '-' + id, status: 'final', category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'vital-signs' }] }], code: { coding: [{ system: 'http://loinc.org', code: code, display: display }] }, subject: { reference: 'urn:uuid:' + pid }, effectiveDateTime: when, performer: [by] }; for (var k in comp) o[k] = comp[k]; bundle.entry.push({ resource: o }); }
      if (num(e.sys) != null && num(e.dia) != null) obs('bp', '85354-9', 'Blood pressure panel', { component: [{ code: { coding: [{ system: 'http://loinc.org', code: '8480-6', display: 'Systolic blood pressure' }] }, valueQuantity: { value: num(e.sys), unit: 'mmHg', system: 'http://unitsofmeasure.org', code: 'mm[Hg]' } }, { code: { coding: [{ system: 'http://loinc.org', code: '8462-4', display: 'Diastolic blood pressure' }] }, valueQuantity: { value: num(e.dia), unit: 'mmHg', system: 'http://unitsofmeasure.org', code: 'mm[Hg]' } }] });
      Object.keys(LOINC).forEach(function (k) { if (num(e[k]) != null) obs(k, LOINC[k][0], LOINC[k][1], { valueQuantity: { value: num(e[k]), unit: LOINC[k][2], system: 'http://unitsofmeasure.org', code: LOINC[k][2] } }); });
      if (e.note || (e.flags && e.flags.length)) bundle.entry.push({ resource: { resourceType: 'Observation', id: pid + '-' + i + '-note', status: 'final', code: { text: 'Home care visit note' }, subject: { reference: 'urn:uuid:' + pid }, effectiveDateTime: when, performer: [by], valueString: ((e.flags || []).map(function (id) { var f = FLAGS.filter(function (x) { return x.id === id; })[0]; return f ? f.label : id; }).join('; ') + (e.note ? (e.flags && e.flags.length ? '. ' : '') + e.note : '')).slice(0, 900) } });
    });
    return bundle;
  }

  window.SXVitals = { METRICS: METRICS, FLAGS: FLAGS, metricLevel: metricLevel, assess: assess, glucoseToMmol: glucoseToMmol, fmtAt: fmtAt, ago: ago, fhirBundle: fhirBundle, num: num };
})();
