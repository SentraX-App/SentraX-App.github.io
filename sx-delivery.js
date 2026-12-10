/* sx-delivery.js: one delivery system for the whole Sentra-X app (pharmacy, marketplace and lab tests).
 *
 * WHAT IT DOES
 *   - Lists the verified logistics companies (logisticsListings) and quotes the delivery fee for a Bayelsa area.
 *   - Lets the patient pick an area, type the address and choose a company in one small block (mountPicker).
 *   - Takes payment with Paystack (the same public key the marketplace and plans already use).
 *   - Writes one record per paid delivery into the `deliveries` collection. The logistics company's dashboard
 *     (partners.sentra-x.app/portal) reads that same collection, so a delivery from ANY part of the app shows up there.
 *   - Draws the progress timeline the patient sees: Order sent > Pharmacy confirmed > Payment received > On its way > Arrived.
 *
 * SAFE BY DESIGN
 *   - Nothing here runs unless a page calls it. Pages that never load this file are unaffected.
 *   - If Paystack or the database is unavailable the person is told in plain words and nothing is lost: a paid-but-unsaved
 *     payment is kept on the phone and sent again next time the page opens (retryPending).
 *   - The logistics company never sees medicine or test names, only where to collect, where to drop and who to call.
 */
(function () {
  'use strict';

  // The eight local government areas of Bayelsa. A logistics company prices each one by putting it in a tier.
  var AREAS = ['Yenagoa', 'Kolokuma/Opokuma', 'Southern Ijaw', 'Ogbia', 'Sagbama', 'Ekeremor', 'Nembe', 'Brass'];
  var PAYSTACK_PUBLIC_KEY = 'pk_live_a6b2acb7e65e0b4eb742f559d1ce231345df3e8d';   // same public key as store.js and plans.js
  // Delivery arranged by Sentra-X itself, used for any area no registered logistics company serves (so today, every area).
  // Sentra-X hires a rider by hand and moves the delivery along from the admin screen. EDIT THESE PRICES: they are placeholders.
  var MANUAL_ID = 'sentrax-manual';
  // Yenagoa is priced by neighbourhood in two zones. EDIT THE LISTS OR FEES HERE and every screen follows.
  // An area that is in both of your lists is priced in the Central zone (the cheaper, nearer one).
  var CENTRAL_FEE = 2500, INNER_FEE = 3000;
  var CENTRAL_YENAGOA = ['Tombia Roundabout & Tombia axis', 'Opolo & Ekeki', 'Onopa & Ovom', 'Swali', 'Azikoro & Kpansia'];
  var INNER_YENAGOA = ['Amarata', 'Okaka', 'Yenizue-Epie', 'Yenizue-Gene', 'Biogbolo', 'Edepie', 'Agudama-Epie', 'Akenfa', 'Yenegwe'];
  var OTHER_LGAS = ['Kolokuma/Opokuma', 'Southern Ijaw', 'Ogbia', 'Sagbama', 'Ekeremor', 'Nembe', 'Brass'];
  var MANUAL_FEES = { 'Kolokuma/Opokuma': 2500, 'Ogbia': 3000, 'Sagbama': 3500, 'Southern Ijaw': 4000, 'Ekeremor': 4500, 'Nembe': 5000, 'Brass': 5000 };
  var ZONE_OF = {};
  CENTRAL_YENAGOA.forEach(function (a) { MANUAL_FEES[a] = CENTRAL_FEE; ZONE_OF[a] = 'Central Yenagoa'; });
  INNER_YENAGOA.forEach(function (a) { MANUAL_FEES[a] = INNER_FEE; ZONE_OF[a] = 'Inner Yenagoa'; });
  // What a logistics company can price in its tiers: every Yenagoa neighbourhood, the other local government areas, and "Yenagoa" as a whole (kept so older tiers still work).
  var TIER_AREAS = CENTRAL_YENAGOA.concat(INNER_YENAGOA, OTHER_LGAS, ['Yenagoa']);
  var KIND_LABEL = { pharmacy: 'Medicine', marketplace: 'Marketplace order', lab: 'Lab test' };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function naira(n) { return '\u20A6' + Number(n || 0).toLocaleString('en-NG'); }
  function tel(p) { return String(p || '').replace(/[^0-9+]/g, ''); }
  function newRef(prefix, uid) { return prefix + '-' + String(uid || 'X').slice(0, 6) + '-' + Date.now().toString(36).toUpperCase(); }

  /* ------------------------------------------------------------------ look */
  var cssDone = false;
  function injectCss() {
    if (cssDone) return; cssDone = true;
    var s = document.createElement('style');
    s.textContent =
      '.sxd{margin:8px 0}.sxd-mut{color:#94a3b8;font-size:13.5px;margin:6px 0}.sxd-l{display:block;font-size:12.5px;color:#94a3b8;margin:10px 0 2px}' +
      '.sxd select,.sxd textarea,.sxd input.sxd-in{width:100%;box-sizing:border-box;font:inherit;font-size:16px;color:#f1f5f9;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);border-radius:12px;padding:12px 14px;margin:4px 0}' +
      '.sxd select option{color:#0f172a}' +
      '.sxd-co{display:flex;align-items:center;gap:12px;padding:12px;border:1px solid rgba(255,255,255,.14);border-radius:14px;margin:6px 0;cursor:pointer;background:rgba(255,255,255,.04)}' +
      '.sxd-co.on{border-color:#60a5fa;background:rgba(59,130,246,.14)}.sxd-co input{width:20px;height:20px;margin:0;flex:0 0 20px}' +
      '.sxd-co b{display:block;color:#f1f5f9}.sxd-co small{display:block;color:#94a3b8;font-size:12.5px}.sxd-co .f{margin-left:auto;font-weight:800;color:#6ee7b7;white-space:nowrap}' +
      '.sxd-seg{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:4px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.11);border-radius:14px;margin:8px 0}' +
      '.sxd-seg button{min-height:42px;border:0;border-radius:11px;background:transparent;color:#94a3b8;font:inherit;font-weight:700;cursor:pointer}' +
      '.sxd-seg button.on{background:linear-gradient(135deg,#3b82f6,#2563eb);color:#fff}' +
      '.sxd-tl{list-style:none;margin:12px 0 4px;padding:0}.sxd-tl li{position:relative;padding:0 0 13px 32px;font-size:14px;color:#94a3b8;line-height:1.35}' +
      '.sxd-tl li small{display:block;font-weight:400;color:#94a3b8;font-size:12.5px}' +
      '.sxd-tl li::before{content:"";position:absolute;left:8px;top:19px;bottom:-1px;width:2px;background:rgba(255,255,255,.14)}.sxd-tl li:last-child::before{display:none}' +
      '.sxd-tl .d{position:absolute;left:0;top:1px;width:18px;height:18px;border-radius:50%;border:2px solid rgba(255,255,255,.25);background:#0b1220;box-sizing:border-box}' +
      '.sxd-tl li.done{color:#e5e7eb}.sxd-tl li.done .d{background:#34d399;border-color:#34d399}.sxd-tl li.done::before{background:#34d399}' +
      '.sxd-tl li.done .d::after{content:"\\2713";position:absolute;left:0;right:0;top:0;font-size:11px;line-height:14px;text-align:center;color:#04281c;font-weight:900}' +
      '.sxd-tl li.now{color:#fff;font-weight:700}.sxd-tl li.now .d{border-color:#60a5fa;background:#3b82f6;animation:sxdp 1.4s infinite}' +
      '.sxd-tl li.bad{color:#fca5a5}.sxd-tl li.bad .d{background:#ef4444;border-color:#ef4444}' +
      '@keyframes sxdp{0%{box-shadow:0 0 0 0 rgba(59,130,246,.55)}100%{box-shadow:0 0 0 10px rgba(59,130,246,0)}}' +
      '@media (prefers-reduced-motion:reduce){.sxd-tl li.now .d{animation:none}}' +
      '.sxd-say{border-radius:14px;padding:12px 14px;margin:10px 0;font-size:14.5px;font-weight:600;background:rgba(59,130,246,.14);border:1px solid rgba(96,165,250,.45);color:#dbeafe}' +
      '.sxd-say.g{background:rgba(52,211,153,.14);border-color:rgba(52,211,153,.5);color:#d1fae5}.sxd-say.r{background:rgba(239,68,68,.14);border-color:rgba(239,68,68,.5);color:#fecaca}' +
      '.sxd-say.a{background:rgba(245,158,11,.12);border-color:rgba(245,158,11,.5);color:#fde68a}' +
      '.sxd-sum{border:1px solid rgba(255,255,255,.14);border-radius:14px;padding:4px 14px;margin:10px 0;background:rgba(255,255,255,.04)}' +
      '.sxd-sum div{display:flex;justify-content:space-between;gap:12px;padding:8px 0;font-size:14.5px;border-bottom:1px solid rgba(255,255,255,.08)}.sxd-sum div:last-child{border-bottom:0;font-weight:800;font-size:16px}' +
      '.sxd-rider{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:8px 0;padding:10px 12px;border-radius:14px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.11);font-size:14px}' +
      '.sxd-rider a{display:inline-flex;align-items:center;min-height:42px;padding:6px 16px;border-radius:12px;border:1px solid rgba(147,197,253,.35);color:#93c5fd;font-weight:700;text-decoration:none}' +
      '.sxd-card{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.11);border-radius:18px;padding:14px 16px;margin:10px 0}.sxd-card h3{margin:0 0 2px;font-size:16px;color:#f1f5f9}';
    document.head.appendChild(s);
  }

  /* ------------------------------------------------------- logistics companies */
  var cache = null, cacheAt = 0;
  // Verified, active companies that have at least one priced tier. Cached for five minutes.
  function loadCompanies(db) {
    if (cache && Date.now() - cacheAt < 300000) return Promise.resolve(cache);
    return db.collection('logisticsListings').where('active', '==', true).get().then(function (s) {
      cache = s.docs.map(function (d) { return { id: d.id, x: d.data() }; }).filter(function (c) {
        return (c.x.tiers || []).some(function (t) { return t && t.f > 0 && (t.a || []).length; });
      });
      cacheAt = Date.now(); return cache;
    });
  }
  // The areas a patient can choose, in display order: Central Yenagoa, Inner Yenagoa, then the other local government areas.
  function areasOf(list) {
    var seen = {};
    list.forEach(function (c) { (c.x.tiers || []).forEach(function (t) { if (t && t.f > 0) (t.a || []).forEach(function (a) { seen[a] = 1; }); }); });
    var yen = !!seen['Yenagoa'];
    return CENTRAL_YENAGOA.concat(INNER_YENAGOA, OTHER_LGAS).filter(function (a) { return seen[a] || MANUAL_FEES[a] || (yen && ZONE_OF[a]); });
  }
  function groupLabel(a) { return ZONE_OF[a] || 'Other parts of Bayelsa'; }
  // Every company that serves `area`, cheapest first, with the fee of its tier for that area.
  function optionsFor(list, area) {
    var out = [];
    list.forEach(function (c) {
      var best = null;
      (c.x.tiers || []).forEach(function (t) { if (t && t.f > 0 && ((t.a || []).indexOf(area) > -1 || (ZONE_OF[area] && (t.a || []).indexOf('Yenagoa') > -1)) && (!best || t.f < best.f)) best = t; });
      if (best) out.push({ id: c.id, name: c.x.name, riders: c.x.riders || 0, tier: best.n || '', fee: best.f, phone: c.x.phone || '', hours: c.x.hours || '' });
    });
    if (!out.length && MANUAL_FEES[area]) out.push({ id: MANUAL_ID, name: 'Sentra-X Delivery', riders: 0, tier: (ZONE_OF[area] ? ZONE_OF[area] + ' \u00B7 ' : '') + 'Arranged by Sentra-X', fee: MANUAL_FEES[area], phone: '', hours: '' });
    return out.sort(function (a, b) { return a.fee - b.fee || (b.riders - a.riders); });
  }

  // <option> list grouped by zone, each area showing the lowest fee on offer for it.
  function areaOptions(areas, list) {
    var out = '', cur = null;
    areas.forEach(function (a) {
      var g = groupLabel(a), o = optionsFor(list, a), f = o.length ? o[0].fee : 0;
      if (g !== cur) { if (cur !== null) out += '</optgroup>'; cur = g; out += '<optgroup label="' + esc(g) + '">'; }
      out += '<option value="' + esc(a) + '">' + esc(a + (f ? ' \u00B7 ' + naira(f) : '')) + '</option>';
    });
    return out + (cur !== null ? '</optgroup>' : '');
  }

  /* ------------------------------------------------------------------ picker */
  // Draws "Where should we deliver?" into `el`. Returns a controller: { ready, available, get() }.
  //   opts.db, opts.address (default text), opts.getAddress (use an address box the page already has, so the person never types it twice),
  //   opts.onChange (called whenever the choice or fee changes).
  function mountPicker(el, opts) {
    opts = opts || {}; injectCss();
    var st = { list: [], area: '', pick: '' }, ctl = { available: false }, box = null;
    el.innerHTML = '<div class="sxd-mut">Checking delivery options\u2026</div>';
    function chosen() { return optionsFor(st.list, st.area).filter(function (o) { return o.id === st.pick; })[0] || null; }
    function changed() { if (opts.onChange) { try { opts.onChange(ctl.get(), ctl.selected()); } catch (e) { /* page error must not break the picker */ } } }
    function drawCos() {
      var o = optionsFor(st.list, st.area), box = el.querySelector('[data-sxd=cos]');
      if (!st.area) { box.innerHTML = ''; return; }
      if (!o.length) { box.innerHTML = '<p class="sxd-mut">No delivery company serves this area yet.</p>'; st.pick = ''; changed(); return; }
      if (!o.some(function (x) { return x.id === st.pick; })) st.pick = o[0].id;
      box.innerHTML = o.map(function (x) {
        return '<label class="sxd-co' + (x.id === st.pick ? ' on' : '') + '"><input type="radio" name="sxd-co" value="' + esc(x.id) + '"' + (x.id === st.pick ? ' checked' : '') + '><span><b>' + esc(x.name) + '</b><small>' +
          esc(x.tier || 'Delivery') + (x.riders ? ' \u00B7 ' + x.riders + ' rider' + (x.riders === 1 ? '' : 's') : '') + '</small></span><span class="f">' + naira(x.fee) + '</span></label>';
      }).join('');
      [].forEach.call(box.querySelectorAll('input[name=sxd-co]'), function (r) { r.onchange = function () { st.pick = r.value; drawCos(); }; });
      changed();
    }
    // The company and fee currently chosen, even before the address is typed (null until an area and company are chosen).
    ctl.selected = function () { var o = st.area ? chosen() : null; return o ? { area: st.area, logisticsOrgId: o.id, logisticsName: o.name, tier: o.tier, fee: o.fee, phone: o.phone } : null; };
    ctl.get = function () {
      if (!st.area) return { ok: false, msg: 'Choose your delivery area.' };
      var addr = opts.getAddress ? String(opts.getAddress() || '').trim() : ((el.querySelector('[data-sxd=addr]') || {}).value || '').trim();
      if (addr.length < 5) return { ok: false, msg: 'Type your delivery address (street and a landmark).' };
      var o = chosen(); if (!o) return { ok: false, msg: 'Choose a delivery company.' };
      return { ok: true, area: st.area, address: addr.slice(0, 200), logisticsOrgId: o.id, logisticsName: o.name, tier: o.tier, fee: o.fee, phone: o.phone };
    };
    ctl.ready = loadCompanies(opts.db).catch(function () { return []; }).then(function (list) {
      st.list = list;
      ctl.available = true;
      var areas = areasOf(list);
      el.innerHTML = '<div class="sxd"><label class="sxd-l" for="sxd-area">Delivery area (Bayelsa)</label><select id="sxd-area"><option value="">Choose your area</option>' + areaOptions(areas, list) + '</select>' +
        (opts.getAddress ? '' : '<label class="sxd-l" for="sxd-addr">Delivery address</label><textarea id="sxd-addr" data-sxd="addr" rows="2" maxlength="200" placeholder="Street, house number and a landmark">' + esc(opts.address || '') + '</textarea>') +
        '<div data-sxd="cos"></div></div>';
      el.querySelector('#sxd-area').onchange = function () { st.area = this.value; st.pick = ''; drawCos(); };
      if (opts.initial && opts.initial.area && areas.indexOf(opts.initial.area) > -1) { st.area = opts.initial.area; st.pick = opts.initial.pick || ''; el.querySelector('#sxd-area').value = st.area; drawCos(); }
      var ad = el.querySelector('[data-sxd=addr]'); if (ad) ad.oninput = changed;
      return ctl;
    });
    return ctl;
  }

  /* ----------------------------------------------------------------- payment */
  // Opens the Paystack card sheet. Resolves { reference } only after Paystack reports success; rejects { code, message } otherwise
  // (code: 'cancel' | 'load' | 'timeout' | 'error').
  function pay(o) {
    return new Promise(function (resolve, reject) {
      if (typeof PaystackPop === 'undefined') { reject({ code: 'load', message: 'Card payment could not load. Check your connection, or turn off ad-blocking for Sentra-X, then try again.' }); return; }
      var settled = false, loaded = false, popup, tx;
      try {
        popup = new PaystackPop();
        tx = popup.newTransaction({
          key: PAYSTACK_PUBLIC_KEY, email: o.email, amount: Math.round(Number(o.amount) * 100), currency: 'NGN', reference: o.ref,
          metadata: { custom_fields: o.fields || [] },
          onLoad: function () { loaded = true; },
          onSuccess: function (r) { settled = true; resolve({ reference: (r && r.reference) || o.ref }); },
          onCancel: function () { settled = true; reject({ code: 'cancel' }); },
          onError: function (e) { settled = true; reject({ code: 'error', message: (e && e.message) || '' }); }
        });
        setTimeout(function () { if (!loaded && !settled) { try { popup.cancelTransaction(tx.id); } catch (e) { /* best effort */ } settled = true; reject({ code: 'timeout', message: 'Payment did not load in time. Check your connection and try again.' }); } }, 12000);
      } catch (e) { reject({ code: 'error', message: (e && e.message) || '' }); }
    });
  }
  function payError(e) {
    if (e && e.code === 'cancel') return '';
    return (e && e.message) ? e.message : 'Payment could not start. Please try again.';
  }

  /* --------------------------------------------------------------- the record */
  // Builds the delivery record the logistics company will see. Only what a rider needs.
  function deliveryDoc(a) {
    return {
      kind: a.kind, refId: String(a.refId).slice(0, 60), patientUid: a.uid,
      customerName: String(a.customerName || 'Customer').slice(0, 80), phone: String(a.phone || '').slice(0, 30),
      dropAddress: String(a.dropAddress).slice(0, 200), area: String(a.area || '').slice(0, 60),
      pickupOrgId: String(a.pickupOrgId || '').slice(0, 60), pickupName: String(a.pickupName || 'Sentra-X').slice(0, 120),
      pickupAddress: String(a.pickupAddress || '').slice(0, 200), pickupPhone: String(a.pickupPhone || '').slice(0, 30),
      logisticsOrgId: a.logisticsOrgId, logisticsName: String(a.logisticsName || '').slice(0, 120),
      fee: Number(a.fee) || 0, itemNote: String(a.itemNote || KIND_LABEL[a.kind] || 'Package').slice(0, 80),
      payRef: String(a.payRef).slice(0, 80), paidAt: a.paidAt || Date.now(), status: 'paid', at: Date.now()
    };
  }
  // Marketplace and lab: the item itself is handled elsewhere; this only records the paid delivery. Never throws.
  function dispatch(db, a) {
    var d = deliveryDoc(a);
    return db.collection('deliveries').doc(d.payRef).set(d).then(function () { return true; }).catch(function (e) {
      try { var q = JSON.parse(localStorage.getItem('sx_pay_pending') || '[]'); q.push({ t: 'delivery', doc: d, n: 0 }); localStorage.setItem('sx_pay_pending', JSON.stringify(q.slice(-10))); } catch (x) { /* storage blocked */ }
      return false;
    });
  }

  /* ---------------------------------------------------- pharmacy order payment */
  // Pays (medicines + delivery fee) for a pharmacy order the pharmacy has confirmed, then records the payment on the order and, for a
  // home delivery, creates the delivery for the logistics company. `order` = { id, x } from refillRequests.
  function payPharmacyOrder(db, user, order, email, onPaid) {
    var x = order.x, drug = Number(x.drugTotal) || 0, fee = x.fulfilment === 'delivery' ? (Number(x.deliveryFee) || 0) : 0, total = drug + fee;
    if (!(drug > 0)) return Promise.reject({ code: 'error', message: 'The pharmacy has not confirmed the price yet.' });
    var ref = newRef('SXP', user.uid);
    return pay({ amount: total, email: email, ref: ref, fields: [
      { display_name: 'Order', variable_name: 'order', value: order.id },
      { display_name: 'Pharmacy', variable_name: 'pharmacy', value: x.orgName || '' },
      { display_name: 'Medicines', variable_name: 'medicines', value: String(drug) },
      { display_name: 'Delivery', variable_name: 'delivery', value: String(fee) },
      { display_name: 'Sentra-X ID', variable_name: 'uid', value: user.uid }
    ] }).then(function (r) { if (onPaid) { try { onPaid(); } catch (e) { /* page error must not lose the payment */ } } return record(db, user, order, r.reference, total); });
  }
  function record(db, user, order, ref, total) {
    var x = order.x, now = Date.now(), upd = { payStatus: 'paid', payRef: ref, paidAt: now, paidTotal: total };
    var job = { t: 'order', id: order.id, upd: upd, doc: null, n: 0 };
    function commit(j) {
      var b = db.batch();
      b.update(db.collection('refillRequests').doc(j.id), j.upd);
      if (j.doc) b.set(db.collection('deliveries').doc(j.doc.payRef), j.doc);
      return b.commit();
    }
    var prep = x.fulfilment === 'delivery'
      ? db.collection('pharmacyListings').doc(x.orgId).get().then(function (s) { return s.exists ? s.data() : {}; }).catch(function () { return {}; })
      : Promise.resolve(null);
    return prep.then(function (ph) {
      if (ph) job.doc = deliveryDoc({ kind: 'pharmacy', refId: order.id, uid: user.uid, customerName: x.patientName, phone: x.phone, dropAddress: x.dropAddress, area: x.area,
        pickupOrgId: x.orgId, pickupName: x.orgName, pickupAddress: [ph.address, ph.state].filter(Boolean).join(', '), pickupPhone: ph.phone || '',
        logisticsOrgId: x.logisticsOrgId, logisticsName: x.logisticsName, fee: x.deliveryFee, itemNote: 'Medicine pack', payRef: ref, paidAt: now });
      return commit(job).then(function () { return { reference: ref, saved: true }; }).catch(function () {
        // The money has gone through but the database did not answer: keep it on the phone and try again next time the page opens.
        try { var q = JSON.parse(localStorage.getItem('sx_pay_pending') || '[]'); q.push(job); localStorage.setItem('sx_pay_pending', JSON.stringify(q.slice(-10))); } catch (e) { /* storage blocked */ }
        return { reference: ref, saved: false };
      });
    });
  }
  // PAY FIRST: the patient pays for the medicine (and delivery, if it is coming to them) when they order, exactly like a lab test.
  // The order is then created already paid, and for a delivery the delivery is created in the same save.
  //   a = { order: {patientUid, orgId, orgName, medName, note, patientName, phone, qty, [fulfilment, dropAddress, area, logisticsOrgId, logisticsName, deliveryFee]}, drugTotal, pharmacy: {address, state, phone} }
  function payNewOrder(db, user, a, email, onPaid) {
    var x = a.order, fee = x.fulfilment === 'delivery' ? (Number(x.deliveryFee) || 0) : 0, total = (Number(a.drugTotal) || 0) + fee, ref = newRef('SXP', user.uid);
    return pay({ amount: total, email: email, ref: ref, fields: [
      { display_name: 'Pharmacy', variable_name: 'pharmacy', value: x.orgName || '' },
      { display_name: 'Medicine', variable_name: 'medicine', value: (x.medName || '') + (x.qty > 1 ? ' x' + x.qty : '') },
      { display_name: 'Medicines', variable_name: 'medicines', value: String(a.drugTotal) },
      { display_name: 'Delivery', variable_name: 'delivery', value: String(fee) },
      { display_name: 'Sentra-X ID', variable_name: 'uid', value: user.uid }
    ] }).then(function (r) { if (onPaid) { try { onPaid(); } catch (e) { /* page error must not lose the payment */ } } return saveNew(db, user, a, r.reference, total); });
  }
  function saveNew(db, user, a, ref, total) {
    var id = db.collection('refillRequests').doc().id, now = Date.now(), ph = a.pharmacy || {};
    var order = Object.assign({}, a.order, { status: 'new', at: now, drugTotal: a.drugTotal, payStatus: 'paid', payRef: ref, paidAt: now, paidTotal: total });
    var doc = order.fulfilment === 'delivery' ? deliveryDoc({ kind: 'pharmacy', refId: id, uid: user.uid, customerName: order.patientName, phone: order.phone, dropAddress: order.dropAddress, area: order.area,
      pickupOrgId: order.orgId, pickupName: order.orgName, pickupAddress: [ph.address, ph.state].filter(Boolean).join(', '), pickupPhone: ph.phone || '',
      logisticsOrgId: order.logisticsOrgId, logisticsName: order.logisticsName, fee: order.deliveryFee, itemNote: 'Medicine pack', payRef: ref, paidAt: now }) : null;
    var job = { t: 'neworder', id: id, order: order, doc: doc, n: 0 };
    return commitNew(db, job).then(function () { return { reference: ref, saved: true, id: id }; }).catch(function () {
      try { var q = JSON.parse(localStorage.getItem('sx_pay_pending') || '[]'); q.push(job); localStorage.setItem('sx_pay_pending', JSON.stringify(q.slice(-10))); } catch (e) { /* storage blocked */ }
      return { reference: ref, saved: false, id: id };
    });
  }
  function commitNew(db, j) {
    var b = db.batch(); b.set(db.collection('refillRequests').doc(j.id), j.order); if (j.doc) b.set(db.collection('deliveries').doc(j.doc.payRef), j.doc); return b.commit();
  }
  // Sends again anything that was paid but could not be saved. Called by each page when it opens.
  function retryPending(db, uid) {
    var q = []; try { q = JSON.parse(localStorage.getItem('sx_pay_pending') || '[]'); } catch (e) { q = []; }
    if (!q.length) return Promise.resolve(0);
    var keep = [], done = 0;
    return q.reduce(function (p, j) {
      return p.then(function () {
        var go;
        if (j.t === 'neworder') { if (j.order.patientUid !== uid) { keep.push(j); return; } go = commitNew(db, j); }
        else if (j.t === 'delivery') { if (j.doc.patientUid !== uid) { keep.push(j); return; } go = db.collection('deliveries').doc(j.doc.payRef).set(j.doc); }
        else { if (j.doc && j.doc.patientUid !== uid) { keep.push(j); return; }
          var b = db.batch(); b.update(db.collection('refillRequests').doc(j.id), j.upd); if (j.doc) b.set(db.collection('deliveries').doc(j.doc.payRef), j.doc); go = b.commit(); }
        return go.then(function () { done++; }).catch(function (e) { j.n = (j.n || 0) + 1; if (!(e && e.code === 'permission-denied' && j.n > 2)) keep.push(j); });
      });
    }, Promise.resolve()).then(function () { try { localStorage.setItem('sx_pay_pending', JSON.stringify(keep)); } catch (e) { /* ignore */ } return done; });
  }

  /* ------------------------------------------------------------- patient side */
  // Live list of this person's deliveries. cb(listOfDeliveries) on every change. Returns an unsubscribe function.
  function watchMine(db, uid, cb) {
    var off = function () {};
    try {
      off = db.collection('deliveries').where('patientUid', '==', uid).onSnapshot(function (s) {
        cb(s.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }).sort(function (a, b) { return (b.at || 0) - (a.at || 0); }));
      }, function () { cb(null); });
    } catch (e) { cb(null); }
    return function () { try { off(); } catch (e) { /* ignore */ } };
  }
  function confirmArrived(db, id) { return db.collection('deliveries').doc(id).update({ status: 'delivered', updatedAt: Date.now() }); }

  function stepHtml(list) { return '<ul class="sxd-tl">' + list.map(function (s) { return '<li class="' + s[2] + '"><span class="d"></span>' + esc(s[0]) + (s[1] ? '<small>' + esc(s[1]) + '</small>' : '') + '</li>'; }).join('') + '</ul>'; }
  function riderHtml(d) {
    if (!d || !d.riderName || d.status === 'delivered' || d.status === 'failed') return '';
    return '<div class="sxd-rider"><span><b>' + esc(d.riderName) + '</b><br>' + esc(d.logisticsName || 'Your rider') + '</span>' + (d.riderPhone ? '<a href="tel:' + esc(tel(d.riderPhone)) + '">Call rider</a>' : '') + '</div>';
  }

  // The whole story of a PHARMACY order, from what the order and its delivery say. Returns { say, tone, html }.
  //   o = refillRequests data, d = its delivery (or null).
  function pharmacyProgress(o, d) {
    var home = o.fulfilment === 'delivery', paid = o.payStatus === 'paid', priced = Number(o.drugTotal) > 0, st = o.status, ds = d ? d.status : '';
    var tot = (Number(o.drugTotal) || 0) + (home ? Number(o.deliveryFee) || 0 : 0), pre = paid && o.at && o.paidAt && Math.abs(o.paidAt - o.at) < 1800000;   // paid when ordering (the normal way now)
    if (st === 'cancelled') return { say: 'This order was cancelled.', tone: 'r', html: '' };
    if (st === 'unavailable') return { say: paid ? 'The pharmacy does not have this right now. Sentra-X will refund your payment.' : 'The pharmacy does not have this right now. Please call them or try another pharmacy.', tone: 'r', html: '' };
    var confirmed = st === 'ready' || st === 'collected' || (paid && !pre);
    var payStep = [paid ? 'Payment received' : 'Payment', paid ? naira(o.paidTotal || tot) + ' \u00B7 ' + (o.payRef || '') : '', paid ? 'done' : (confirmed && priced ? 'now' : 'todo')];
    var steps = pre ? [payStep, ['Pharmacy confirmed', '', confirmed ? 'done' : 'now']] : [['Order sent', '', 'done'], ['Pharmacy confirmed', confirmed && priced ? 'Total ' + naira(tot) : '', confirmed ? 'done' : 'now'], payStep];
    if (home) {
      var way = ds === 'on_the_way' || ds === 'delivered', arrived = ds === 'delivered';
      steps.push(['On its way', ds === 'assigned' ? 'Rider assigned: ' + (d.riderName || '') : (ds === 'on_the_way' ? (d.riderName ? 'Rider: ' + d.riderName : '') : ''), way ? 'done' : (paid && confirmed ? 'now' : 'todo')]);
      steps.push(['Arrived', '', arrived ? 'done' : (way ? 'now' : 'todo')]);
      if (ds === 'failed') steps[steps.length - 2] = ['Delivery problem', 'The delivery company will call you', 'bad'];
    } else if (paid) {
      steps.push(['Ready to collect at the pharmacy', '', st === 'collected' ? 'done' : (confirmed ? 'now' : 'todo')]);
    }
    var say, tone = '';
    if (pre && st === 'new') say = 'Payment received. Waiting for the pharmacy to confirm.', tone = 'g';
    else if (pre && st === 'seen') say = 'Payment received. The pharmacist is preparing your order.', tone = 'g';
    else if (st === 'new') say = 'Your order was sent. Waiting for the pharmacy to confirm.';
    else if (st === 'seen') say = 'The pharmacist is checking your order.';
    else if (!paid && st === 'ready' && priced) say = 'Confirmed by the pharmacy. Pay ' + naira(tot) + (home ? ' and we will send it to you.' : ' now, or pay when you collect.'), tone = 'a';
    else if (!paid && st === 'ready') say = home ? 'The pharmacy is confirming your price. This takes a moment.' : 'Ready for pickup. You pay the pharmacy when you collect.', tone = home ? '' : 'g';
    else if (paid && home && ds === 'delivered') say = 'Your medicine has arrived. Take care.', tone = 'g';
    else if (paid && home && ds === 'on_the_way') say = 'Your medicine is on its way.', tone = 'g';
    else if (paid && home && ds === 'assigned') say = (d.riderName || 'A rider') + ' is going to collect your medicine from the pharmacy.', tone = 'g';
    else if (paid && home && ds === 'failed') say = 'The delivery could not be completed. The delivery company will call you.', tone = 'r';
    else if (paid && home) say = 'Payment received. We are getting a rider for you.', tone = 'g';
    else if (paid && st === 'collected') say = 'Collected. Thank you.', tone = 'g';
    else if (paid) say = 'Payment received. Your medicine is ready at the pharmacy.', tone = 'g';
    else if (st === 'collected') say = 'Collected. Thank you.', tone = 'g';
    else say = '';
    return { say: say, tone: tone, html: stepHtml(steps) + (home && paid ? riderHtml(d) : '') };
  }

  // Progress for a delivery that stands on its own (marketplace or lab). d = deliveries data.
  function deliveryProgress(d) {
    var s = d.status, way = s === 'on_the_way' || s === 'delivered', steps = [
      ['Payment received', naira(d.fee) + ' delivery \u00B7 ' + (d.payRef || ''), 'done'],
      ['Rider assigned', s === 'assigned' || way ? (d.riderName || '') : '', s === 'paid' ? 'now' : 'done'],
      ['On its way', '', s === 'on_the_way' ? 'now' : (s === 'delivered' ? 'done' : 'todo')],
      ['Arrived', '', s === 'delivered' ? 'done' : 'todo']];
    if (s === 'failed') steps[2] = ['Delivery problem', 'The delivery company will call you', 'bad'];
    var say = { paid: 'Payment received. We are getting a rider for you.', assigned: (d.riderName || 'A rider') + ' is on the way to collect it.', on_the_way: 'Your order is on its way.', delivered: 'Your order has arrived.', failed: 'The delivery could not be completed. The delivery company will call you.' }[s] || '';
    return { say: say, tone: s === 'failed' ? 'r' : 'g', html: stepHtml(steps) + riderHtml(d) };
  }
  function sayHtml(p) { return p.say ? '<div class="sxd-say ' + (p.tone || '') + '" role="status">' + esc(p.say) + '</div>' : ''; }

  // A list of this person's deliveries of the given kinds, as cards. For the marketplace and lab pages.
  function renderList(el, list, kinds, db) {
    injectCss();
    var rows = (list || []).filter(function (d) { return kinds.indexOf(d.kind) > -1; });
    if (!rows.length) { el.innerHTML = ''; return; }
    el.innerHTML = '<div class="sxd-card"><h3>My deliveries</h3>' + rows.slice(0, 15).map(function (d) {
      var p = deliveryProgress(d);
      return '<div style="padding:10px 0;border-top:1px solid rgba(255,255,255,.08)"><b>' + esc(KIND_LABEL[d.kind] || 'Delivery') + '</b> <span class="sxd-mut">\u00B7 ' + esc(d.logisticsName || '') + ' \u00B7 ' + new Date(d.at || Date.now()).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + '</span>' +
        sayHtml(p) + p.html + (d.status === 'on_the_way' ? '<button type="button" data-sxd-got="' + esc(d.id) + '" style="min-height:42px;border:0;border-radius:12px;padding:8px 16px;font-weight:700;color:#fff;background:linear-gradient(135deg,#34d399,#059669);font:inherit">I have received it</button>' : '') + '</div>';
    }).join('') + '</div>';
    [].forEach.call(el.querySelectorAll('[data-sxd-got]'), function (b) { b.onclick = function () { b.disabled = true; confirmArrived(db, b.getAttribute('data-sxd-got')).catch(function () { b.disabled = false; }); }; });
  }

  if (document.head) injectCss(); else document.addEventListener('DOMContentLoaded', injectCss);

  window.SXDelivery = {
    AREAS: AREAS, TIER_AREAS: TIER_AREAS, CENTRAL_YENAGOA: CENTRAL_YENAGOA, INNER_YENAGOA: INNER_YENAGOA, ZONE_OF: ZONE_OF, MANUAL_ID: MANUAL_ID, MANUAL_FEES: MANUAL_FEES, KIND_LABEL: KIND_LABEL, naira: naira, esc: esc, newRef: newRef, injectCss: injectCss,
    loadCompanies: loadCompanies, optionsFor: optionsFor, mountPicker: mountPicker,
    pay: pay, payError: payError, payPharmacyOrder: payPharmacyOrder, payNewOrder: payNewOrder, dispatch: dispatch, retryPending: retryPending,
    watchMine: watchMine, confirmArrived: confirmArrived, pharmacyProgress: pharmacyProgress, deliveryProgress: deliveryProgress,
    sayHtml: sayHtml, riderHtml: riderHtml, renderList: renderList
  };
})();
