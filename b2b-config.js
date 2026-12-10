/* Sentra-X B2B: organisation types, roles and PROPOSED plans. Shared by b2b.html and partner.html.
 * Prices follow the Sentra-X Forte pricing tier list (Naira, excl. VAT). Hospital, pharmacy, school and company plans are listed per payment
 * with the volume discount already applied (see the tier block at the bottom of this file). Plans marked hidden are superseded and kept only so
 * an existing subscription still shows its name. Nothing is charged automatically: a plan request creates a
 * pending record and the Sentra-X team issues an invoice (same manual-confirm model as paymentClaims). Edit here only.
 * Each plan's "seg" is the organisation type it is sold to ('all' = shown to every type). If you add a plan id here,
 * add it to the plan list in firestore.rules (planRequests) too.
 *
 * COST BASIS (planning assumptions, check each against your own bills before approving prices):
 *   SMS via Termii, DND route: about N20 per SMS all-in (route price, VAT, failed-send retries). Termii does not publish flat rates.
 *   Firebase moves from Spark (free) to Blaze (pay as you go) before partners are onboarded; Cloudflare Workers moves to the paid plan.
 *   Per linked patient infrastructure cost is small (a few naira a month); the real costs are SMS, compliance, security, support and integration work.
 *   Pharmacy plans carry a smaller fixed share (the 'fixed' field) because onboarding is self-serve with no system connection.
 *   SMS beyond a plan's bundle is billed at smsOverage, which is cost plus a margin. */
