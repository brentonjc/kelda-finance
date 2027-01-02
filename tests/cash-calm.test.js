// The calm Bank accounts page: cash across open accounts and its change since 1 January,
// one list with how old each balance is, credit cards as owed, a stale prompt, an Update
// sheet that saves through ctSaveEntry, an account sheet (12 months, monthly balances,
// statements), closed accounts, and the classic page one tap away. Every figure is made up.
process.env.TZ = 'Australia/Sydney';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const plain = (x) => JSON.parse(JSON.stringify(x));

function loadCash(state = {}, init = {}, at = [2027, 0, 2, 12]) {
  const store = Object.assign({}, init);
  class FixedDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(...at); }
    static now() { return new Date(...at).getTime(); }
  }
  const els = {};
  const mk = (id) => ({ id, innerHTML: '', hidden: false, className: '', value: '', attrs: {},
    setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() {}, close() { delete els[this.id]; }, remove() { delete els[this.id]; } });
  const toasts = [];
  const ctx = {
    console, Date: FixedDate,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
      key: (i) => Object.keys(store)[i] ?? null,
      get length() { return Object.keys(store).length; },
    },
    document: {
      body: { appendChild(el) { els[el.id] = el; } }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
      createElement: () => mk(''),
      getElementById: (id) => (els[id] = els[id] || mk(id)),
    },
    toast: (m) => toasts.push(m), go: () => {},
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  run('js/storage.js');
  run('js/app.js');
  Object.assign(ctx, plain(Object.assign({
    TX: [], TRANSFERS: [], CT: {}, CT_DATES: {}, CTCFG: {}, USER_CONFIG: {}, ACCOUNTS: [], activeProfile: 'joint',
  }, state)));
  run('js/core.js');
  run('js/pages/cash.js');
  run('js/pages/cash-calm.js');
  ['ctRenderSummary', 'ctRenderChart', 'ctRenderNet', 'ctGoalStatus', 'syncOffsetToMortgage'].forEach((f) => { ctx[f] = () => {}; });
  ctx.renderCashTracker = () => ctx.ctcRender();
  ctx.toast = (m) => toasts.push(m);
  ctx.els = els;
  ctx.store = store;
  ctx.toasts = toasts;
  ctx.html = () => els['cash-calm'].innerHTML;
  ctx.sheet = () => (els['ct-c-sheet'] || {}).innerHTML || '';
  return ctx;
}

const ACCOUNTS = [
  { id: 'home', name: 'Everyday', currency: 'AUD', isCore: true },
  { id: 'offset', name: 'Offset & <i>Home</i>', currency: 'AUD', isCore: true },
  { id: 'acct_card', name: 'Card', currency: 'AUD', acctType: 'Credit Card' },
  { id: 'acct_usd', name: 'US savings', currency: 'USD' },
  { id: 'acct_old', name: 'Old savings', currency: 'AUD', closed: true },
];
const CT = {
  home: { '2025-12': 1000, '2026-12': 3000 },
  offset: { '2025-12': 20000, '2027-01': 25000 },
  acct_card: { '2026-12': 500 },
  acct_usd: { '2026-12': 1000 },
  acct_old: { '2025-06': 700 },
};
const CT_DATES = {
  home: { '2026-12': '2026-12-24' },
  offset: { '2027-01': '2027-01-02' },
  acct_card: { '2026-12': '2026-12-30' },
};
const base = () => ({ ACCOUNTS, CT, CT_DATES });

test('leads with cash across the open accounts and its change since 1 January', () => {
  const a = loadCash(base());
  assert.equal(a.ctcRender(), true);
  const h = a.html();
  assert.match(h, /<h1>Bank accounts<\/h1>/);
  assert.match(h, /Cash across 4 accounts/);          // the closed account isn't one of them
  assert.match(h, /\$27,500/);                         // 3,000 + 25,000 − 500; US$ has no rate
  assert.match(h, /↑ <span class="kf-amt">\$5,000<\/span> since 1 January 2027/);
  assert.equal(a.els['cash-classic'].hidden, true);
});

