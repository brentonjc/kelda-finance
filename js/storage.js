// ══════════════════════════════════════════════════════════════
// DATA STORE
// ══════════════════════════════════════════════════════════════
const K={
  tx:'cff_tx',budgets:'cff_budgets',goals:'cff_goals',bills:'cff_bills',
  goalsV1Backup:'cff_goals_v1_backup', // goals as they were before the v2 migration (written once)
  mortgage:'cff_mortgage',ct:'cff_ct',ctcfg:'cff_ctcfg',
  ins:'cff_ins',superdata:'cff_super',pins:'cff_pins',
  categories:'ledger_categories',lbudgets:'ledger_budgets',rules:'ledger_rules',
  recurring:'ledger_recurring',transfers:'cff_transfers',equities:'cff_equities',userconfig:'cff_userconfig',liabilities:'cff_liabilities',
  accounts:'cff_accounts',
  transfersPending:'cff_transfers_pending',
  ctdates:'cff_ct_dates',quickstart:'cff_qs_progress',superAccts:'cff_super_accts',
  billAliases:'cff_bill_aliases',billsDismissed:'cff_bills_dismissed',billsHorizon:'cff_bills_horizon',
  billsNotify:'cff_bills_notify',
  // Tax (Beta) — see js/tax/. Off until opted in (taxcfg.betaEnabled).
  taxcfg:    'cff_tax_cfg',     // { betaEnabled, consentAt, includeTaxInNetWorth, perPerson:{ id:{ firstRunDone, lodgement:{ FY: {...} } } } }
  taxinc:    'cff_tax_income',  // income statement entries per FY per person
  taxess:    'cff_tax_ess',     // { grants:[], vests:[] }
  taxinst:   'cff_tax_inst',    // { FY: { person: { enrolled, method, amount, rate, quarterIncome, payments:[] } } }
  taxcgt:    'cff_tax_cgt',     // scenarios, valuations30Jun2027, lossesCF
  taxassess: 'cff_tax_assess',  // notice-of-assessment entries [{ person, fy, amount, date, paidDate }]
  whatsnew:  'cff_whatsnew',    // { profileId: { start, seen, cardShown:{ver:date}, visited:{page:ver} } }
  // Per-component monthly histories — power the Net Worth breakdown table
  superHist:    'cff_super_history',    // { 'YYYY-MM': { brenton, shelley } }
  mortgageHist: 'cff_mortgage_history', // { 'YYYY-MM': { homeValue, balance } }
  mortgageHistBackup: 'cff_mortgage_history_backup', // the copy kept of it (see nwAdoptOldPropertyTotals)
  eqHist:       'cff_eq_history',       // { 'YYYY-MM': totalValue }
  liabHist:     'cff_liab_history',     // { 'YYYY-MM': totalBalance }
  nwHistOld:    'cff_networth_history', // saved daily totals, no longer used (see nwRetireSavedHistory)
  nwHistBackup: 'cff_networth_history_backup', // { retired, entries } the copy kept of them
  // Monthly closing balance grids (Cash Tracker-style per component)
  propMonthly:  'cff_prop_monthly',     // { propertyId: { 'YYYY-MM': homeValue } }
  superMonthly: 'cff_super_monthly',    // { accountId: { 'YYYY-MM': balance } }
  liabMonthly:  'cff_liab_monthly',     // { liabilityId: { 'YYYY-MM': balance } }
  eqMonthly:    'cff_eq_monthly',       // { 'YYYY-MM': { closing } }
  // Data-health timestamps — power the post-unlock welcome insight cards.
  // Missing = never done → treated as "danger" (expected for a fresh household).
  lastFullBackup: 'kf_last_full_backup', // ISO 'YYYY-MM-DD', set on successful full JSON export
  lastCsvImport:  'kf_last_csv_import',   // ISO 'YYYY-MM-DD', set on successful CSV import
  lastIn:         'kf_last_in',           // { profileId: epoch-ms } — "Last in" meta on profile picker
  // Bank balances read from CSV imports: { v, anchors:{acctId:[{date,cents,batchId,kind}]}, log:[] }
  balanceSync:    'cff_balance_sync',
  // Column choices confirmed on import, per header row: { signature: { map:{header:field}, posSpend, at } }
  csvMaps:        'cff_csv_maps'
};
function load(k){try{return JSON.parse(localStorage.getItem(k)||'null');}catch(e){return null;}}
function save(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){console.warn('Storage unavailable:',e);}}
// save() that reports whether the write landed, for multi-store writes that must roll back on failure.
function saveChecked(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true;}catch(e){console.warn('Storage unavailable:',e);return false;}}
function esc(s){return String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
// Every key this app owns: the cff_/kf_/ledger_/kelda_ prefixes (incl. the Investment
// Property module's kf_ip_*) plus AutoCat's unprefixed learnedMappings. Full Backup and
// Erase All both work from this, so a new feature's data is covered automatically.
const APP_KEY_RE=/^(cff_|kf_|ledger_|kelda_)/;
function isAppKey(k){return !!k&&(APP_KEY_RE.test(k)||k==='learnedMappings');}
function appKeys(store){var out=[];try{store=store||localStorage;for(var i=0;i<store.length;i++){var k=store.key(i);if(isAppKey(k))out.push(k);}}catch(e){}return out;}
