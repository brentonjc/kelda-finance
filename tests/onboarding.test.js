// The calm onboarding (js/onboarding.js): the gate for people already set up, the
// You and PIN screens, what finishing saves, the first import's hand-off to the
// Upload page, Home's setup card and backup reminder, and the Forgot PIN wording.
// Run: node --test "tests/**/*.test.js". Every name and figure is made up.
process.env.TZ = 'Australia/Sydney';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const tick = () => new Promise((r) => setTimeout(r, 40));

// A tiny element: enough for the onboarding and login scripts.
function fakeEl(id, attrs = {}) {
  const cls = new Set();
  return {
    id, value: '', textContent: '', innerHTML: '', hidden: false, attrs: Object.assign({}, attrs), scrollTop: 0, style: {},
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c), toggle: (c, on) => { if (on === undefined ? !cls.has(c) : on) cls.add(c); else cls.delete(c); } },
    focus() { fakeEl.focused = id; }, click() { this.clicked = (this.clicked || 0) + 1; },
    querySelector: () => null, querySelectorAll: () => [], addEventListener() {},
  };
}

function makeStore(init) {
  const store = Object.assign({}, init);
  return {
    store,
    api: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
      key: (i) => Object.keys(store)[i] ?? null,
      get length() { return Object.keys(store).length; },
    },
  };
}

// storage, profiles, app, auth, login and onboarding, with a fake page around them.
function loadOnboarding(init = {}) {
  const { store, api } = makeStore(init);
  const els = {};
  const screens = ['welcome', 'you', 'pin', 'import'].map((s) => fakeEl('screen-' + s, { 'data-ob-step': s }));
  const html = fakeEl('html');
  const ctx = {
    console, setTimeout, clearTimeout, Promise, TextEncoder, crypto: globalThis.crypto,
    localStorage: api, sessionStorage: makeStore().api,
    document: {
      documentElement: html, body: null, addEventListener() {},
      getElementById: (id) => (els[id] = els[id] || fakeEl(id)),
      querySelectorAll: (sel) => (sel.includes('data-ob-step') ? screens : []),
      querySelector: () => null,
    },
    matchMedia: () => ({ matches: false }),
    toasts: [], pages: [], unlocks: 0,
  };
  ctx.window = ctx;
  ctx.toast = (m) => ctx.toasts.push(m);
  ctx.go = (p) => ctx.pages.push(p);
  vm.createContext(ctx);
  const run = (f) => vm.runInContext(read(f), ctx, { filename: f });
  run('js/storage.js');
  run('js/profiles.js');
  vm.runInContext('var PINS = load(K.pins) || {}; var USER_CONFIG = load("cff_userconfig") || {}; var ACCOUNTS = load(K.accounts) || []; var TX = load(K.tx) || [];', ctx);
  run('js/app.js');
  run('js/auth.js');
  run('js/login.js');
  run('js/onboarding.js');
  // The app shell isn't here: unlock() just records that it ran.
  ctx.toast = (m) => ctx.toasts.push(m);
  ctx.go = (p) => ctx.pages.push(p);
  ctx.closeMobMenu = () => {};
  ctx.unlock = () => { ctx.unlocks++; vm.runInContext('loggedIn = true', ctx); };
  ctx.applyUserConfig = () => {};
  ctx.els = els; ctx.store = store; ctx.html = html; ctx.screens = screens;
  ctx.$ = (c) => vm.runInContext(c, ctx);
  ctx.shown = () => screens.filter((s) => !s.hidden).map((s) => s.attrs['data-ob-step']);
  return ctx;
}

async function typePin(a, digits) {
  let out = null;
  for (const d of digits) out = a.obPinKey(d) || out;
  if (out) await out;
  return out;
}

async function finishAs(a, { name = 'Alex', partner = '' } = {}) {
  a.obInit();
  a.obStart();
  a.els['ob-name'].value = name;
  if (partner) { a.obTogglePartner(true); a.els['ob-partner-name'].value = partner; }
  assert.equal(a.obSubmitYou(), true);
  await typePin(a, '2468');
  await typePin(a, '2468');
}

// ── The gate ─────────────────────────────────────────────────
test('people who finished setup never see onboarding again', () => {
  const a = loadOnboarding({ kf_onboarding_complete: 'true' });
  a.html.setAttribute('data-ob-active', '1');
  assert.equal(a.obInit(), false);
  assert.equal(a.els['onboarding-overlay'].hidden, true);
  assert.equal(a.html.getAttribute('data-ob-active'), null);
});

