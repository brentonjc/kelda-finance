// Figures on Goals, Bank Accounts, balance sync undo, Debts, Insurance and Investments:
// honest goal wording and pace, converted and signed balances with their dates, past-month
// edits, account deletion, refresh after an undo, debt labels, offset payoff, debt-to-income,
// the saved needs analysis and mortgage share, and Top Holdings grouped by holding.
// Run: node --test "tests/**/*.test.js". Every figure is made up.
process.env.TZ = 'Australia/Sydney';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const plain = (x) => JSON.parse(JSON.stringify(x));

// `at` is the local time the app sees as now. Default: 15 Jan 2027, midday in Sydney.
function loadApp(state = {}, files = [], at = [2027, 0, 15, 12]) {
  const store = Object.assign({}, state.localStorage || {});
  class FixedDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(...at); }
    static now() { return new Date(...at).getTime(); }
  }
  const els = {};
  const el = (id) => (els[id] = els[id] || { id, value: '', placeholder: '', innerHTML: '', textContent: '', style: {}, dataset: {},
    classList: { toggle() {}, add() {}, remove() {} }, matches: () => false, getContext: () => null, querySelectorAll: () => [] });
  const ctx = {
    console: { log() {}, warn() {}, error() {} }, Date: FixedDate,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
      key: (i) => Object.keys(store)[i] ?? null,
      get length() { return Object.keys(store).length; },
    },
    document: { getElementById: (id) => el(id), querySelectorAll: () => [], querySelector: () => null, addEventListener() {}, documentElement: {} },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    confirm: () => true, toast() {},
    fmt: (n) => (n < 0 ? '-' : '') + '$' + Math.abs(Math.round(n)).toLocaleString('en-AU'),
    today: () => new FixedDate().toISOString().slice(0, 10),
    thisMonth: () => '2027-01',
    getAccountName: (id) => id, getUserName: (p) => p, hasSecondUser: () => true,
  };
  ctx.window = ctx;
  ctx.els = els;
  ctx.store = store;
  vm.createContext(ctx);
  const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  run('js/storage.js');
  run('js/icons.js');
  Object.assign(ctx, plain(Object.assign({
    TX: [], TRANSFERS: [], MORTGAGE: {}, LIABILITIES: [], LIAB_MONTHLY: {}, SUPER: {}, EQUITIES: [],
    CT: {}, CT_DATES: {}, CTCFG: {}, INS: [], GOALS: [], ACCOUNTS: [{ id: 'home', name: 'Everyday' }],
  }, Object.fromEntries(Object.entries(state).filter(([k]) => k !== 'localStorage')))));
  files.forEach(run);
  ctx.activeTX = () => ctx.TX;
  ctx.run = (code) => vm.runInContext(code, ctx);
  return ctx;
}
const GOAL_FILES = ['js/goals-calc.js', 'js/pages/cash.js', 'js/core.js', 'js/pages/goals.js'];

// ── 9. Goals ──────────────────────────────────────────────────

test('a goal with no target date gives a finish date at its pace, without saying "on track"', () => {
  const a = loadApp({}, GOAL_FILES);
  const g = a.makeGoal({ name: 'Car', target: 10000, createdAt: '2026-01-10' });
  g.contributions = [{ id: 'c1', date: '2026-10-05', amount: 6000, person: 'joint' }];
  a.GOALS = [g];
  // 6,000 over the last 6 full months = 1,000 a month, 4,000 to go → 4 months from Jan 2027
  const txt = a._goalProjection(g, a.goalCtx());
  assert.doesNotMatch(txt, /on track/i);
  assert.equal(txt, 'At this pace, done around May 2027');
});

test('goal pace averages the last 6 full months, so one big month does not set it', () => {
  const a = loadApp({}, GOAL_FILES);
  const g = a.makeGoal({ name: 'Trip', target: 20000, createdAt: '2026-01-10' });
  g.contributions = [{ id: 'c1', date: '2026-12-05', amount: 1200, person: 'joint' }];
  assert.equal(a.goalPace(g, a.goalCtx()), 200); // 1,200 / 6, not 1,200 / 3
  const young = a.makeGoal({ name: 'New', target: 20000, createdAt: '2026-11-03' });
  young.contributions = [{ id: 'c2', date: '2026-12-05', amount: 1200, person: 'joint' }];
  assert.equal(a.goalPace(young, a.goalCtx()), 600); // only 2 full months so far
});

