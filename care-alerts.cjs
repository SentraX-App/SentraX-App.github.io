/* care-alerts.cjs: automatic danger-sign alerts for Sentra-X Care.
   Runs on a schedule (see .github/workflows/care-alerts.yml) with the same secrets the old alert checker used.
   Who gets alerted: ONLY the care team of that one patient. That is the assigned doctor (email and, if given, phone) and, if no doctor is
   assigned or the alert is still unreviewed after an hour, the organisation's registered contact person. Never pharmacies, labs, HMOs,
   billing staff or other organisations.
   What is sent: the patient's first name and last initial, the main danger reasons, and a link. No address, phone or diagnosis.
   Each danger reading alerts once, plus one reminder if nobody has marked it reviewed after an hour. A reviewed reading never alerts.
   This is in addition to the instant alert inside the care dashboard, which needs no server. */
'use strict';

const HOUR = 3600000;
const DASHBOARD_URL = process.env.CARE_DASHBOARD_URL || 'https://care.sentra-x.app';

// Pure decision: should this episode alert now, and is it the first alert or the one-hour reminder?
function decide(ep, now) {
  if (!ep || ep.status !== 'active' || ep.alert !== 'danger' || !ep.lastVitalsAt) return { send: false, why: 'not a live danger sign' };
  if (ep.reviewedAt && ep.reviewedAt >= ep.lastVitalsAt) return { send: false, why: 'already reviewed' };
  const age = now - ep.lastVitalsAt;
  if (age > 24 * HOUR) return { send: false, why: 'too old to be useful' };
  if (ep.alertSentFor !== ep.lastVitalsAt) return { send: true, kind: 'new' };
  if (ep.escalatedFor !== ep.lastVitalsAt && age >= HOUR) return { send: true, kind: 'reminder' };
  return { send: false, why: 'already alerted' };
}

// A danger reading the patient shared from their app, shaped like an episode so the same rules apply. A later visit or review clears it.
function selfView(ep) {
  return Object.assign({}, ep, { alert: 'danger', lastVitalsAt: ep.selfDangerAt, reviewedAt: Math.max(ep.reviewedAt || 0, ep.lastVitalsAt || 0),
    alertSentFor: ep.selfAlertSentFor, escalatedFor: ep.selfEscalatedFor, alertReason: 'patient app reading, ' + String(ep.selfDangerText || '').replace(/DANGER: /g, '') });
}

function shortName(full) {
  const p = String(full || 'Patient').trim().split(/\s+/).filter(Boolean);
  if (p.length < 2) return p[0] || 'Patient';
  const first = p[0].replace(/^(mr|mrs|ms|miss|dr|chief|alhaji|alhaja)\.?$/i, '') ? p[0] : (p[1] || p[0]);
  return first + ' ' + p[p.length - 1].charAt(0).toUpperCase() + '.';
}

function buildMessage(ep, kind) {
  const why = String(ep.alertReason || 'danger signs').split(';').slice(0, 2).map(function (s) { return s.replace(/^\s*(DANGER|Watch):\s*/i, '').trim(); }).filter(Boolean).join('; ');
  return (kind === 'reminder' ? 'REMINDER, not yet reviewed: ' : '') + 'Sentra-X Care: DANGER signs for ' + shortName(ep.patientName) + (ep.age ? ' (' + ep.age + 'y)' : '') + ': ' + why + '. Please review: ' + DASHBOARD_URL + ' . If the patient is very unwell, call emergency services.';
}

// Who to tell, with no duplicates
function recipients(ep, org, kind) {
  const out = [], seenE = {}, seenP = {};
  function add(email, phone, who) {
    email = String(email || '').trim().toLowerCase(); phone = String(phone || '').replace(/[^0-9+]/g, '');
    if (email && !seenE[email]) { seenE[email] = 1; out.push({ email: email, who: who }); }
    if (phone.length >= 7 && !seenP[phone]) { seenP[phone] = 1; out.push({ phone: phone, who: who }); }
  }
  add(ep.doctorEmail, ep.doctorPhone, 'doctor');
  if ((!ep.doctorEmail && !ep.doctorPhone) || kind === 'reminder') add(org && org.contactEmail, org && org.phone, 'organisation contact');
  return out;
}