test('a new device opens on the Welcome screen, step 1 of 4', () => {
  const a = loadOnboarding();
  assert.equal(a.obInit(), true);
  assert.deepEqual(a.shown(), ['welcome']);
  assert.equal(a.els['ob-dots'].getAttribute('aria-label'), 'Step 1 of 4');
  assert.equal(a.html.getAttribute('data-ob-active'), '1');
  a.obStart();
  assert.deepEqual(a.shown(), ['you']);
  assert.equal(a.els['ob-dots'].getAttribute('aria-label'), 'Step 2 of 4');
  a.obBack();
  assert.deepEqual(a.shown(), ['welcome']);
});

test('focus moves to each screen’s heading', async () => {
  const a = loadOnboarding();
  a.obInit();
  a.obStart();
  await tick();
  assert.equal(fakeEl.focused, 'ob-h-you');
});

// ── You ─────────────────────────────────────────────────────
test('a first name is required, and a partner needs a name when sharing is on', () => {
  const a = loadOnboarding();
  a.obInit(); a.obStart();
  assert.equal(a.obSubmitYou(), false);
  assert.match(a.els['ob-name-err'].textContent, /first name/);
  assert.deepEqual(a.shown(), ['you']);
  a.els['ob-name'].value = 'Alex';
  a.obTogglePartner(true);
  assert.equal(a.els['ob-partner-wrap'].hidden, false);
  assert.equal(a.els['ob-partner-switch'].getAttribute('aria-checked'), 'true');
  assert.equal(a.obSubmitYou(), false);
  assert.match(a.els['ob-partner-err'].textContent, /their name/);
  a.obTogglePartner(false);
  assert.equal(a.els['ob-partner-wrap'].hidden, true);
  assert.equal(a.obSubmitYou(), true);
  assert.deepEqual(a.shown(), ['pin']);
});

// ── PIN ─────────────────────────────────────────────────────
test('a PIN that doesn’t match the first is refused and nothing is saved', async () => {
  const a = loadOnboarding();
  a.obInit(); a.obStart(); a.els['ob-name'].value = 'Alex'; a.obSubmitYou();
  await typePin(a, '1357');
  assert.match(a.els['ob-pin-label'].textContent, /again to confirm/);
  await typePin(a, '1358');
  assert.match(a.els['ob-pin-err'].textContent, /didn’t match/);
  assert.deepEqual(a.shown(), ['pin']);
  assert.equal(a.store.cff_pins, undefined);
  assert.equal(a.store.kf_onboarding_complete, undefined);
  assert.equal(a.unlocks, 0);
  assert.match(a.els['ob-pin-label'].textContent, /Tap four numbers/);   // starts again
});

test('finishing saves the name, partner, first account and PIN hash as before', async () => {
  const a = loadOnboarding();
  await finishAs(a, { name: 'Alex', partner: 'Sam' });
  const s = a.store;
  assert.equal(s.kf_onboarding_complete, 'true');
  assert.equal(s.kf_user_name, 'Alex');
  assert.equal(s.kf_user2_name, 'Sam');
  assert.equal(s.kf_profile, 'full');
  assert.equal(s.kelda_wizard_complete, 'true');
  assert.equal(s.kelda_pin_salt, 'v2');
  assert.equal(s.kf_show_quickstart, undefined, 'Quick Start no longer opens by itself');
  const uc = JSON.parse(s.cff_userconfig);
  assert.equal(uc.p1name, 'Alex');
  assert.equal(uc.p2name, 'Sam');
  assert.equal(uc.p2enabled, true);
  const accts = JSON.parse(s.cff_accounts);
  assert.equal(accts.length, 1);
  assert.equal(accts[0].id, 'offset');
  assert.equal(accts[0].name, 'Everyday account');
  assert.equal(JSON.parse(s.cff_pins).brenton, sha('kelda:2468'));   // auth.js hashPin
  assert.equal(a.PINS.brenton, sha('kelda:2468'));
  assert.ok(JSON.parse(s.cff_home_setup).on, 'Home’s setup card is on');
});

test('setting the PIN signs the person in: no splash and no second PIN entry', async () => {
  const a = loadOnboarding();
  await finishAs(a);
  assert.equal(a.unlocks, 1);
  assert.equal(a.$('loggedIn'), true);
  assert.equal(a.$('_lgIntroDone'), true);
  assert.equal(a.$('activeProfile'), 'brenton');
  assert.deepEqual(a.shown(), ['import']);
  assert.equal(a.els['ob-dots'].getAttribute('aria-label'), 'Step 4 of 4');
});