test('a linked goal reads the account in A$, a credit card as owed, with its as-of date', () => {
  const a = loadApp({
    ACCOUNTS: [{ id: 'usd', name: 'US Saver', currency: 'USD', fxRate: 1.5 }, { id: 'card', name: 'Card', acctType: 'Credit Card' },
      { id: 'norate', name: 'Euro', currency: 'EUR' }],
    CT: { usd: { '2026-12': 1000 }, card: { '2026-12': 800 }, norate: { '2026-12': 500 } },
    CT_DATES: { usd: { '2026-12': '2026-12-31' } },
  }, GOAL_FILES);
  assert.equal(a._goalCtBalance('usd'), 1500);
  assert.equal(a._goalCtBalance('card'), -800);
  assert.equal(a._goalCtBalance('norate'), null); // no rate: not counted as €500 = A$500
  assert.deepEqual(plain(a._goalCtHistory('usd')), [{ month: '2026-12', value: 1500 }]);
  a.GOALS = [a.makeGoal({ name: 'Holiday', target: 3000, accountId: 'usd', createdAt: '2026-06-01' })];
  a.run('GOALS = this.GOALS');
  a.renderGoalCards();
  const html = a.els['goals-cards-list'].innerHTML;
  assert.match(html, /\$1,500\.00 saved of \$3,000\.00/);
  assert.match(html, /<span class="goal-asof tone-amber">as of 31 Dec, 15 days old<\/span>/);
});

// ── 10. Bank Accounts ─────────────────────────────────────────

function cashApp(state) {
  const a = loadApp(state, ['js/pages/cash.js']);
  ['ctRenderSummary', 'ctRenderChart', 'ctRenderNet', 'ctGoalStatus', 'renderCashTracker'].forEach((f) => { a[f] = () => {}; });
  return a;
}

test('editing a past month keeps that month\'s date; this month\'s edit is dated today', () => {
  const a = cashApp({ CT: { home: { '2026-10': 100, '2026-11': 200, '2027-01': 300 } }, CT_DATES: { home: { '2026-11': '2026-11-28' } } });
  a.ctSaveEntry('home', '2026-11', '250');
  a.ctSaveEntry('home', '2026-10', '150');
  a.ctSaveEntry('home', '2027-01', '350');
  const dates = plain(a.run('CT_DATES.home'));
  assert.equal(dates['2026-11'], '2026-11-28');
  assert.equal(dates['2026-10'], '2026-10-31'); // no date saved: the month's own end
  assert.equal(dates['2027-01'], '2027-01-15');
  assert.equal(a.run('CT.home["2026-11"]'), 250);
});

test('account card headers show the A$ figure, a credit card as owed, and no rate in its own currency', () => {
  const a = cashApp({
    ACCOUNTS: [{ id: 'usd', name: 'US Saver', currency: 'USD', fxRate: 1.5 }, { id: 'card', name: 'Card', acctType: 'Credit Card' },
      { id: 'usd2', name: 'US Other', currency: 'USD' }],
    CT: { usd: { '2026-12': 1000 }, card: { '2026-12': 800 }, usd2: { '2026-12': 1000 } },
  });
  const header = (id) => {
    a.ctRenderAcct(a.run('CT_ACCTS').find((x) => x.id === id));
    return a.els['ct-acct-' + id].innerHTML.match(/<div class="acct-total"[^>]*>([^<]*)<\/div>/)[1];
  };
  assert.equal(header('usd'), '$1,500');
  assert.equal(header('card'), '-$800');
  assert.equal(header('usd2'), 'USD $1,000');
});

