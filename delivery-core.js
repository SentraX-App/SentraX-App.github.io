/* delivery-core.js: shared by the patient app (pharmacy.html, deliveries.html, store.js) and the partner portal (partner.html).
   One small place for: the Bayelsa delivery zones, the delivery steps a patient sees, fee lookup from a logistics company's price tiers,
   and the Paystack payment check. Nothing here writes to the database. */
(function () {
  'use strict';
  var ZONES = ['Yenagoa', 'Kolokuma/Opokuma', 'Southern Ijaw', 'Ogbia', 'Nembe', 'Brass', 'Sagbama', 'Ekeremor'];   // Bayelsa's 8 local government areas
  var DSTAT = { assigned: 'Waiting for rider', accepted: 'Rider assigned', picked_up: 'Picked up', on_the_way: 'On its way', delivered: 'Delivered', failed: 'Delivery problem' };

  function naira(n) { return '\u20A6' + Number(n || 0).toLocaleString('en-NG'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // Fee a logistics listing charges for a zone, or null when it does not serve that zone.
  function feeFor(listing, zone) {
    var t = (listing && listing.tiers || []).filter(function (x) { return x && x.z === zone && Number(x.f) > 0; })[0];
    return t ? Number(t.f) : null;
  }
  // Active companies that serve a zone, cheapest first: [{id, x, fee}]
  function options(list, zone) {
    return list.map(function (l) { return { id: l.id, x: l.x, fee: feeFor(l.x, zone) }; })
      .filter(function (o) { return o.fee != null && o.x.active !== false && Number(o.x.riderCount || 0) > 0; })
      .sort(function (a, b) { return a.fee - b.fee; });
  }

  // Steps a patient sees for a medicine order. `o` is the order, `d` its delivery (or null). Returns {steps, at, title, text, tone}.
  var STEPS = ['Order sent', 'Quote ready', 'Payment received', 'Preparing', 'On its way', 'Delivered'];
  function medProgress(o, d) {
    var st = o.status, at = 0, title, text, tone = 'a';
    if (st === 'cancelled') return { steps: STEPS, at: -1, title: 'Order cancelled', text: 'This order was cancelled.', tone: 'r' };
    if (st === 'unavailable') return { steps: STEPS, at: -1, title: 'Not available', text: 'The pharmacy could not supply this. You were not charged.', tone: 'r' };
    if (st === 'new') { at = 0; title = 'Order sent'; text = 'Waiting for the pharmacy to check stock and send your price.'; }
    else if (st === 'seen') { at = 0; title = 'Pharmacy is checking'; text = 'The pharmacist has seen your order and is preparing your price.'; }
    else if (st === 'quoted') { at = 1; title = 'Your price is ready'; text = 'Medicine ' + naira(o.itemsTotal) + ' + delivery ' + naira(o.deliveryFee) + '. Pay to confirm your order.'; }
    else if (st === 'paid') { at = 2; title = 'Payment received'; text = 'Thank you. Your payment of ' + naira(o.totalDue) + ' was received. The pharmacy is being told to start.'; tone = 'g'; }
    else if (st === 'preparing') { at = 3; title = 'Pharmacist is preparing your order'; text = 'Paid. Your medicine is being checked and packed.'; tone = 'g'; }
    else if (st === 'dispatched' || st === 'ready') {
      var ds = d && d.status;
      if (ds === 'delivered') { at = 5; title = 'Your medicine has arrived'; text = 'Delivered' + (d.updatedAt ? ' ' + new Date(d.updatedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '') + '. Take it exactly as prescribed.'; tone = 'g'; }
      else if (ds === 'picked_up' || ds === 'on_the_way') { at = 4; title = 'Your medicine is on its way'; text = (d.riderName ? d.riderName + ' is bringing it to you.' : 'A rider is bringing it to you.'); tone = 'g'; }
      else if (ds === 'failed') { at = 4; title = 'Delivery problem'; text = 'The rider could not complete the delivery. The pharmacy or ' + (d.logisticsName || 'the delivery company') + ' will call you.'; tone = 'r'; }
      else { at = 3; title = (ds === 'accepted' ? 'Rider assigned' : 'Packed and waiting for a rider'); text = (d && d.logisticsName ? d.logisticsName + ' will pick it up shortly.' : 'A rider will pick it up shortly.'); tone = 'g'; }
    } else { at = 0; title = st; text = ''; }
    return { steps: STEPS, at: at, title: title, text: text, tone: tone };
  }
  // Generic tracker for any delivery doc (lab sample, marketplace parcel).
  var DSTEPS = ['Rider requested', 'Rider assigned', 'Picked up', 'On its way', 'Delivered'];
  function parcelProgress(d) {
    var m = { assigned: 0, accepted: 1, picked_up: 2, on_the_way: 3, delivered: 4, failed: 3 }, at = m[d.status] == null ? 0 : m[d.status], sample = d.kind === 'sample';
    var t = { assigned: ['Waiting for a rider', (d.logisticsName || 'The delivery company') + ' has your request.'], accepted: ['Rider assigned', (d.riderName ? d.riderName + ' is on the job.' : 'A rider is on the job.')],
      picked_up: [sample ? 'Sample collected' : 'Picked up', 'It is with the rider.'], on_the_way: ['On its way', d.riderName ? d.riderName + ' is on the way.' : 'The rider is on the way.'],
      delivered: [sample ? 'Sample delivered to the lab' : 'Delivered', 'Done.'], failed: ['Delivery problem', 'The rider could not finish. You will be called.'] }[d.status] || ['', ''];
    return { steps: DSTEPS, at: at, title: t[0], text: t[1], tone: d.status === 'failed' ? 'r' : (d.status === 'delivered' ? 'g' : 'a') };
  }

  // Progress bar HTML. Class names are styled by the host page (see .trk in pharmacy.html / deliveries.html).
  function tracker(p) {
    var steps = p.steps.map(function (s, i) { return '<li class="' + (p.at === -1 ? '' : (i < p.at ? 'done' : (i === p.at ? 'now' : ''))) + '"><i></i><span>' + esc(s) + '</span></li>'; }).join('');
    return '<div class="trk ' + p.tone + '"><div class="trk-h"><b>' + esc(p.title) + '</b>' + (p.text ? '<span>' + esc(p.text) + '</span>' : '') + '</div>' + (p.at === -1 ? '' : '<ol>' + steps + '</ol>') + '</div>';
  }
  var CSS = '.trk{margin:10px 0 2px;padding:12px;border-radius:14px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1)}.trk.g{border-color:rgba(52,211,153,.5);background:rgba(52,211,153,.09)}.trk.r{border-color:rgba(239,68,68,.55);background:rgba(239,68,68,.1)}' +
    '.trk-h b{display:block;font-size:15px}.trk-h span{display:block;font-size:13px;color:#cbd5e1;margin-top:2px}.trk ol{list-style:none;display:flex;gap:2px;margin:12px 0 0;padding:0}.trk li{flex:1;text-align:center;font-size:10.5px;color:#94a3b8;position:relative}' +
    '.trk li i{display:block;width:12px;height:12px;border-radius:50%;margin:0 auto 5px;background:#334155;position:relative;z-index:1}.trk li::before{content:"";position:absolute;top:5px;left:-50%;width:100%;height:2px;background:#334155}.trk li:first-child::before{display:none}' +
    '.trk li.done i,.trk li.now i{background:#34d399}.trk li.done::before,.trk li.now::before{background:#34d399}.trk li.now i{box-shadow:0 0 0 4px rgba(52,211,153,.25)}.trk li.now,.trk li.done{color:#e2e8f0}';
  function css() { if (document.getElementById('sxd-css')) return; var s = document.createElement('style'); s.id = 'sxd-css'; s.textContent = CSS; document.head.appendChild(s); }

  // Asks the Sentra-X worker whether Paystack really received this payment. Resolves {ok, paid, amount, error}; never rejects.
  function verifyPayment(user, ref) {
    return user.getIdToken().then(function (tok) {
      return fetch('/api/paystack/verify?ref=' + encodeURIComponent(ref), { headers: { Authorization: 'Bearer ' + tok } });
    }).then(function (r) { return r.json().catch(function () { return { ok: false, error: 'bad_response' }; }); })
      .catch(function () { return { ok: false, error: 'offline' }; });
  }

  window.SXD = { ZONES: ZONES, DSTAT: DSTAT, naira: naira, feeFor: feeFor, options: options, medProgress: medProgress, parcelProgress: parcelProgress, tracker: tracker, css: css, verifyPayment: verifyPayment };
})();