test('without a partner the second person stays off', async () => {
  const a = loadOnboarding();
  await finishAs(a, { name: 'Alex' });
  assert.equal(JSON.parse(a.store.cff_userconfig).p2enabled, false);
  assert.equal(a.store.kf_user2_name, '');
});

test('an existing kf_profile is kept', async () => {
  const a = loadOnboarding({ kf_profile: 'starter' });
  await finishAs(a);
  assert.equal(a.store.kf_profile, 'starter');
});

// ── Re-run from Settings ────────────────────────────────────
test('Re-run setup uses the new flow and keeps accounts and names', async () => {
  const accounts = [{ id: 'offset', name: 'Bills', isCore: true }, { id: 'acct_x', name: 'Holiday fund', isCore: false }];
  const a = loadOnboarding({
    kf_onboarding_complete: 'true', kf_user_name: 'Alex',
    cff_userconfig: JSON.stringify({ p1name: 'Alex', p2name: 'Sam', p2enabled: true }),
    cff_accounts: JSON.stringify(accounts),
    cff_tx: JSON.stringify([{ id: 1, date: '2026-03-01', type: 'expense', amount: 10 }]),
  });
  a.obInit();   // already set up: stays hidden
  a.$('loggedIn = true');
  a.obRelaunch();
  assert.equal(a.store.kf_onboarding_complete, undefined);
  assert.deepEqual(a.shown(), ['welcome']);
  assert.equal(a.els['ob-name'].value, 'Alex');
  assert.equal(a.els['ob-partner-name'].value, 'Sam');
  a.obStart(); a.obSubmitYou();
  await typePin(a, '1111'); await typePin(a, '1111');
  assert.equal(a.store.kf_onboarding_complete, 'true');
  assert.deepEqual(JSON.parse(a.store.cff_accounts), accounts, 'accounts untouched');
  assert.equal(JSON.parse(a.store.cff_userconfig).p2enabled, true);
  assert.equal(a.unlocks, 0, 'already signed in');
  assert.deepEqual(a.shown(), ['import']);
});

// ── First import ────────────────────────────────────────────
test('on a new device the first import names the one account, then opens Upload with it preset', async () => {
  const a = loadOnboarding();
  await finishAs(a);
  assert.equal(a.els['ob-acct-wrap'].hidden, true);
  assert.equal(a.els['ob-newacct-wrap'].hidden, false);
  assert.equal(a.els['ob-newacct'].value, 'Everyday account');
  a.els['ob-newacct'].value = 'Joint everyday';
  let preset = null, processed = null;
  a.csvPreset = (p) => { preset = p; };
  a.csvProcess = (f) => { processed = f; };
  const input = { files: [{ name: 'statement.csv' }], value: 'x' };
  assert.equal(a.obImportFile({ target: input }), true);
  assert.equal(preset.account, 'offset');
  assert.equal(preset.page, 'dashboard');
  assert.equal(preset.file, 'statement.csv');
  assert.equal(processed.name, 'statement.csv');
  assert.deepEqual(a.pages, ['upload']);
  assert.equal(a.els['onboarding-overlay'].hidden, true);
  assert.equal(a.html.getAttribute('data-ob-active'), null);
  assert.equal(JSON.parse(a.store.cff_accounts)[0].name, 'Joint everyday');
});

test('with accounts already there, the file can go to a new account', async () => {
  const a = loadOnboarding({ cff_accounts: JSON.stringify([{ id: 'acct_a', name: 'Card', isCore: false }]) });
  await finishAs(a);
  assert.equal(a.els['ob-acct-wrap'].hidden, false);
  assert.match(a.els['ob-acct'].innerHTML, /Card<\/option>/);
  assert.match(a.els['ob-acct'].innerHTML, /A new account/);
  a.els['ob-acct'].value = '__new';
  a.obAcctChanged();
  assert.equal(a.els['ob-newacct-wrap'].hidden, false);
  let preset = null;
  a.csvPreset = (p) => { preset = p; }; a.csvProcess = () => {};
  a.obImportFile({ target: { files: [{ name: 'a.pdf' }] } });
  const accts = JSON.parse(a.store.cff_accounts);
  assert.equal(accts.length, 2);
  assert.equal(accts[1].name, 'Everyday account');
  assert.equal(preset.account, accts[1].id);
});