test('deleting an account removes its balances and their dates', () => {
  const a = cashApp({
    ACCOUNTS: [{ id: 'home', name: 'Everyday', isCore: true }, { id: 'acct_x', name: 'Old', isCore: false }],
    CT: { home: { '2026-12': 1 }, acct_x: { '2026-12': 500 } },
    CT_DATES: { home: { '2026-12': '2026-12-31' }, acct_x: { '2026-12': '2026-12-31' } },
  });
  a.ctDeleteAccount('acct_x');
  assert.equal(a.run('CT.acct_x'), undefined);
  assert.equal(a.run('CT_DATES.acct_x'), undefined);
  assert.deepEqual(JSON.parse(a.store.cff_ct_dates), { home: { '2026-12': '2026-12-31' } });
  assert.deepEqual(Object.keys(JSON.parse(a.store.cff_ct)), ['home']);
});

// ── 11. Balance sync undo ─────────────────────────────────────

test('undoing an import redraws Bank Accounts and Goals from the restored balances', () => {
  const a = loadApp({ CT: { home: { '2026-12': 100 } } }, ['js/pages/cash.js', 'js/pages/export.js', 'js/pages/balancesync.js']);
  const seen = [];
  let undo = null;
  a.run(`
    csvCommitRows = function() { CT.home['2026-12'] = 999; return 1; };
    csvFinishImport = function() {};
    renderTx = function() {}; renderDashboard = function() {};
    showUndoToast = function(m, ms, fn) { this.undoFn = fn; };
    _bsCheck = { acctId: 'home', name: 'Everyday', target: {} };
  `);
  a.renderCashTracker = () => seen.push(['cash', a.run('CT.home["2026-12"]')]);
  a.renderGoalsPage = () => seen.push(['goals', a.run('CT.home["2026-12"]')]);
  a.bsCommit(false);
  assert.equal(a.run('CT.home["2026-12"]'), 999);
  a.run('undoFn()');
  assert.deepEqual(seen, [['cash', 100], ['goals', 100]]);
});

// ── 13. Debts ─────────────────────────────────────────────────

test('debt type labels show an icon and the name, not the icon key as text', () => {
  const a = loadApp({ LIABILITIES: [{ id: 'c1', type: 'credit_card', lender: 'Example Card', balance: 1200, rate: 20, payment: 100 }] },
    ['js/pages/liabilities.js']);
  a.liabRenderList();
  const html = a.els['liab-list'].innerHTML;
  assert.match(html, /<i class="ti ti-credit-card"><\/i> Credit Card<\/span>/);
  assert.doesNotMatch(html, /credit-card Credit Card/);
  a.renderLiabMonthlyGrid();
  assert.match(a.els['liab-monthly-grid'].innerHTML, /<span class="liab-mo-ico"><i class="ti ti-credit-card"><\/i><\/span>/);
});

test('a mortgage with an offset account pays off sooner', () => {
  const prop = { id: 'p1', name: 'Home', balance: 500000, rate: 6, years: 25, reptype: 'pi', offset: 0 };
  const none = loadApp({ MORTGAGE: { properties: [prop] } }, ['js/pages/liabilities.js']);
  assert.equal(none.liabAllMortgages()[0].payoffDate, 'Jan 2052');
  const off = loadApp({ MORTGAGE: { properties: [Object.assign({}, prop, { offset: 100000 })] } }, ['js/pages/liabilities.js']);
  const m = off.liabAllMortgages()[0];
  assert.ok(Number(m.payoffDate.slice(-4)) < 2049, m.payoffDate);
  // A debt linked to the property uses the same offset for its payoff date
  const l = { id: 'l1', type: 'mortgage', lender: 'Bank', balance: 500000, rate: 6, payment: 3221.51, termMonths: 300 };
  const linked = loadApp({ LIABILITIES: [l], MORTGAGE: { properties: [Object.assign({}, prop, { offset: 100000, linkedLiabilityId: 'l1' })] } },
    ['js/pages/liabilities.js']);
  const unlinked = loadApp({ LIABILITIES: [l] }, ['js/pages/liabilities.js']);
  assert.equal(linked.liabDebtFreeDate(linked.LIABILITIES[0]), m.payoffDate);
  assert.equal(unlinked.liabDebtFreeDate(unlinked.LIABILITIES[0]), 'Jan 2052');
});

