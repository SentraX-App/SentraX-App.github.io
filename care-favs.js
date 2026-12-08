/* care-favs.js: the patient's own care team favourites (pharmacies and labs they chose).
   Shared by pharmacy.html, labs.html and mycare.html. Saved in Firestore (careFavs) so it follows the person to a new phone.
   If the database refuses (for example the new rules are not published yet) the favourite is kept on this phone only and
   goes up to the database next time it is possible, so tapping the star never fails. */
(function () {
  'use strict';
  function key(u) { return 'sx_careFavs_' + u; }
  function lread(u) { try { var a = JSON.parse(localStorage.getItem(key(u)) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function lwrite(u, a) { try { localStorage.setItem(key(u), JSON.stringify(a)); } catch (e) { /* storage blocked */ } }
  function clean(x) { return { orgId: String(x.orgId), orgName: String(x.orgName || '').slice(0, 120), type: x.type === 'lab' ? 'lab' : 'pharmacy' }; }

  // Resolves to [{orgId, orgName, type, at, local?}], newest first.
  function list(db, u) {
    var loc = lread(u).filter(function (x) { return x && x.local; });
    return db.collection('careFavs').where('uid', '==', u).get().then(function (s) {
      var seen = {}, out = [];
      s.forEach(function (d) { var x = d.data(); if (x.orgId && !seen[x.orgId]) { seen[x.orgId] = 1; out.push({ orgId: x.orgId, orgName: x.orgName, type: x.type, at: x.at || 0 }); } });
      loc.forEach(function (x) { if (!seen[x.orgId]) { seen[x.orgId] = 1; out.push(x); sync(db, u, x); } });
      lwrite(u, out.map(function (x) { return x.local ? x : Object.assign({}, x); }));
      return out.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    }).catch(function () { return lread(u).sort(function (a, b) { return (b.at || 0) - (a.at || 0); }); });
  }
  function sync(db, u, x) {   // try to move a phone-only favourite into the database; quietly keep it on the phone if still refused
    db.collection('careFavs').doc(u + '_' + x.orgId).set({ uid: u, orgId: x.orgId, orgName: x.orgName, type: x.type, at: x.at || Date.now() }).then(function () {
      var a = lread(u).map(function (y) { if (y.orgId === x.orgId) { delete y.local; } return y; }); lwrite(u, a);
    }).catch(function () { /* stays on this phone */ });
  }
  function add(db, u, item) {
    var c = clean(item), rec = { orgId: c.orgId, orgName: c.orgName, type: c.type, at: Date.now() };
    return db.collection('careFavs').doc(u + '_' + c.orgId).set({ uid: u, orgId: c.orgId, orgName: c.orgName, type: c.type, at: rec.at }).then(function () {
      var a = lread(u).filter(function (y) { return y.orgId !== c.orgId; }); a.push(rec); lwrite(u, a); return { ok: true, local: false };
    }).catch(function () {
      var a = lread(u).filter(function (y) { return y.orgId !== c.orgId; }); rec.local = true; a.push(rec); lwrite(u, a); return { ok: true, local: true };
    });
  }
  function remove(db, u, orgId) {
    lwrite(u, lread(u).filter(function (y) { return y.orgId !== orgId; }));
    return db.collection('careFavs').doc(u + '_' + orgId).delete().then(function () { return true; }).catch(function () { return true; });
  }
  window.SXFavs = { list: list, add: add, remove: remove };
})();