test('the import step offers one-tap account types, Everyday picked first', async () => {
  const a = loadOnboarding();
  await finishAs(a);
  const chips = a.els['ob-types'].innerHTML;
  for (const l of ['Everyday', 'Savings', 'Credit card', 'Offset', 'Other']) assert.match(chips, new RegExp('>' + l + '<'));
  assert.match(chips, /aria-checked="true"[^>]*>Everyday</);
});

test('picking a type fills a matching name and saves the type on the account', async () => {
  const a = loadOnboarding();
  await finishAs(a);
  a.obPickType('Credit Card');
  assert.equal(a.els['ob-newacct'].value, 'Credit card');
  assert.match(a.els['ob-types'].innerHTML, /aria-checked="true"[^>]*>Credit card</);
  a.csvPreset = () => {}; a.csvProcess = () => {};
  a.obImportFile({ target: { files: [{ name: 's.csv' }] } });
  const acct = JSON.parse(a.store.cff_accounts)[0];
  assert.equal(acct.name, 'Credit card');
  assert.equal(acct.acctType, 'Credit Card');
  assert.equal(acct.icon, 'credit-card');
});

test('a name the person typed is kept when they change the type', async () => {
  const a = loadOnboarding();
  await finishAs(a);
  a.els['ob-newacct'].value = 'ING Orange';
  a.$('ob.nameTouched = true');
  a.obPickType('Savings');
  assert.equal(a.els['ob-newacct'].value, 'ING Orange');
  a.csvPreset = () => {}; a.csvProcess = () => {};
  a.obImportFile({ target: { files: [{ name: 's.csv' }] } });
  assert.equal(JSON.parse(a.store.cff_accounts)[0].acctType, 'Savings');
});

test('a new account beside existing ones gets the picked type', async () => {
  const a = loadOnboarding({ cff_accounts: JSON.stringify([{ id: 'acct_a', name: 'Card', isCore: false }]) });
  await finishAs(a);
  a.els['ob-acct'].value = '__new'; a.obAcctChanged();
  a.obPickType('Offset');
  a.csvPreset = () => {}; a.csvProcess = () => {};
  a.obImportFile({ target: { files: [{ name: 'a.pdf' }] } });
  const accts = JSON.parse(a.store.cff_accounts);
  assert.equal(accts[1].name, 'Offset account');
  assert.equal(accts[1].acctType, 'Offset');
});

test('“I’ll do this later” goes to Home', async () => {
  const a = loadOnboarding();
  await finishAs(a);
  a.obSkipImport();
  assert.deepEqual(a.pages, ['dashboard']);
  assert.equal(a.els['onboarding-overlay'].hidden, true);
});

test('the Welcome screen restores a backup as before', () => {
  const a = loadOnboarding();
  a.obInit();
  let got = null;
  a.restoreBackupFile = (file, report, opts) => { got = { file, opts }; report('Reading file…', false); };
  a.document.getElementById('ob-restore-link').textContent = 'Restore a backup';
  a.obRestoreBackup({ target: { files: [{ name: 'kelda.json' }], value: 'x' } });
  assert.equal(got.opts.setupDone, true);
  assert.equal(a.els['ob-restore-link'].textContent, 'Reading file…');
});

