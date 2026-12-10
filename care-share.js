/* care-share.js: lets a patient share the readings they already log in the app with a linked home-care team.
   Off until the patient turns it on. Stored at careEpisodes/{eid}/shared/{uid}; deleting that document stops sharing. */
(function () {
  'use strict';
  var MAX = 60;
  function num(v) { var n = Number(v); return v === '' || v == null || !isFinite(n) ? null : n; }
  function rows(vitals) {
    return (Array.isArray(vitals) ? vitals : []).map(function (v) {
      var r = { at: Date.parse(v.dateISO || v.date) || 0 };
      [['sys', 'sys'], ['dia', 'dia'], ['pulse', 'hr'], ['weight', 'weight']].forEach(function (k) { var n = num(v[k[1]]); if (n != null) r[k[0]] = n; });
      return r;
    }).filter(function (r) { return r.at; }).sort(function (a, b) { return b.at - a.at; }).slice(0, MAX);
  }
  function ref(db, eid, uid) { return db.collection('careEpisodes').doc(eid).collection('shared').doc(uid); }
  // A danger-level reading from the last 24 hours raises a patient-reported alert for the care team. It never lowers or replaces a clinician's alert.
  function raise(db, eid, list) {
    var V = window.SXVitals, now = Date.now(), why = '';
    var hit = V && list.filter(function (r) { var a = V.assess(r, []); if (now - r.at > 86400000 || a.level !== 'danger') return false; why = why || a.reasons.join('; '); return true; })[0];
    if (!hit) return null;
    return db.collection('careEpisodes').doc(eid).update({ selfDangerAt: hit.at, selfDangerText: why.slice(0, 200) }).catch(function () { /* already raised */ });
  }
  function write(db, eid, uid, vitals) { var list = rows(vitals); return ref(db, eid, uid).set({ uid: uid, readings: list, updatedAt: Date.now() }).then(function () { return raise(db, eid, list); }); }
  function mine(db, uid) { return db.collection('users').doc(uid).get().then(function (d) { return (d.exists && d.data().vitals) || []; }); }
  // Catch up readings saved while offline: on app open and when the connection returns.
  function catchUp() {
    var fb = window.firebase; if (!fb || !fb.apps || !fb.apps.length) return;
    var u = fb.auth().currentUser, db = fb.firestore();
    if (u) mine(db, u.uid).then(function (v) { return window.SXShare.push(db, u.uid, v); }).catch(function () {});
  }
  if (window.addEventListener) {
    window.addEventListener('online', catchUp);
    window.addEventListener('load', function () { var fb = window.firebase; if (fb && fb.apps && fb.apps.length) fb.auth().onAuthStateChanged(function (u) { if (u) catchUp(); }); });
  }
  window.SXShare = {
    rows: rows,
    get: function (db, eid, uid) { return ref(db, eid, uid).get().then(function (d) { return d.exists ? d.data() : null; }); },
    on: function (db, eid, uid) { return mine(db, uid).then(function (v) { return write(db, eid, uid, v); }); },
    off: function (db, eid, uid) { return ref(db, eid, uid).delete(); },
    // Called after the app saves readings: refreshes only the teams where sharing is already on.
    push: function (db, uid, vitals) {
      return db.collection('careLinks').where('uid', '==', uid).get().then(function (s) {
        return Promise.all(s.docs.filter(function (d) { return d.data().status === 'approved'; }).map(function (d) {
          var eid = d.data().eid;
          return ref(db, eid, uid).get().then(function (x) { return x.exists ? write(db, eid, uid, vitals) : null; }).catch(function () { /* ended care or offline */ });
        }));
      }).catch(function () { /* offline: refreshed next time */ });
    }
  };
})();
