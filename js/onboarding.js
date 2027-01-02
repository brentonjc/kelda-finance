// ══════════════════════════════════════════════════════════════
// ONBOARDING — first launch, in the calm style
//   Four screens: Welcome, You, PIN, First import.
//   Setting the PIN saves everything and signs the person in through
//   login.js loginAfterSetup() → auth.js unlock(), so the first visit has no
//   splash, no second PIN entry and no "Welcome back" screen.
//   The first import names or picks the account, then hands the file to the
//   real Upload page (export.js csvProcess) with that account preset; once the
//   rows are saved the app goes to Home.
//   Shown only while kf_onboarding_complete isn't 'true' (early-hide script in
//   index.html). "Re-run setup" in Settings calls obRelaunch().
//   House style: string concatenation, try/catch around localStorage.
// ══════════════════════════════════════════════════════════════

var OB_STEPS = ['welcome', 'you', 'pin', 'import'];
var OB_PIN_LEN = 4;
var OB_FIRST_ACCOUNT = 'Everyday account';

// One-tap account types on the import step. acctType values match the Bank accounts
// page's own list (cash.js ctAddAccount), so card signs, savings and offset rules apply.
// A home loan isn't here: loans live on Mortgage and Debts, not in Bank accounts.
var OB_ACCT_TYPES = [
  { type: 'Everyday', label: 'Everyday', name: 'Everyday account', icon: 'building-bank' },
  { type: 'Savings', label: 'Savings', name: 'Savings account', icon: 'coin' },
  { type: 'Credit Card', label: 'Credit card', name: 'Credit card', icon: 'credit-card' },
  { type: 'Offset', label: 'Offset', name: 'Offset account', icon: 'home' },
  { type: 'Other', label: 'Other', name: 'Other account', icon: 'wallet' },
];
function obTypeInfo(type) { return OB_ACCT_TYPES.filter(function(t) { return t.type === type; })[0] || OB_ACCT_TYPES[0]; }
var OB_SETUP_KEY = 'cff_home_setup';   // Home's setup card; read by js/pages/home.js
// The four accounts data.js makes when there are none. A new device has only these.
var OB_DEFAULT_ACCOUNTS = { offset: 'Offset Account', home: 'Joint Transaction', sav1: 'Savings Account 1', sav2: 'Savings Account 2' };

function obFresh() {
  return { step: 'welcome', name: '', partner: false, partnerName: '', pinBuf: '', pinFirst: '',
    relaunch: false, freshAccounts: false, accountsWritten: false, saving: false, acctType: 'Everyday', nameTouched: false };
}
var ob = obFresh();

function obGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function obSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
function obDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
function obJSON(k, fallback) { try { var v = JSON.parse(obGet(k) || 'null'); return v == null ? fallback : v; } catch (e) { return fallback; } }
function obEl(id) { return document.getElementById(id); }
function obEsc(s) { return typeof esc === 'function' ? esc(s) : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function obToday() { return typeof today === 'function' ? today() : new Date().toISOString().slice(0, 10); }

function obIsComplete() { return obGet('kf_onboarding_complete') === 'true'; }

// A new device: only data.js's four placeholder accounts (or none) and no transactions.
function obAccountsUntouched() {
  var tx = obJSON(typeof K !== 'undefined' && K.tx ? K.tx : 'cff_tx', []);
  if (tx && tx.length) return false;
  var accts = obJSON(typeof K !== 'undefined' && K.accounts ? K.accounts : 'cff_accounts', []);
  if (!accts.length) return true;
  return accts.length === 4 && accts.every(function(a) { return a && OB_DEFAULT_ACCOUNTS[a.id] === a.name; });
}

// ── Init ──────────────────────────────────────────────────────
function obInit() {
  var ov = obEl('onboarding-overlay');
  if (obIsComplete()) {
    if (ov) ov.hidden = true;
    document.documentElement.removeAttribute('data-ob-active');
    return false;
  }
  ob = obFresh();
  ob.freshAccounts = obAccountsUntouched();
  obPrefill();
  if (ov) ov.hidden = false;
  document.documentElement.setAttribute('data-ob-active', '1');
  obShow('welcome', true);
  return true;
}

// Re-run from Settings: the same flow, nothing wiped. Accounts and data stay as they are.
function obRelaunch() {
  ob = obFresh();
  ob.relaunch = true;
  obDel('kf_onboarding_complete');
  obPrefill();
  var ov = obEl('onboarding-overlay');
  if (ov) { ov.hidden = false; ov.scrollTop = 0; }
  document.documentElement.setAttribute('data-ob-active', '1');
  if (typeof closeMobMenu === 'function') { try { closeMobMenu(); } catch (e) {} }
  obShow('welcome');
}

// Names already saved (a re-run) fill the You screen, so nothing is lost by accident.
function obPrefill() {
  var uc = obJSON('cff_userconfig', {}) || {};
  ob.name = obGet('kf_user_name') || (ob.relaunch ? (uc.p1name || '') : '');
  var p2 = ob.relaunch && (typeof secondUserOn === 'function' ? secondUserOn(uc, obJSON('cff_pins', {})) : !!uc.p2enabled);
  ob.partner = !!p2;
  ob.partnerName = p2 ? String(uc.p2name || obGet('kf_user2_name') || '') : '';
  var n = obEl('ob-name'); if (n) n.value = ob.name;
  var pn = obEl('ob-partner-name'); if (pn) pn.value = ob.partnerName;
  obPaintPartner();
  ['ob-name-err', 'ob-partner-err', 'ob-pin-err', 'ob-import-err'].forEach(function(id) { var e = obEl(id); if (e) e.textContent = ''; });
  obPinReset();
}

// ── Navigation ────────────────────────────────────────────────
function obShow(step, noFocus) {
  if (OB_STEPS.indexOf(step) < 0) return;
  ob.step = step;
  document.querySelectorAll('#onboarding-overlay [data-ob-step]').forEach(function(s) {
    s.hidden = s.getAttribute('data-ob-step') !== step;
  });
  var ov = obEl('onboarding-overlay');
  if (ov) { ov.setAttribute('data-step', step); ov.scrollTop = 0; }
  var i = OB_STEPS.indexOf(step);
  var dots = obEl('ob-dots');
  if (dots) {
    dots.setAttribute('aria-label', 'Step ' + (i + 1) + ' of ' + OB_STEPS.length);
    dots.innerHTML = OB_STEPS.map(function(s, j) { return '<i' + (j === i ? ' class="on"' : '') + '></i>'; }).join('');
  }
  if (step === 'pin') obPinReset();
  if (step === 'import') obRenderImport();
  if (!noFocus) {
    var h = obEl('ob-h-' + step);
    if (h) setTimeout(function() { try { h.focus({ preventScroll: true }); } catch (e) { h.focus(); } }, 30);
  }
}
function obBack() {
  var i = OB_STEPS.indexOf(ob.step);
  if (i > 0) obShow(OB_STEPS[i - 1]);
}
function obStart() { obShow('you'); }

// ── 2 · You ───────────────────────────────────────────────────
function obTogglePartner(on) {
  ob.partner = typeof on === 'boolean' ? on : !ob.partner;
  obPaintPartner();
  if (ob.partner) { var f = obEl('ob-partner-name'); if (f) setTimeout(function() { f.focus(); }, 30); }
}
function obPaintPartner() {
  var sw = obEl('ob-partner-switch');
  if (sw) sw.setAttribute('aria-checked', String(!!ob.partner));
  var wrap = obEl('ob-partner-wrap');
  if (wrap) wrap.hidden = !ob.partner;
}
function obFieldError(inputId, errId, msg) {
  var e = obEl(errId); if (e) e.textContent = msg || '';
  var i = obEl(inputId);
  if (i) { if (msg) { i.setAttribute('aria-invalid', 'true'); i.focus(); } else i.removeAttribute('aria-invalid'); }
}
function obSubmitYou() {
  var name = String((obEl('ob-name') || {}).value || '').trim();
  if (!name) { obFieldError('ob-name', 'ob-name-err', 'Please enter your first name.'); return false; }
  obFieldError('ob-name', 'ob-name-err', '');
  var pn = String((obEl('ob-partner-name') || {}).value || '').trim();
  if (ob.partner && !pn) { obFieldError('ob-partner-name', 'ob-partner-err', 'Please enter their name, or turn sharing off.'); return false; }
  obFieldError('ob-partner-name', 'ob-partner-err', '');
  ob.name = name.slice(0, 40);
  ob.partnerName = ob.partner ? pn.slice(0, 40) : '';
  obShow('pin');
  return true;
}

// ── 3 · PIN ───────────────────────────────────────────────────
function obPinReset() { ob.pinBuf = ''; ob.pinFirst = ''; obPinPaint(); }
function obPinPaint(error) {
  var lbl = obEl('ob-pin-label');
  if (lbl) lbl.textContent = ob.pinFirst ? 'Type it again to confirm, then you’re in' : 'Tap four numbers, or type them';
  var h = obEl('ob-h-pin');
  if (h) h.textContent = ob.pinFirst ? 'Confirm your PIN' : 'Choose a PIN';
  var dots = obEl('ob-pin-dots');
  if (dots) {
    var html = '';
    for (var i = 0; i < OB_PIN_LEN; i++) html += '<i' + (i < ob.pinBuf.length ? ' class="f"' : '') + '></i>';
    dots.innerHTML = html;
    dots.classList.toggle('err', !!error);
    dots.setAttribute('aria-label', ob.pinBuf.length + ' of ' + OB_PIN_LEN + ' digits entered');
  }
}
function obPinKey(d) {
  if (ob.saving || ob.step !== 'pin') return;
  d = String(d);
  if (!/^\d$/.test(d) || ob.pinBuf.length >= OB_PIN_LEN) return;
  ob.pinBuf += d;
  var err = obEl('ob-pin-err'); if (err && ob.pinBuf.length === 1 && !ob.pinFirst) err.textContent = '';
  obPinPaint();
  if (ob.pinBuf.length === OB_PIN_LEN) return obPinComplete();
}
function obPinDel() {
  if (ob.saving) return;
  ob.pinBuf = ob.pinBuf.slice(0, -1);
  obPinPaint();
}
// Returns a Promise when the PIN is saved, so tests (and callers) can wait for it.
function obPinComplete() {
  if (!ob.pinFirst) {
    ob.pinFirst = ob.pinBuf; ob.pinBuf = '';
    obPinPaint();
    return null;
  }
  if (ob.pinBuf !== ob.pinFirst) {
    ob.pinBuf = ''; ob.pinFirst = '';
    obPinPaint(true);
    var err = obEl('ob-pin-err'); if (err) err.textContent = 'Those PINs didn’t match. Choose a PIN again.';
    return null;
  }
  var pin = ob.pinBuf;
  ob.pinBuf = ''; ob.pinFirst = '';
  ob.saving = true;
  return obSave(pin).then(function() {
    ob.saving = false;
    obSignIn();
    obShow('import');
  }, function(e) {
    ob.saving = false;
    console.warn('onboarding save', e);
    obPinPaint(true);
    var err = obEl('ob-pin-err'); if (err) err.textContent = 'Kelda couldn’t save your PIN on this device. Try again.';
  });
}

// ── Saving (the old obFinish, minus the cut questions) ────────
// Writes the names, the partner, the first account on a new device and the PIN hash
// (auth.js setPin → cff_pins). kf_onboarding_complete is set here, so a reload on the
// import screen opens the app as normal.
function obSave(pin) {
  var u2 = ob.partner ? ob.partnerName : '';
  obSet('kf_onboarding_complete', 'true');
  obSet('kf_user_name', ob.name);
  obSet('kf_app_name', obGet('kf_app_name') || 'Kelda Finance');
  if (!obGet('kf_profile')) obSet('kf_profile', 'full');   // Home shows what has data; Edit hides the rest
  obSet('kf_user2_name', u2);
  obSet('kf_user2_pin_hash', '');
  obSet('kelda_wizard_complete', 'true');   // old installs' legacy-setup flag
  obSet('kelda_pin_salt', 'v2');
  obDel('kf_show_quickstart');
  obDel('kf_pin_hash');                      // a weak, unread hash the old flow also wrote
  obSet('cff_app_name', obGet('cff_app_name') || 'Kelda Finance');

  var uc = obJSON('cff_userconfig', {}) || {};
  uc.p1name = ob.name;
  if (u2) uc.p2name = u2;
  uc.p2enabled = !!u2;
  // A new device gets one account for the first import. A re-run keeps the accounts there are.
  if (ob.freshAccounts && !ob.accountsWritten) {
    uc.acct_offset = OB_FIRST_ACCOUNT;
    obSet('cff_accounts', JSON.stringify([{ id: 'offset', name: OB_FIRST_ACCOUNT, icon: 'building-bank', currency: 'AUD', location: 'Australia', color: '#e8457a', isCore: true }]));
    obSet('kf_accounts', JSON.stringify([OB_FIRST_ACCOUNT]));
    obSet('kf_account_count', '1');
    ob.accountsWritten = true;
  }
  obSet('cff_userconfig', JSON.stringify(uc));
  obSet(OB_SETUP_KEY, JSON.stringify({ on: obToday() }));

  // What was loaded at page start is stale now.
  try { if (typeof USER_CONFIG !== 'undefined') USER_CONFIG = uc; } catch (e) {}
  try { if (typeof ACCOUNTS !== 'undefined') ACCOUNTS = obJSON('cff_accounts', ACCOUNTS); } catch (e) {}
  try { if (typeof _buildCTAccts === 'function' && typeof CT_ACCTS !== 'undefined') CT_ACCTS = _buildCTAccts(); } catch (e) {}
  try { if (typeof applyOnboardingToApp === 'function') applyOnboardingToApp(); } catch (e) {}
  try { if (typeof applyAppName === 'function') applyAppName(); } catch (e) {}
  try { if (typeof applyUserConfig === 'function') applyUserConfig(); } catch (e) {}

  // The primary person's PIN, with the app's own SHA-256 path. The partner sets theirs
  // at their first sign-in.
  if (typeof setPin === 'function') return setPin('brenton', pin);
  if (typeof hashPin === 'function') {
    return hashPin(pin).then(function(h) {
      var pins = obJSON('cff_pins', {}) || {};
      pins.brenton = h;
      obSet('cff_pins', JSON.stringify(pins));
      try { if (typeof PINS !== 'undefined') PINS = pins; } catch (e) {}
      return true;
    });
  }
  return Promise.reject(new Error('No PIN hashing available'));
}

// The PIN was just chosen, so it signs the person in: no splash and no second entry.
function obSignIn() {
  if (typeof loginAfterSetup === 'function') { try { loginAfterSetup('brenton'); } catch (e) { console.warn('sign in after setup', e); } }
}

// ── 4 · First import ──────────────────────────────────────────
function obAccounts() {
  return (typeof ACCOUNTS !== 'undefined' && ACCOUNTS ? ACCOUNTS : obJSON('cff_accounts', [])).filter(function(a) { return a && !a.closed; });
}
// On a new device the one account is ours to name, so the screen shows a name field.
// Otherwise it offers the accounts there are, or a new one.
function obImportNamesOnly() {
  var list = obAccounts();
  return !!(ob.accountsWritten && list.length === 1 && list[0].id === 'offset' && !((typeof TX !== 'undefined' && TX) || []).length);
}
function obRenderImport() {
  var sel = obEl('ob-acct'), selWrap = obEl('ob-acct-wrap'), nameWrap = obEl('ob-newacct-wrap'), name = obEl('ob-newacct');
  var namesOnly = obImportNamesOnly();
  if (selWrap) selWrap.hidden = namesOnly;
  if (sel && !namesOnly) {
    var cur = sel.value;
    sel.innerHTML = obAccounts().map(function(a) { return '<option value="' + obEsc(a.id) + '">' + obEsc(a.name || a.id) + '</option>'; }).join('')
      + '<option value="__new">A new account</option>';
    if (cur && sel.querySelector('option[value="' + cur.replace(/"/g, '') + '"]')) sel.value = cur;
  }
  if (name && !name.value) name.value = namesOnly ? (obAccounts()[0].name || OB_FIRST_ACCOUNT) : OB_FIRST_ACCOUNT;
  if (name && !name._obWired && name.addEventListener) { name._obWired = true; name.addEventListener('input', function() { ob.nameTouched = true; }); }
  var chips = obEl('ob-types');
  if (chips) chips.innerHTML = OB_ACCT_TYPES.map(function(t) {
    var on = t.type === ob.acctType;
    return '<button type="button" role="radio" aria-checked="' + on + '" tabindex="' + (on ? 0 : -1) + '" onclick="obPickType(\'' + obEsc(t.type).replace(/'/g, '') + '\')">' + obEsc(t.label) + '</button>';
  }).join('');
  var lbl = obEl('ob-newacct-lbl');
  if (lbl) lbl.textContent = namesOnly ? 'Which account is this file from?' : 'Name the new account';
  if (nameWrap) nameWrap.hidden = !(namesOnly || (sel && sel.value === '__new'));
  var e = obEl('ob-import-err'); if (e) e.textContent = '';
}
function obAcctChanged() { obRenderImport(); }
// Picking a type fills in a matching name, unless the person has typed their own.
function obPickType(type) {
  var t = obTypeInfo(type);
  ob.acctType = t.type;
  var name = obEl('ob-newacct');
  var known = OB_ACCT_TYPES.some(function(x) { return name && name.value === x.name; });
  if (name && (!ob.nameTouched || !name.value || known)) { name.value = t.name; ob.nameTouched = false; }
  obRenderImport();
  var btn = document.querySelector && document.querySelector('#ob-types [aria-checked="true"]');
  if (btn && btn.focus) btn.focus();
}

// The account the file goes to: the one picked, the renamed first account, or a new one.
// Returns its ACCOUNTS id, or '' with a message on screen.
function obImportAccount() {
  var err = function(m) { var e = obEl('ob-import-err'); if (e) e.textContent = m; return ''; };
  var namesOnly = obImportNamesOnly();
  var sel = obEl('ob-acct');
  var pick = namesOnly ? '__name' : (sel ? sel.value : '');
  if (pick && pick !== '__new' && pick !== '__name') return pick;
  var nm = String((obEl('ob-newacct') || {}).value || '').trim().slice(0, 30);
  if (!nm) return err('Please name the account.');
  var list = typeof ACCOUNTS !== 'undefined' && ACCOUNTS ? ACCOUNTS : [];
  if (pick === '__name') {
    list[0].name = nm;
    list[0].acctType = ob.acctType; list[0].icon = obTypeInfo(ob.acctType).icon;
    var uc = obJSON('cff_userconfig', {}) || {}; uc.acct_offset = nm; obSet('cff_userconfig', JSON.stringify(uc));
    try { if (typeof USER_CONFIG !== 'undefined') USER_CONFIG.acct_offset = nm; } catch (e) {}
  } else {
    var same = list.filter(function(a) { return String(a.name || '').trim().toLowerCase() === nm.toLowerCase(); })[0];
    if (same) return same.id;
    if (list.length >= 8) return err('Kelda holds up to 8 accounts. Pick one of yours instead.');
    var id = 'acct_' + Date.now().toString(36);
    list.push({ id: id, name: nm, icon: obTypeInfo(ob.acctType).icon, currency: 'AUD', acctType: ob.acctType, location: 'Australia', color: '#818CF8', isCore: false });
    pick = id;
  }
  try { if (typeof save === 'function' && typeof K !== 'undefined') save(K.accounts, list); else obSet('cff_accounts', JSON.stringify(list)); } catch (e) {}
  try { if (typeof _buildCTAccts === 'function' && typeof CT_ACCTS !== 'undefined') CT_ACCTS = _buildCTAccts(); } catch (e) {}
  return pick === '__name' ? list[0].id : pick;
}

function obPickFile() { var f = obEl('ob-file'); if (f) f.click(); }

// The file goes to the real Upload page, already read, with the account preset. The
// person checks the columns and rows there; once saved, the app goes to Home.
function obImportFile(event) {
  var input = event && event.target;
  var file = input && input.files && input.files[0];
  if (input) input.value = '';
  if (!file) return false;
  var acct = obImportAccount();
  if (!acct) return false;
  obClose();
  if (typeof go === 'function') go('upload');
  if (typeof csvPreset === 'function') csvPreset({ account: acct, file: file.name || '', page: 'dashboard', done: obImportSummary });
  if (typeof csvProcess === 'function') csvProcess(file);
  return true;
}

// One line for the import just saved, such as "842 transactions, Jan to Dec 2026 · 23 to sort".
// csvCommitRows puts new rows at the front of TX.
function obImportSummary(count) {
  count = Number(count) || 0;
  if (!count) return 'Nothing new was imported. Those transactions may be in Kelda already.';
  var added = ((typeof TX !== 'undefined' && TX) || []).slice(0, count);
  var dates = added.map(function(t) { return String(t.date || ''); }).filter(Boolean).sort();
  var txt = count.toLocaleString('en-AU') + ' transaction' + (count === 1 ? '' : 's');
  if (dates.length) {
    var mon = function(d) { return new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, 1).toLocaleString('en-AU', { month: 'short' }); };
    var a = dates[0], b = dates[dates.length - 1];
    txt += ', ' + (a.slice(0, 7) === b.slice(0, 7) ? mon(a) + ' ' + a.slice(0, 4)
      : a.slice(0, 4) === b.slice(0, 4) ? mon(a) + ' to ' + mon(b) + ' ' + b.slice(0, 4)
      : mon(a) + ' ' + a.slice(0, 4) + ' to ' + mon(b) + ' ' + b.slice(0, 4));
    if (typeof kcTotals === 'function' && typeof kcAddMonthsYM === 'function') {
      var months = [], m = a.slice(0, 7);
      for (var i = 0; m <= b.slice(0, 7) && i < 600; i++) { months.push(m); m = kcAddMonthsYM(m, 1); }
      try { var n = kcTotals({ months: months }, added).uncategorisedCount; if (n) txt += ' · ' + n + ' to sort'; } catch (e) {}
    }
  }
  return txt;
}

function obSkipImport() {
  obClose();
  if (typeof go === 'function') go('dashboard');
}

// Leave onboarding for the app (signed in) or, if the session has ended, the PIN screen.
function obClose() {
  var ov = obEl('onboarding-overlay');
  if (ov) ov.hidden = true;
  document.documentElement.removeAttribute('data-ob-active');
  if (typeof applyThemeForContext === 'function') { try { applyThemeForContext(); } catch (e) {} }
  if (typeof loggedIn !== 'undefined' && !loggedIn && typeof loginInit === 'function') loginInit();
}

// ── Keyboard: digits and Backspace on the PIN screen ──────────
function obKeydown(e) {
  var ov = obEl('onboarding-overlay');
  if (!ov || ov.hidden || ob.step !== 'pin') return;
  if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || '')) return;
  if (e.key >= '0' && e.key <= '9' && e.key.length === 1) { e.preventDefault(); obPinKey(e.key); }
  else if (e.key === 'Backspace') { e.preventDefault(); obPinDel(); }
}

// ── Greeting and app name on visible elements ─────────────────
function applyOnboardingToApp() {
  var name = obGet('kf_user_name') || '', appName = obGet('kf_app_name') || 'Kelda Finance';
  document.querySelectorAll('#app-title, .app-name, [data-app-name]').forEach(function(el) { el.textContent = appName; });
  if (name) {
    var hr = new Date().getHours();
    var greet = 'Good ' + (hr < 12 ? 'morning' : hr < 18 ? 'afternoon' : 'evening') + ', ' + name;
    document.querySelectorAll('#dashboard-greeting, .greeting').forEach(function(el) { el.textContent = greet; });
  }
}

// ── Restore a backup (welcome screen) ─────────────────────────
// Moving to a new device: a Full Backup replaces setting up. Progress and errors show
// in place of the link text for a few seconds.
function obRestoreBackup(event) {
  var file = event.target.files[0];
  event.target.value = '';
  if (!file || typeof restoreBackupFile !== 'function') return;
  var el = obEl('ob-restore-link');
  var orig = el.getAttribute('data-orig') || el.textContent;
  el.setAttribute('data-orig', orig);
  restoreBackupFile(file, function(text, isError) {
    el.textContent = text;
    el.classList.toggle('c-bad', !!isError);
    clearTimeout(el._resetTimer);
    el._resetTimer = setTimeout(function() { el.textContent = orig; el.classList.remove('c-bad'); }, 5000);
  }, { setupDone: true });
}

// ── Wiring ────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', function() {
  document.addEventListener('keydown', obKeydown);
  var pad = obEl('ob-keypad');
  if (pad) pad.addEventListener('click', function(e) {
    var b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.getAttribute('data-k') !== null) obPinKey(b.getAttribute('data-k'));
    else if (b.id === 'ob-del') obPinDel();
  });
  obInit();
});