test('debt-to-income uses whole months of income, not the month so far', () => {
  const a = loadApp({
    LIABILITIES: [{ id: 'p', type: 'personal_loan', lender: 'Lender', balance: 10000, rate: 9, payment: 1000 }],
    TX: [
      { date: '2027-01-03', type: 'income', amount: 500 }, // early this month: only some pay so far
      { date: '2026-12-15', type: 'income', amount: 10000 }, { date: '2026-11-15', type: 'income', amount: 10000 },
      { date: '2026-10-15', type: 'income', amount: 10000 },
    ],
  }, ['js/pages/liabilities.js']);
  assert.equal(a.liabDTI(), 10);
});

// ── 14. Insurance ─────────────────────────────────────────────

test('the needs analysis inputs are saved and come back ahead of the pre-fills', () => {
  const a = loadApp({ MORTGAGE: { balance: 600000 } }, ['js/pages/insurance.js']);
  a.document.getElementById('li-b-income').value = '100000';
  a.document.getElementById('li-b-mortshare').value = '40';
  a.liNeedsChanged();
  const saved = JSON.parse(a.store.cff_ins_needs);
  assert.equal(saved.b.income, '100000');
  assert.equal(saved.b.mortshare, '40');
  assert.equal(saved.b.mortgage, undefined); // empty fields aren't saved

  const b = loadApp({ MORTGAGE: { balance: 600000 }, SUPER: { b: { salary: 90000 } }, localStorage: { cff_ins_needs: a.store.cff_ins_needs } },
    ['js/pages/insurance.js']);
  b.liInitNeeds();
  assert.equal(b.els['li-b-income'].value, '100000'); // saved, not the super salary
  assert.equal(b.els['li-b-mortshare'].value, '40');
  assert.equal(String(b.els['li-b-mortgage'].value), '600000'); // empty: pre-filled with the whole balance
  assert.equal(String(b.els['li-s-mortgage'].value), '600000');
});

test('each person\'s need uses their share of the mortgage: 50% each for two, 100% for one', () => {
  const a = loadApp({}, ['js/pages/insurance.js']);
  a.document.getElementById('li-b-income').value = '100000';
  a.document.getElementById('li-b-mortgage').value = '600000';
  assert.equal(a._computeNeedsData('b').mortgage, 300000);
  a.hasSecondUser = () => false;
  assert.equal(a._computeNeedsData('b').mortgage, 600000);
  a.document.getElementById('li-b-mortshare').value = '30';
  assert.equal(a._computeNeedsData('b').mortgage, 180000);
  a.document.getElementById('li-b-mortshare').value = '0';
  assert.equal(a._computeNeedsData('b').mortgage, 0);
});

// ── 15. Investments ───────────────────────────────────────────

test('Top Holdings adds each purchase into its holding before ranking', () => {
  const a = loadApp({ EQUITIES: [
    { id: 1, type: 'stock', ticker: 'AAA', company: 'Alpha', qty: 10, cost: 1, currentPrice: 100, sales: [] }, // 1,000
    { id: 2, type: 'stock', ticker: 'aaa.ax', company: 'Alpha', qty: 10, cost: 1, currentPrice: 100, sales: [] }, // 1,000
    { id: 3, type: 'stock', ticker: 'BBB', company: 'Beta', qty: 15, cost: 1, currentPrice: 100, sales: [] }, // 1,500
    { id: 4, type: 'stock', ticker: '', company: 'Gamma Fund', qty: 3, cost: 1, currentPrice: 100, sales: [] }, // 300
    { id: 5, type: 'stock', ticker: '', company: 'gamma fund', qty: 3, cost: 1, currentPrice: 100, sales: [] }, // 300
  ] }, ['js/pages/equities.js']);
  assert.deepEqual(plain(a.eqTopHoldings(10).map((h) => [h.label, h.value])),
    [['AAA', 2000], ['BBB', 1500], ['Gamma Fund', 600]]);
  assert.equal(a.eqTopHoldings(1).length, 1);
});