window.SX_B2B = {
  currency: '\u20A6', annualMonthsPaid: 10,   // pay 10 months, get 12 on annual billing
  smsOverage: 30,

  // Pioneer pharmacies: our first two partner pharmacies join free by invitation only.
  // The plan is never shown publicly or requestable: an admin grants it from the organisation's page in the partner portal.
  pioneer: { slots: 2 },
  costModel: { smsCost: 20, infraPerPatient: 5, fixedPlatformShare: 40000 },
  // Sentra-X's share of each pharmacy and lab sale (medicines, tests and the lab technician's home-visit fee). Delivery fees are not part of it.
  // EDIT THIS NUMBER: 10 is a placeholder.
  commissionPct: 10,
  types: { hospital: 'Hospital', clinic: 'Clinic or home-care provider', lab: 'Diagnostic centre / lab', pharmacy: 'Pharmacy', hmo: 'HMO / insurer', workplace: 'School, church or company', gov: 'Government / public health', logistics: 'Logistics / delivery company' },
  typeBlurb: {
    clinic:   'Private clinics, specialist practices, primary care centres and home-care nursing providers.',
    hospital: 'General and specialist hospitals, priced by size so a district hospital and a teaching hospital each pay what fits.',
    lab:      'Laboratories and imaging centres, priced by monthly result volume and number of branches.',
    logistics:'Dispatch and courier companies that deliver medicines, marketplace orders and lab samples across Bayelsa. You set your own prices by area and manage your riders from your own dashboard.',
    pharmacy: 'Licensed community and hospital pharmacies. Prescriptions are always verified and dispensed by a licensed pharmacist; Sentra-X never prescribes, renews or substitutes medicines.',
    hmo:      'Health maintenance organisations and insurers, priced per enrolled member with a monthly minimum.',
    workplace:'Schools, churches, companies and community groups that want to support the health of their members, staff or congregation.',
    gov:      'State and local health agencies and public programmes. Agreed as a contract, so there is no list price.'
  },
  roles: { owner: 'Owner', admin: 'Admin', staff: 'Staff', billing: 'Billing' },
  plans: {
    clinic_starter: { seg: 'clinic',   name: 'Clinic Starter', price: 400000, unit: 'per month', sms: 100,  patients: 300,   note: '2 staff accounts, 300 linked patients, 100 SMS a month, secure uploads and structured imports.' },
    clinic_plus:    { seg: 'clinic',   name: 'Clinic Plus',    price: 750000, unit: 'per month', sms: 500,  patients: 1500,  note: '6 staff accounts, 1,500 linked patients, 500 SMS a month, caregiver follow-up updates for patients who opt in.' },
    hospital_std:   { seg: 'hospital', hidden: true, name: 'Hospital Standard', price: 450000,  unit: 'per month', sms: 2000, patients: 5000,  note: 'Up to 100 beds, 20 staff accounts, 5,000 linked patients, 2,000 SMS a month, read-only FHIR R4 connection to your EMR.' },
    hospital_plus:  { seg: 'hospital', hidden: true, name: 'Hospital Plus',  price: 1200000, unit: 'per month', sms: 6000, patients: 20000, note: '100 to 300 beds, 60 staff accounts, 20,000 linked patients, 6,000 SMS a month, FHIR and HL7 connections, priority support.' },
    lab_starter:    { seg: 'lab',      name: 'Lab Starter',    price: 400000, unit: 'per month', sms: 300,  patients: 1000,  note: 'One branch, 1,000 results and 300 SMS a month by secure upload or CSV. Extra results \u20A640 each.' },
    lab_connect:    { seg: 'lab',      name: 'Lab Connect',    price: 850000, unit: 'per month', sms: 1500, patients: 5000,  note: 'Up to 3 branches, 5,000 results and 1,500 SMS a month pushed from your LIS by API or HL7. Extra results \u20A630 each.' },
    lab_network:    { seg: 'lab',      name: 'Lab Network',    price: 2000000, unit: 'per month', sms: 4000, patients: 25000, note: 'Up to 10 branches, 25,000 results and 4,000 SMS a month, branded patient delivery. Extra results \u20A620 each.' },
    pharmacy_starter: { seg: 'pharmacy', hidden: true, name: 'Pharmacy Starter', price: 35000, unit: 'per month', sms: 100, patients: 200, fixed: 15000, note: '1 outlet, 2 staff accounts, 100 SMS a month, a verified listing and a refill-request inbox as the pharmacy network rolls out.' },
    pharmacy_plus:    { seg: 'pharmacy', hidden: true, name: 'Pharmacy Plus',    price: 90000, unit: 'per month', sms: 400, patients: 500, fixed: 25000, note: 'Up to 5 outlets, 6 staff accounts, 400 SMS a month, medicine and price updates, order and collection tracking as they roll out.' },
    hmo_starter:    { seg: 'hmo',      name: 'HMO Starter',    price: 450,    unit: 'per enrolled member per month', min: 1000000, smsPerMember: 1, note: 'Up to 10,000 members. Minimum \u20A61,000,000 a month. 1 SMS per member a month pooled. Member-consented updates and anonymised adherence insight.' },
    hmo_growth:     { seg: 'hmo',      name: 'HMO Growth',     price: 320,    unit: 'per enrolled member per month', min: 5000000, smsPerMember: 1, note: '10,001 to 50,000 members. Minimum \u20A65,000,000 a month. 1 SMS per member a month pooled. Adds scheduled population reports.' },
    group_starter:  { seg: 'workplace', hidden: true, name: 'Group Starter', price: 100000, unit: 'per month', sms: 200, patients: 200, note: 'Up to 200 members, 2 coordinator accounts, 200 SMS a month, member health reminders and consented group updates.' },
    group_plus:     { seg: 'workplace', hidden: true, name: 'Group Plus',    price: 250000, unit: 'per month', sms: 600, patients: 600, note: 'Up to 600 members, 5 coordinator accounts, 600 SMS a month, scheduled group health summaries.' },
    enterprise:     { seg: 'all',      name: 'Enterprise',     price: null,   unit: 'custom', note: 'Hospital groups over 300 beds, HMOs over 50,000 members, government programmes, multi-site networks, write-back, SLA and dedicated support. From \u20A63,000,000 a month, priced on request.' }
  },
  implementation: [
    { name: 'Standard onboarding (clinic, lab): training and data setup', from: 100000,  note: 'One-time.' },
    { name: 'FHIR R4 read-only connection',    from: 1500000, note: 'One-time. Scoped after a technical call.' },
    { name: 'HL7 v2 / LIS connection',         from: 2000000, note: 'One-time. Scoped after a technical call.' },
    { name: 'HMO member onboarding',           from: 2500000, note: 'One-time. Covers enrolment and consent flow setup.' }
  ]
};