// ── Upload page preset (export.js) ──────────────────────────
function loadExport() {
  const { store, api } = makeStore();
  const tbody = { innerHTML: '' };
  const box = () => ({ textContent: '', hidden: true, value: '', checked: false });
  const els = { 'csv-map-body': tbody, 'csv-pos-spend': box(), 'csv-file-input': box(), 'csv-err': box(), 'csv-src-note': box(), 'csv-skip-dupes': { checked: true } };
  const ctx = {
    console, setTimeout: () => 0, TX: [], ACCOUNTS: [{ id: 'offset', name: 'Everyday account' }], toasts: [], pages: [], activeProfile: 'brenton',
    LCATS: [{ id: 'other', name: 'Other' }], catIdFor: () => 'other', localStorage: api,
    document: {
      getElementById: (id) => els[id] ?? null,
      querySelectorAll: (sel) => (sel !== '#csv-map-body select' ? [] : [...tbody.innerHTML.matchAll(/<select data-col="([^"]*)"[^>]*>([\s\S]*?)<\/select>/g)]
        .map(([, col, opts]) => { const p = opts.match(/<option value="([^"]*)" selected>/); return { dataset: { col }, value: p ? p[1] : '' }; })),
    },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('js/storage.js'), ctx);
  vm.runInContext(read('js/pages/balancesync.js'), ctx);
  vm.runInContext(read('js/pages/export.js'), ctx);
  Object.assign(ctx, { toast: (m) => ctx.toasts.push(m), csvGoStep() {}, csvRefreshPreview() {}, renderTx() {}, renderDashboard() {}, go: (p) => ctx.pages.push(p), today: () => '2027-01-02', getAccountName: () => 'Everyday account' });
  ctx.FileReader = function () { this.readAsText = () => this.onload({ target: { result: 'Date,Description,Amount\n03/01/2026,CAFE,-4.50\n20/12/2026,SHOP,-10.00\n' } }); };
  ctx.store = store; ctx.els = els;
  return ctx;
}

test('the Upload page puts the file’s rows in the preset account and returns to Home', () => {
  const x = loadExport();
  x.csvPreset({ account: 'offset', file: 'bank.csv', page: 'dashboard', done: (n) => n + ' from onboarding' });
  x.csvProcess({ name: 'bank.csv' });
  assert.match(x.els['csv-src-note'].textContent, /go to Everyday account/);
  x.csvPreview();
  const n = x.csvCommitRows();
  assert.equal(n, 2);
  assert.ok(x.TX.every((t) => t.account === 'offset'));
  x.csvFinishImport(n);
  assert.deepEqual(x.pages, ['dashboard']);
  assert.equal(x.toasts.at(-1), '2 from onboarding');
  assert.equal(x.csvPresetAccount(), '', 'used once');
});

test('the preset doesn’t touch a different file', () => {
  const x = loadExport();
  x.csvPreset({ account: 'offset', file: 'bank.csv', page: 'dashboard' });
  x.csvProcess({ name: 'other.csv' });
  x.csvPreview();
  x.csvCommitRows();
  assert.ok(x.TX.every((t) => t.account === ''));
  x.csvFinishImport(2);
  assert.deepEqual(x.pages, ['transactions']);
});

// ── Home: setup card and backup reminder ────────────────────
function loadHome(state = {}, init = {}) {
  const at = [2027, 0, 2, 12];
  const { store, api } = makeStore(init);
  class FixedDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(...at); }
    static now() { return new Date(...at).getTime(); }
  }
  const els = {};
  const ctx = {
    console, Date: FixedDate, localStorage: api,
    document: { body: null, addEventListener() {}, getElementById: (id) => (els[id] = els[id] || { id, innerHTML: '' }), querySelectorAll: () => [] },
    toast: () => {}, go: () => {}, showUndoToast: () => {},
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const run = (f) => vm.runInContext(read(f), ctx, { filename: f });
  run('js/storage.js');
  run('js/app.js');
  Object.assign(ctx, JSON.parse(JSON.stringify(Object.assign({
    TX: [], TRANSFERS: [], LBUDGETS: {}, CT: {}, CT_DATES: {}, BILLS: [], GOALS: [], activeProfile: 'joint',
    LCATS: [{ id: 'groc', name: 'Groceries', type: 'expense' }],
  }, state))));
  run('js/core.js');
  run('js/pages/home.js');
  run('js/onboarding.js');
  ctx.CT_ACCTS = [];
  ctx.showUndoToast = () => {};
  ctx.store = store;
  ctx.html = () => { ctx.kdHomeRender(); return els['page-dashboard'].innerHTML; };
  return ctx;
}
const ON = { cff_home_setup: JSON.stringify({ on: '2027-01-01' }) };
const YEAR = [
  { id: 1, date: '2026-01-05', type: 'expense', amount: 80, catId: 'groc' },
  { id: 2, date: '2026-06-10', type: 'expense', amount: 20 },
  { id: 3, date: '2026-12-20', type: 'expense', amount: 30, catId: 'groc' },
];

test('the setup card shows only for people who came through the new onboarding', () => {
  assert.doesNotMatch(loadHome({ TX: YEAR }).html(), /Get set up/);
  assert.match(loadHome({ TX: YEAR }, ON).html(), /Get set up/);
});

test('setup card: nothing imported yet', () => {
  const h = loadHome({}, ON).html();
  assert.match(h, /Get set up <small>0 of 3 done/);
  assert.match(h, /Bring in a year of spending/);
  assert.match(h, /onclick="go\('upload'\)"/);
  assert.match(h, /Sort your transactions/);
  assert.match(h, /Set a yearly budget/);
  assert.match(h, /onclick="go\('bva'\)"/);
  assert.ok(h.indexOf('Get set up') < h.indexOf('hm-board'), 'at the top of Home');
});

test('setup card: after the import, sort what’s left, then budget', () => {
  const h = loadHome({ TX: YEAR }, ON).html();
  assert.match(h, /1 of 3 done/);
  assert.match(h, /Done · 3 transactions/);
  assert.match(h, /Sort 1 transaction</);
  assert.match(h, /go\('transactions'\);if\(typeof spFilter==='function'\)spFilter\('cat','unsorted'\)/);
});

test('setup card goes for good once all three are done', () => {
  const sorted = YEAR.map((t) => Object.assign({}, t, { catId: 'groc' }));
  const a = loadHome({ TX: sorted }, Object.assign({ ledger_budgets: JSON.stringify({ groc: 1000 }) }, ON));
  assert.doesNotMatch(a.html(), /Get set up/);
  assert.ok(JSON.parse(a.store.cff_home_setup).done);
});

test('setup card can be dismissed', () => {
  const a = loadHome({ TX: YEAR }, ON);
  assert.match(a.html(), /Hide this/);
  a.hmSetupDismiss();
  assert.doesNotMatch(a.html(), /Get set up/);
  assert.ok(JSON.parse(a.store.cff_home_setup).dismissed);
});

test('Worth a look suggests a backup when there’s data and none in the last week', () => {
  assert.doesNotMatch(loadHome({}).html(), /Back up Kelda/, 'nothing to back up yet');
  const never = loadHome({ TX: YEAR }).html();
  assert.match(never, /Back up Kelda/);
  assert.match(never, /onclick="exportFullBackup\(\)"/);
  assert.doesNotMatch(loadHome({ TX: YEAR }, { kf_last_full_backup: '"2026-12-30"' }).html(), /Back up Kelda/);
  assert.match(loadHome({ TX: YEAR }, { kf_last_full_backup: '"2026-12-20"' }).html(), /Last backup 13 days ago/);
});

test('the import line reads like “3 transactions, Jan to Dec 2026 · 1 to sort”', () => {
  const a = loadHome({ TX: YEAR });
  assert.equal(a.obImportSummary(3), '3 transactions, Jan to Dec 2026 · 1 to sort');
  assert.equal(a.obImportSummary(1), '1 transaction, Jan 2026');
});

// ── Login ───────────────────────────────────────────────────
test('Forgot PIN no longer claims encryption, and says what does work', () => {
  assert.doesNotMatch(read('js/login.js'), /encryption/i);
  const a = loadOnboarding({ kf_onboarding_complete: 'true', cff_pins: JSON.stringify({ brenton: 'x' }) });
  a.$('_lgProfiles = _lgBuildProfiles(); _lgActive = _lgProfiles[0];');
  a._lgRenderForgot();
  const one = a.els['kl-forgot-body'].textContent;
  assert.doesNotMatch(one, /encrypt/i);
  assert.match(one, /only locks/);
  assert.match(one, /Restore a backup/);
  const b = loadOnboarding({ kf_onboarding_complete: 'true', cff_userconfig: JSON.stringify({ p1name: 'Alex', p2name: 'Sam', p2enabled: true }) });
  b.$('USER_CONFIG = load("cff_userconfig"); _lgProfiles = _lgBuildProfiles(); _lgActive = _lgProfiles[0];');
  b._lgRenderForgot();
  assert.match(b.els['kl-forgot-body'].textContent, /Ask Sam .*Reset PIN/);
});

test('a correct PIN goes straight to Home, with no health-check screen', () => {
  const a = loadOnboarding({ kf_onboarding_complete: 'true' });
  a.loginShowWelcome();
  assert.equal(a.unlocks, 1);
  assert.deepEqual(a.pages, ['dashboard']);
});

// ── Wiring ──────────────────────────────────────────────────
test('the old setup wizard and the Quick Start auto-open are gone', () => {
  const idx = read('index.html'), sw = read('sw.js');
  assert.ok(!fs.existsSync(path.join(ROOT, 'js/wizard.js')));
  assert.doesNotMatch(idx, /wizard\.js|checkFirstRun|kl-screen-welcome|90 seconds|\$——/);
  assert.match(idx, /<script defer src="js\/onboarding\.js"><\/script>/);
  assert.match(sw, /'\.\/js\/onboarding\.js'/);
  assert.doesNotMatch(sw, /wizard\.js/);
  assert.doesNotMatch(read('js/auth.js'), /go\('quickstart'\)/);
  assert.match(idx, /Stays on this device[\s\S]*No bank logins[\s\S]*You choose what to add/);
});