test('each account shows how old its balance is, and a stale one is flagged', () => {
  const a = loadCash(base());
  a.ctcRender();
  const h = a.html();
  assert.match(h, /<span class="t">Everyday<\/span><span class="d c-warn">As of 24 Dec 2026 · 9 days old<\/span>/);
  assert.match(h, /<span class="d">As of 2 Jan · today<\/span>/);
  assert.match(h, /Everyday hasn’t been updated for 9 days/);
  assert.match(h, /onclick="go\('upload'\)"/);
});

test('a credit card counts as owed, and names are shown as text', () => {
  const a = loadCash(base());
  a.ctcRender();
  const h = a.html();
  assert.match(h, /Card<\/span>.*?<span class="r num"><span class="kf-amt">−\$500<\/span>/);
  assert.match(h, /Offset &amp; &lt;i&gt;Home&lt;\/i&gt;/);
  assert.doesNotMatch(h, /<i>Home/);
});

test('an account with no exchange rate shows its own currency and is not counted', () => {
  const a = loadCash(base());
  a.ctcRender();
  const h = a.html();
  assert.match(h, /USD 1,000<\/span><small>Not counted<\/small>/);
  assert.match(h, /US savings isn’t counted: add its exchange rate/);
  const b = loadCash(Object.assign(base(), { ACCOUNTS: ACCOUNTS.map((x) => x.id === 'acct_usd' ? Object.assign({}, x, { fxRate: 1.5 }) : x) }));
  b.ctcRender();
  assert.match(b.html(), /\$29,000/);                  // US$1,000 at 1.5
});

test('closed accounts sit in a collapsed group and are left out of the total', () => {
  const a = loadCash(base());
  a.ctcRender();
  assert.match(a.html(), /<details class="ct-c-closed"><summary>Closed accounts <small>1<\/small>/);
  assert.match(a.html(), /Old savings/);
  a.ctcSetClosed('acct_card', true);
  assert.equal(JSON.parse(a.store.cff_accounts).find((x) => x.id === 'acct_card').closed, true);
  a.ctcRender();
  assert.match(a.html(), /Cash across 3 accounts/);
  assert.match(a.html(), /\$28,000/);
  a.ctcSetClosed('acct_card', false);
  assert.equal('closed' in JSON.parse(a.store.cff_accounts).find((x) => x.id === 'acct_card'), false);
});

test('with no balance before this year, the change runs from the earliest balance', () => {
  const a = loadCash({ ACCOUNTS: ACCOUNTS.slice(0, 1), CT: { home: { '2026-03': 1000, '2026-11': 1600 } } }, {}, [2026, 11, 2, 12]);
  a.ctcRender();
  assert.match(a.html(), /↑ <span class="kf-amt">\$600<\/span> since March 2026/);
  assert.match(a.html(), /Cash across 1 account</);
});

test('Update saves the balance against the date’s month, with that date', () => {
  const a = loadCash(base());
  a.ctcRender();
  a.ctcOpenUpdate('acct_card');
  assert.match(a.sheet(), /<label for="ct-c-amt" id="ct-c-amt-lbl">Amount owed<\/label>/);
  assert.match(a.sheet(), /value="2027-01-02"/);
  a.document.getElementById('ct-c-acct').value = 'home';
  a.document.getElementById('ct-c-amt').value = '4200';
  a.document.getElementById('ct-c-date').value = '2027-01-01';
  assert.equal(a.ctcSaveUpdate(), true);
  assert.equal(a.CT.home['2027-01'], 4200);
  assert.equal(a.CT_DATES.home['2027-01'], '2027-01-01');
  assert.equal(JSON.parse(a.store.cff_ct_dates).home['2027-01'], '2027-01-01');
  assert.match(a.html(), /\$28,700/);
});

test('Update refuses a day that hasn’t come yet', () => {
  const a = loadCash(base());
  a.ctcOpenUpdate();
  a.document.getElementById('ct-c-acct').value = 'home';
  a.document.getElementById('ct-c-amt').value = '10';
  a.document.getElementById('ct-c-date').value = '2027-01-09';
  assert.equal(a.ctcSaveUpdate(), false);
  assert.equal(a.CT.home['2027-01'], undefined);
});