async function main() {
  const admin = require('firebase-admin');
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  const db = admin.firestore();
  const EMAILJS_SERVICE_ID = process.env.EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID = process.env.CARE_EMAILJS_TEMPLATE_ID || process.env.EMAILJS_TEMPLATE_ID;
  const EMAILJS_PUBLIC_KEY = process.env.EMAILJS_PUBLIC_KEY, EMAILJS_PRIVATE_KEY = process.env.EMAILJS_PRIVATE_KEY;
  const TERMII_API_KEY = process.env.TERMII_API_KEY, TERMII_SENDER_ID = process.env.TERMII_SENDER_ID;

  async function sendEmail(to, ep, message) {
    if (!EMAILJS_SERVICE_ID || !EMAILJS_TEMPLATE_ID) return false;
    try {
      const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ service_id: EMAILJS_SERVICE_ID, template_id: EMAILJS_TEMPLATE_ID, user_id: EMAILJS_PUBLIC_KEY, accessToken: EMAILJS_PRIVATE_KEY,
          template_params: { to_email: to, patient_name: shortName(ep.patientName), caregiver_name: 'Doctor', alert_message: message } }) });
      return res.ok;
    } catch (e) { console.error('email failed', e.message); return false; }
  }
  async function sendSms(phone, message) {
    if (!TERMII_API_KEY) return false;
    let d = phone.replace(/[^0-9]/g, ''); if (d.startsWith('0')) d = '234' + d.slice(1); if (!d.startsWith('234')) d = '234' + d;
    try {
      const res = await fetch('https://api.ng.termii.com/api/sms/send', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: TERMII_API_KEY, to: d, from: TERMII_SENDER_ID || 'Termii', sms: message, type: 'plain', channel: 'dnd' }) });
      return res.ok;
    } catch (e) { console.error('sms failed', e.message); return false; }
  }

  const now = Date.now(), snap = await db.collection('careEpisodes').where('alert', '==', 'danger').get();
  const selfSnap = await db.collection('careEpisodes').where('selfDangerAt', '>', now - 24 * HOUR).get();
  const jobs = snap.docs.map(function (doc) { return { doc: doc, ep: doc.data(), self: false }; })
    .concat(selfSnap.docs.map(function (doc) { return { doc: doc, ep: selfView(doc.data()), self: true }; }));
  let sent = 0;
  for (const { doc, ep, self } of jobs) {
    const d = decide(ep, now);
    if (!d.send) continue;
    let org = null; try { const o = await db.collection('partnerOrgs').doc(ep.orgId).get(); org = o.exists ? o.data() : null; } catch (e) { /* no org contact */ }
    const to = recipients(ep, org, d.kind), msg = buildMessage(ep, d.kind);
    let ok = false;
    for (const r of to) { const r1 = r.email ? await sendEmail(r.email, ep, msg) : await sendSms(r.phone, msg); ok = ok || r1; }
    console.log('episode', doc.id, d.kind, 'recipients', to.length, ok ? 'sent' : 'NOT sent (will retry)');
    if (ok) { const u = { lastAlertAt: now }; u[d.kind === 'new' ? (self ? 'selfAlertSentFor' : 'alertSentFor') : (self ? 'selfEscalatedFor' : 'escalatedFor')] = ep.lastVitalsAt; await doc.ref.update(u); sent++; }
  }
  console.log('Care alerts done. Alerted', sent, 'of', jobs.length, 'danger signs.');
}

module.exports = { selfView, decide, shortName, buildMessage, recipients };
if (require.main === module) main().then(function () { process.exit(0); }).catch(function (e) { console.error(e); process.exit(1); });
