// ══════════════════════════════════════════════════════════════
// DATA STORE
// ══════════════════════════════════════════════════════════════
const K={
  tx:'cff_tx',budgets:'cff_budgets',goals:'cff_goals',bills:'cff_bills',
  goalsV1Backup:'cff_goals_v1_backup', // goals as they were before the v2 migration (written once)
  mortgage:'cff_mortgage',ct:'cff_ct',ctcfg:'cff_ctcfg',
  ins:'cff_ins',superdata:'cff_super',pins:'cff_pins',
  insNeeds:'cff_ins_needs', // Insurance needs analysis inputs: { b:{ field: value }, s:{…} } (strings as typed)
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
// Saves report failures instead of swallowing them. Browser storage holds about 5 MB,
// and when it's full a write fails: before, Kelda only logged it, so changes vanished
// on the next load with no warning. A save is also refused while another tab has
// changed Kelda's data, so this tab can't overwrite it with older figures.
function save(k,v){return saveChecked(k,v);}
// save() that reports whether the write landed, for multi-store writes that must roll back on failure.
function saveChecked(k,v){if(typeof kfStaleTab!=='undefined'&&kfStaleTab){kfShowDataBanner('stale');return false;}try{localStorage.setItem(k,JSON.stringify(v));if(k==='cff_transfers'&&typeof kcInvalidatePairs==='function')kcInvalidatePairs();return true;}catch(e){console.warn('Storage unavailable:',e);if(typeof kfShowDataBanner==='function')kfShowDataBanner('full');return false;}}

// ── Data safety: one banner for a failed save or a change from another tab ──
var kfStaleTab=false, kfBannerShown=null;
var KF_BANNER_TEXT={
  full:'Kelda couldn’t save your last change. This browser’s storage for Kelda may be full. Back up now, then remove old data you don’t need.',
  stale:'Kelda was changed in another tab or window. Reload to see the latest data. Until then, changes here aren’t saved, so nothing is overwritten.'
};
function kfShowDataBanner(kind){
  if(kfBannerShown===kind||typeof document==='undefined'||!document.createElement||!document.body)return;
  kfBannerShown=kind;
  var old=document.getElementById('kf-data-banner');if(old&&old.remove)old.remove();
  var el=document.createElement('div');
  el.id='kf-data-banner';el.className='kf-data-banner';el.setAttribute('role','alert');
  var msg=document.createElement('span');msg.textContent=KF_BANNER_TEXT[kind]||'';el.appendChild(msg);
  var btn=document.createElement('button');btn.className='kf-data-banner-btn';
  if(kind==='stale'){btn.textContent='Reload';btn.onclick=function(){location.reload();};}
  else{btn.textContent='Back up now';btn.onclick=function(){if(typeof exportFullBackup==='function')exportFullBackup();};}
  el.appendChild(btn);
  document.body.appendChild(el);
}
// Another tab wrote one of Kelda's keys (the storage event only fires in other tabs)
// Keys of the Investment Property tool, which runs in a frame on the same page, are left
// out: its saves fire this event in this tab too, and this tab never writes them.
function kfOnStorageEvent(e){
  if(!e||(e.key!==null&&(!isAppKey(e.key)||/^kf_ip_/.test(e.key))))return;
  try{if(e.storageArea&&e.storageArea!==localStorage)return;}catch(x){}
  kfStaleTab=true;kfShowDataBanner('stale');
}
if(typeof window!=='undefined'&&window.addEventListener){window.addEventListener('storage',kfOnStorageEvent);}

// Ask the browser to keep Kelda's data. Without this, Safari can clear a site's storage
// after 7 days without a visit unless the site is added to the Home Screen.
var kfPersisted=null;
function kfRequestPersist(){
  try{
    var st=typeof navigator!=='undefined'&&navigator.storage;
    if(!st||!st.persist)return Promise.resolve(null);
    return (st.persisted?st.persisted():Promise.resolve(false)).then(function(already){
      return already?true:st.persist();
    }).then(function(ok){kfPersisted=!!ok;return kfPersisted;}).catch(function(){return null;});
  }catch(e){return Promise.resolve(null);}
}

// How much of browser storage Kelda uses. Browsers keep about 5 MB for this kind of
// storage; strings are stored as UTF-16, so each character takes 2 bytes.
var KF_STORAGE_LIMIT=5*1024*1024;
function kfStorageUsed(store){
  var bytes=0;
  try{store=store||localStorage;appKeys(store).forEach(function(k){var v=store.getItem(k)||'';bytes+=(k.length+v.length)*2;});}catch(e){}
  return bytes;
}
function kfStorageShare(store){return kfStorageUsed(store)/KF_STORAGE_LIMIT;}
function kfFmtMB(bytes){return (bytes/1048576).toFixed(1)+' MB';}
// At sign-in: ask to keep the data, and warn once storage is 80% full.
function kfCheckStorage(){
  kfRequestPersist();
  var used=kfStorageUsed();
  if(used/KF_STORAGE_LIMIT>=0.8){
    KF_BANNER_TEXT.nearly='Kelda is using '+kfFmtMB(used)+' of about 5 MB that this browser allows. Back up now, so you have a copy if it fills up.';
    kfShowDataBanner('nearly');
  }
}
function esc(s){return String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
// For text inside a single-quoted JS string in an HTML attribute, e.g. onclick="f('…')".
// esc() alone isn't enough there: the browser decodes &#39; back to ' before the JS runs.
function jsq(s){return esc(String(s??'').replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/\r/g,'\\r').replace(/\n/g,'\\n'));}
// Every key this app owns: the cff_/kf_/ledger_/kelda_ prefixes (incl. the Investment
// Property module's kf_ip_*) plus AutoCat's unprefixed learnedMappings. Full Backup and
// Erase All both work from this, so a new feature's data is covered automatically.
const APP_KEY_RE=/^(cff_|kf_|ledger_|kelda_)/;
function isAppKey(k){return !!k&&(APP_KEY_RE.test(k)||k==='learnedMappings');}
function appKeys(store){var out=[];try{store=store||localStorage;for(var i=0;i<store.length;i++){var k=store.key(i);if(isAppKey(k))out.push(k);}}catch(e){}return out;}
