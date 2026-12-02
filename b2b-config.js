/* Sentra-X B2B: organisation types, roles and PROPOSED plans. Shared by b2b.html and partner.html.
 * Prices are a draft for approval (Naira, excl. VAT). Nothing is charged automatically: a plan request creates a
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
  // Founding-partner pilot: the first few organisations pay a reduced rate for a fixed period in return for a named pilot with agreed goals.
  pilot: { discountPct: 50, days: 90, slots: 5 },                              // per extra SMS beyond a plan's bundle
  costModel: { smsCost: 20, infraPerPatient: 5, fixedPlatformShare: 40000 },
  types: { hospital: 'Hospital', clinic: 'Clinic', lab: 'Diagnostic centre / lab', pharmacy: 'Pharmacy', hmo: 'HMO / insurer', workplace: 'School, church or company', gov: 'Government / public health' },
  typeBlurb: {
    clinic:   'Private clinics, specialist practices and primary care centres.',
    hospital: 'General and specialist hospitals, priced by size so a district hospital and a teaching hospital each pay what fits.',
    lab:      'Laboratories and imaging centres, priced by monthly result volume and number of branches.',
    pharmacy: 'Licensed community and hospital pharmacies. Prescriptions are always verified and dispensed by a licensed pharmacist; Sentra-X never prescribes, renews or substitutes medicines.',
    hmo:      'Health maintenance organisations and insurers, priced per enrolled member with a monthly minimum.',
    workplace:'Schools, churches, companies and community groups that want to support the health of their members, staff or congregation.',
    gov:      'State and local health agencies and public programmes. Agreed as a contract, so there is no list price.'
  },
  roles: { owner: 'Owner', admin: 'Admin', staff: 'Staff', billing: 'Billing' },
  plans: {
    clinic_starter: { seg: 'clinic',   name: 'Clinic Starter', price: 120000, unit: 'per month', sms: 100,  patients: 300,   note: '2 staff accounts, 300 linked patients, 100 SMS a month, secure uploads and structured imports.' },
    clinic_plus:    { seg: 'clinic',   name: 'Clinic Plus',    price: 220000, unit: 'per month', sms: 500,  patients: 1500,  note: '6 staff accounts, 1,500 linked patients, 500 SMS a month, caregiver follow-up updates for patients who opt in.' },
    hospital_std:   { seg: 'hospital', name: 'Hospital Standard', price: 450000,  unit: 'per month', sms: 2000, patients: 5000,  note: 'Up to 100 beds, 20 staff accounts, 5,000 linked patients, 2,000 SMS a month, read-only FHIR R4 connection to your EMR.' },
    hospital_plus:  { seg: 'hospital', name: 'Hospital Plus',  price: 1200000, unit: 'per month', sms: 6000, patients: 20000, note: '100 to 300 beds, 60 staff accounts, 20,000 linked patients, 6,000 SMS a month, FHIR and HL7 connections, priority support.' },
    lab_starter:    { seg: 'lab',      name: 'Lab Starter',    price: 110000, unit: 'per month', sms: 300,  patients: 1000,  note: 'One branch, 1,000 results and 300 SMS a month by secure upload or CSV. Extra results \u20A640 each.' },
    lab_connect:    { seg: 'lab',      name: 'Lab Connect',    price: 250000, unit: 'per month', sms: 1500, patients: 5000,  note: 'Up to 3 branches, 5,000 results and 1,500 SMS a month pushed from your LIS by API or HL7. Extra results \u20A630 each.' },
    lab_network:    { seg: 'lab',      name: 'Lab Network',    price: 600000, unit: 'per month', sms: 4000, patients: 25000, note: 'Up to 10 branches, 25,000 results and 4,000 SMS a month, branded patient delivery. Extra results \u20A620 each.' },
    pharmacy_starter: { seg: 'pharmacy', name: 'Pharmacy Starter', price: 35000, unit: 'per month', sms: 100, patients: 200, fixed: 15000, note: '1 outlet, 2 staff accounts, 100 SMS a month, a verified listing and a refill-request inbox as the pharmacy network rolls out.' },
    pharmacy_plus:    { seg: 'pharmacy', name: 'Pharmacy Plus',    price: 90000, unit: 'per month', sms: 400, patients: 500, fixed: 25000, note: 'Up to 5 outlets, 6 staff accounts, 400 SMS a month, medicine and price updates, order and collection tracking as they roll out.' },
    hmo_starter:    { seg: 'hmo',      name: 'HMO Starter',    price: 450,    unit: 'per enrolled member per month', min: 1000000, smsPerMember: 1, note: 'Up to 10,000 members. Minimum \u20A61,000,000 a month. 1 SMS per member a month pooled. Member-consented updates and anonymised adherence insight.' },
    hmo_growth:     { seg: 'hmo',      name: 'HMO Growth',     price: 320,    unit: 'per enrolled member per month', min: 5000000, smsPerMember: 1, note: '10,001 to 50,000 members. Minimum \u20A65,000,000 a month. 1 SMS per member a month pooled. Adds scheduled population reports.' },
    group_starter:  { seg: 'workplace', name: 'Group Starter', price: 100000, unit: 'per month', sms: 200, patients: 200, note: 'Up to 200 members, 2 coordinator accounts, 200 SMS a month, member health reminders and consented group updates.' },
    group_plus:     { seg: 'workplace', name: 'Group Plus',    price: 250000, unit: 'per month', sms: 600, patients: 600, note: 'Up to 600 members, 5 coordinator accounts, 600 SMS a month, scheduled group health summaries.' },
    enterprise:     { seg: 'all',      name: 'Enterprise',     price: null,   unit: 'custom', note: 'Hospital groups over 300 beds, HMOs over 50,000 members, government programmes, multi-site networks, write-back, SLA and dedicated support. From \u20A63,000,000 a month, priced on request.' }
  },
  implementation: [
    { name: 'Standard onboarding (clinic, lab): training and data setup', from: 100000,  note: 'One-time.' },
    { name: 'FHIR R4 read-only connection',    from: 1500000, note: 'One-time. Scoped after a technical call.' },
    { name: 'HL7 v2 / LIS connection',         from: 2000000, note: 'One-time. Scoped after a technical call.' },
    { name: 'HMO member onboarding',           from: 2500000, note: 'One-time. Covers enrolment and consent flow setup.' }
  ]
};