test('the account sheet has 12 months, the monthly balances and its statements', () => {
  const log = [
    { at: '2026-12-26T01:00:00Z', account: 'home', from: '2026-12-01', to: '2026-12-24', count: 42, source: 'bank file with balances' },
    { at: '2026-12-20T01:00:00Z', account: 'offset', from: '2026-11-01', to: '2026-11-30', count: 7, source: 'file' },
  ];
  const a = loadCash(base(), { cff_import_log: JSON.stringify(log) });
  a.ctcOpenAcct('home');
  const s = a.sheet();
  assert.equal((s.match(/<i class=/g) || []).length, 12);
  assert.match(s, /December 2026<\/span><span class="ct-c-md">Updated 24 Dec 2026/);
  assert.match(s, /December 2025/);
  assert.match(s, /1 Dec 2026 – 24 Dec 2026/);
  assert.match(s, /42 <small>transactions/);
  assert.doesNotMatch(s, /7 <small>transactions/);      // the offset's statement isn't this account's
  assert.match(s, /Mark as closed/);
});

test('editing a past month keeps that month’s date', () => {
  const a = loadCash(base());
  a.ctcOpenAcct('home');
  a.ctcSaveMonth('home', '2026-12', '3500');
  assert.equal(a.CT.home['2026-12'], 3500);
  assert.equal(a.CT_DATES.home['2026-12'], '2026-12-24');
  a.ctcSaveMonth('home', '2025-12', '');
  assert.equal(a.CT.home['2025-12'], undefined);       // a cleared month is removed
});

test('amounts hide with Home’s setting, in the page and its sheets', () => {
  const a = loadCash(base());
  a.hmPref = () => ({ hide: true });
  a.ctcRender();
  assert.match(a.els['cash-calm'].className, /kf-hide/);
  a.ctcOpenAcct('offset');
  assert.match(a.els['ct-c-sheet'].className, /kf-hide/);
});

test('the classic page stays one tap away', () => {
  const a = loadCash(base());
  a.ctcRender();
  assert.match(a.html(), /Use the classic view/);
  a.ctcClassic(true);
  assert.equal(a.ctcUsesClassic(), true);
  assert.equal(a.ctcRender(), false);
  assert.equal(a.els['cash-calm'].hidden, true);
  assert.equal(a.els['cash-classic'].hidden, false);
  assert.equal(JSON.parse(a.store.cff_cash_pref).classic, true);
});

test('a closed account stops counting from the month it was closed, everywhere', () => {
  const a = loadCash({
    ACCOUNTS: [{ id: 'a1', name: 'Old savings', closed: true, closedAt: '2026-12' }, { id: 'a2', name: 'Gone', closed: true }, { id: 'a3', name: 'Everyday' }],
    CT: { a1: { '2026-10': 500 }, a2: { '2026-10': 300 }, a3: { '2026-10': 1000, '2026-12': 1200 } },
  });
  assert.equal(a.ctAudBalanceAt('a1', '2026-10').value, 500);   // its own balance stays
  assert.equal(a.ctAudBalanceAt('a1', '2026-11').value, 500);   // carried, before it closed
  assert.equal(a.ctAudBalanceAt('a1', '2026-12').value, 0);     // from the closing month
  assert.equal(a.ctAudBalanceAt('a2', '2026-11').value, 0);     // no closing month: not carried
  assert.equal(a.ctBankTotal('2026-12', ['a1', 'a2', 'a3']), 1200);
});

test('closing an account records the month it closed, and reopening clears it', () => {
  const a = loadCash({ ACCOUNTS: [{ id: 'a1', name: 'Old savings' }], CT: { a1: { '2026-10': 500 } } });
  a.ctcSetClosed('a1', true);
  assert.equal(JSON.parse(a.store.cff_accounts)[0].closedAt, '2027-01');
  a.ctcSetClosed('a1', false);
  assert.equal('closedAt' in JSON.parse(a.store.cff_accounts)[0], false);
});