/* ---- Tiered plans: hospitals, pharmacies, schools and companies. ----
 * Each plan is the fee PER PAYMENT after the volume discount, billed every `every` months (1 monthly, 2 bimonthly, 3 quarterly, 6 semi-annual,
 * 12 annual). `gross` is the list amount before discount. No plan is priced below N400,000 per payment, except pharmacy plans (priced by the
 * number of medicines listed) and the free, invite-only Pioneer Pharmacy.
 * `includes` is the list shown on the plan card: the first line is the size of organisation the tier is for. Only list what Sentra-X can deliver. */
(function (C) {
  var UNIT = { 1: 'per month', 2: 'every 2 months', 3: 'every 3 months', 6: 'every 6 months', 12: 'per year' };
  var CYCLE = { 1: 'monthly', 2: 'bimonthly', 3: 'quarterly', 6: 'semiannual', 12: 'annual' };
  var WORD = { 1: 'monthly', 2: 'every 2 months', 3: 'quarterly', 6: 'every 6 months', 12: 'annually' };
  function n(v) { return C.currency + Number(v).toLocaleString('en-NG'); }
  function add(id, seg, group, name, gross, disc, every, includes) {
    var fee = Math.round(gross * (100 - disc) / 100), yearly = fee * 12 / every;
    var pay = (disc ? n(gross) + ' less ' + disc + '% = ' + n(fee) + ' ' : n(fee) + ' ') + 'paid ' + WORD[every] + (every === 12 ? '.' : ', ' + n(yearly) + ' a year.');
    C.plans[id] = { seg: seg, group: group, name: name, price: fee, gross: gross, discountPct: disc, every: every, unit: UNIT[every], cycle: CYCLE[every], yearly: yearly,
      includes: includes, pay: pay, note: includes[0] + '. ' + pay };
  }
  var HOSP = ['Patient-consented sharing of records', 'Secure document uploads and structured imports', 'Caregiver follow-up updates for patients who opt in'];
  add('hospital_t1', 'hospital', 'hospital', 'Hospital 1-50 patients', 450000, 5, 1, ['Up to 50 linked patients', '10 staff accounts', '500 SMS a month'].concat(HOSP, ['Email support']));
  add('hospital_t2', 'hospital', 'hospital', 'Hospital 51-150 patients', 1500000, 7.5, 2, ['51 to 150 linked patients', '25 staff accounts', '1,500 SMS a month'].concat(HOSP, ['Monthly adherence and alert summary', 'Priority email support']));
  add('hospital_t3', 'hospital', 'hospital', 'Hospital 151+ patients', 3300000, 10, 3, ['151 or more linked patients', '60 staff accounts', '4,000 SMS a month'].concat(HOSP, ['Monthly adherence and alert summary', 'EMR connection available (one-time setup fee applies)', 'Priority support with a named contact']));

  C.plans.pharmacy_pioneer = { seg: 'pharmacy', group: 'pharmacy', pioneer: true, invite: true, name: 'Pioneer Pharmacy', price: 0, unit: 'pioneer partners', cycle: 'monthly',
    includes: ['No plan fee for pioneer partners', '1 outlet and 3 staff accounts', '200 SMS a month', 'Founding Pioneer Pharmacy badge on your listing', 'Verified Sentra-X partner pharmacy listing',
      'Listed in the Sentra-X marketplace once the partnership goes live, so patients can get their medicines from you', 'Refill-request inbox as the pharmacy network rolls out',
      'Prescriptions always verified and dispensed by your pharmacist', 'Priority onboarding and support'],
    pay: 'Free for our ' + C.pioneer.slots + ' pioneer pharmacy partners, by invitation. Terms are set out in the partnership agreement.',
    note: 'Free for our ' + C.pioneer.slots + ' pioneer pharmacy partners, with a marketplace listing once the partnership goes live.' };
  var PHARM = ['1 outlet and 3 staff accounts', '200 SMS a month', 'Verified Sentra-X partner pharmacy listing', 'Refill-request inbox as the pharmacy network rolls out', 'Medicine availability and price updates as they roll out', 'Prescriptions always verified and dispensed by your pharmacist', 'Email support'];
  // Pharmacies pay by how many medicines they list in the Sentra-X marketplace. The yearly price is 12 months of the monthly price.
  function drugTier(id, name, scope, monthly) {
    const pay = n(monthly) + ' a month, or ' + n(monthly * 12) + ' a year.';
    C.plans[id] = { seg: 'pharmacy', group: 'pharmacy', name: name, price: monthly, priceYearly: monthly * 12, unit: 'per month', includes: [scope].concat(PHARM), pay: pay, note: scope + '. ' + pay };
  }
  drugTier('pharmacy_t1', 'Pharmacy up to 100 medicines', 'List up to 100 medicines in the Sentra-X marketplace', 36000);
  drugTier('pharmacy_t2', 'Pharmacy 101-500 medicines', 'List 101 to 500 medicines in the Sentra-X marketplace', 72000);
  drugTier('pharmacy_t3', 'Pharmacy 501-2,000 medicines', 'List 501 to 2,000 medicines in the Sentra-X marketplace', 120000);

  var GRP = ['Health reminders for members', 'Consented group health updates', 'Blood pressure and heart-rate records for each member'];
  add('school_t1', 'workplace', 'school', 'School 1-25 staff', 440000, 5, 1, ['Up to 25 staff members', '3 coordinator accounts', '300 SMS a month'].concat(GRP, ['Email support']));
  add('school_t2', 'workplace', 'school', 'School 26-100 staff', 1300000, 7.5, 2, ['26 to 100 staff members', '6 coordinator accounts', '1,000 SMS a month'].concat(GRP, ['Scheduled group health summaries', 'Priority email support']));
  add('school_t3', 'workplace', 'school', 'School 101+ staff', 2700000, 10, 3, ['101 or more staff members', '12 coordinator accounts', '2,500 SMS a month'].concat(GRP, ['Scheduled group health summaries', 'Priority support with a named contact']));

  add('company_t1', 'workplace', 'company', 'Company 1-10', 410000, 2, 1, ['Up to 10 people', '2 coordinator accounts', '300 SMS a month'].concat(GRP, ['Email support']));
  add('company_t2', 'workplace', 'company', 'Company 11-50', 1600000, 5, 2, ['11 to 50 people', '4 coordinator accounts', '1,000 SMS a month'].concat(GRP, ['Scheduled group health summaries', 'Email support']));
  add('company_t3', 'workplace', 'company', 'Company 51-200', 4500000, 5.5, 3, ['51 to 200 people', '6 coordinator accounts', '3,000 SMS a month'].concat(GRP, ['Scheduled group health summaries', 'Priority email support']));
  add('company_t4', 'workplace', 'company', 'Company 201-500', 9000000, 6, 3, ['201 to 500 people', '10 coordinator accounts', '8,000 SMS a month'].concat(GRP, ['Scheduled group health summaries', 'Onboarding session for your team', 'Priority support']));
  add('company_t5', 'workplace', 'company', 'Company 501-1,000', 16500000, 6.8, 3, ['501 to 1,000 people', '15 coordinator accounts', '15,000 SMS a month'].concat(GRP, ['Scheduled group health summaries', 'Onboarding session for your team', 'Priority support with a named contact']));
  add('company_t6', 'workplace', 'company', 'Company 1,001-5,000', 72000000, 7.9, 6, ['1,001 to 5,000 people', '30 coordinator accounts', '50,000 SMS a month'].concat(GRP, ['Scheduled population reports', 'Onboarding for your team and sites', 'Priority support with a named contact']));
  add('company_t7', 'workplace', 'company', 'Company 5,001-10,000', 120000000, 8.5, 6, ['5,001 to 10,000 people', '50 coordinator accounts', '100,000 SMS a month'].concat(GRP, ['Scheduled population reports', 'Onboarding for your team and sites', 'Priority support with a named contact']));
  add('company_t8', 'workplace', 'company', 'Company 10,001+', 360000000, 10, 12, ['10,001 or more people', '100 coordinator accounts', '200,000 SMS a month'].concat(GRP, ['Scheduled population reports', 'Onboarding for your team and sites', 'Priority support with a named contact']));

  // Clinic and lab plans keep their own prices; the same facts are listed as ticks so every card reads the same way.
  var P = C.plans;
  P.clinic_starter.includes = ['2 staff accounts', '300 linked patients', '100 SMS a month', 'Secure uploads and structured imports', 'Patient-consented sharing of records'];
  P.clinic_plus.includes    = ['6 staff accounts', '1,500 linked patients', '500 SMS a month', 'Secure uploads and structured imports', 'Caregiver follow-up updates for patients who opt in'];
  P.lab_starter.includes    = ['1 branch', '1,000 results and 300 SMS a month', 'Delivery by secure upload or CSV', 'Results marked lab-verified in the patient\u2019s Medical Passport', 'Extra results ' + n(40) + ' each'];
  P.lab_connect.includes    = ['Up to 3 branches', '5,000 results and 1,500 SMS a month', 'Pushed from your LIS by API or HL7', 'Results marked lab-verified in the patient\u2019s Medical Passport', 'Extra results ' + n(30) + ' each'];
  P.lab_network.includes    = ['Up to 10 branches', '25,000 results and 4,000 SMS a month', 'Branded patient delivery', 'Results marked lab-verified in the patient\u2019s Medical Passport', 'Extra results ' + n(20) + ' each'];
  // Documents the Sentra-X team checks before verifying an organisation. `number` is the label for the number to type in, `expiry` asks for an
  // expiry date, `file` means a photo or PDF is required. The ids must match the list in firestore.rules (documents).
  C.documents = {
    hospital: [
      { id: 'cac', name: 'CAC Registration Certificate', why: 'Proof the hospital is a registered business', number: 'CAC / RC number', expiry: false, file: true },
      { id: 'facility', name: 'Medical Facility License', why: 'Current license to operate as a hospital or clinic', number: 'Licence number', expiry: true, file: true },
      { id: 'director', name: 'Medical Director\u2019s License', why: 'Valid Medical and Dental Council of Nigeria (MDCN) practicing license', number: 'MDCN number', expiry: true, file: true },
      { id: 'tin', name: 'Tax Identification Number (TIN)', why: 'For payment and invoicing', number: 'TIN', expiry: false, file: false }
    ],
    pharmacy: [
      { id: 'cac', name: 'CAC Registration Certificate', why: 'Proof the pharmacy is registered', number: 'CAC / RC number', expiry: false, file: true },
      { id: 'premises', name: 'Pharmacists Council of Nigeria (PCN) Premises License', why: 'License for the pharmacy shop', number: 'Premises licence number', expiry: true, file: true },
      { id: 'superintendent', name: 'Superintendent Pharmacist\u2019s PCN License', why: 'Valid annual practicing license of the pharmacist in charge', number: 'PCN licence number', expiry: true, file: true },
      { id: 'tin', name: 'Tax Identification Number (TIN)', why: 'For payment and invoicing', number: 'TIN', expiry: false, file: false }
    ],
    clinic: [
      { id: 'cac', name: 'CAC Registration Certificate', why: 'Proof the clinic is a registered business', number: 'CAC / RC number', expiry: false, file: true },
      { id: 'facility', name: 'Medical Facility License', why: 'Current state license to operate a clinic or practice', number: 'Licence number', expiry: true, file: true },
      { id: 'director', name: 'Lead Doctor\u2019s License', why: 'Valid Medical and Dental Council of Nigeria (MDCN) practicing license', number: 'MDCN number', expiry: true, file: true }
    ],
    lab: [
      { id: 'cac', name: 'CAC Registration Certificate', why: 'Proof the laboratory is a registered business', number: 'CAC / RC number', expiry: false, file: true },
      { id: 'facility', name: 'MLSCN Laboratory License', why: 'Medical Laboratory Science Council of Nigeria (MLSCN) licence to operate', number: 'Licence number', expiry: true, file: true },
      { id: 'director', name: 'Lead Laboratory Scientist\u2019s License', why: 'Valid MLSCN practicing license of the person in charge', number: 'MLSCN number', expiry: true, file: true }
    ],
    hmo: [
      { id: 'cac', name: 'CAC Registration Certificate', why: 'Proof the organisation is a registered business', number: 'CAC / RC number', expiry: false, file: true },
      { id: 'facility', name: 'NHIA or NAICOM Operating License', why: 'Current licence to operate as an HMO or insurer', number: 'Licence number', expiry: true, file: true },
      { id: 'tin', name: 'Tax Identification Number (TIN)', why: 'For payment and invoicing', number: 'TIN', expiry: false, file: false }
    ],
    logistics: [
      { id: 'cac', name: 'CAC Registration Certificate', why: 'Proof the logistics company is a registered business', number: 'CAC / RC number', expiry: false, file: true },
      { id: 'tin', name: 'Tax Identification Number (TIN)', why: 'For payment and invoicing', number: 'TIN', expiry: false, file: false }
    ],
    workplace: [
      { id: 'cac', name: 'CAC or Ministry of Education Registration', why: 'Proof the school, church or company is a registered body', number: 'Registration number', expiry: false, file: true }
    ]
  };
  // What a partner gets once verified. Shown on the portal Overview so every organisation sees its benefits from day one.
  C.benefits = {
    pharmacy: ['A verified partner listing patients can find in the Sentra-X app', 'Refill requests from patients, with a status reply (ready, not available) you send back', 'Medicine availability you control, so patients do not make wasted trips', 'Your own patient code: patients who enter it become linked care-partner patients'],
    hospital: ['Home-care dashboard: follow discharged patients, record vital signs at home visits and see danger signs in one place', 'A care code per patient so they and their family see the readings, with consent they can withdraw', 'Order home lab tests from partner labs and receive the results in the patient record', 'Export to your EMR as standard HL7 FHIR, so Sentra-X sits beside your EMR instead of replacing it', 'Verified staff accounts with roles, and an audit trail'],
    clinic:   ['Home-care dashboard for nurses and doctors: vital signs at every home visit, with danger signs flagged', 'A care code per patient so they and their family see the readings, with consent they can withdraw', 'Order home lab tests from partner labs and receive the results in the patient record', 'Export to any EMR as standard HL7 FHIR', 'Verified staff accounts with roles, and an audit trail'],
    lab:      ['A verified listing patients and home-care teams can find, with your test menu and prices', 'Home sample collection requests from patients and nurses, with scheduling you control', 'Results sent straight to the patient and their care team', 'Delivery by secure upload, CSV or API, and an audit trail'],
    logistics:['Your own dashboard: every delivery from pharmacies, the marketplace and lab tests assigned to you in one place','Set your pricing tiers by area across Bayelsa; patients see your price before they pay','Assign riders and update each delivery so patients see Rider assigned, On its way and Arrived','Delivery fees are paid by the patient in the app at checkout'],
    hmo:      ['Your own member code so enrolled members can link to you', 'Consented adherence and alert updates, with no access to private records', 'Anonymised insight across your members', 'A single place to manage staff and billing'],
    workplace:['Your own member code for staff, students or congregation', 'Health reminders and consented summaries for your group', 'Coordinator accounts with roles', 'Group quest challenges on Sentra Quest'],
    gov:      ['Programme-level onboarding agreed as a contract', 'Anonymised public-health insight', 'Dedicated support']
  };
  // keep Enterprise last
  var e = C.plans.enterprise; delete C.plans.enterprise; C.plans.enterprise = e;
})(window.SX_B2B);
