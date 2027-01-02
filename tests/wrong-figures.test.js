// Fixes in 2.12.4 for figures that were wrong across Kelda: category reset, insurance cover,
// debt names in net worth, local dates, the Bank Accounts goal, the Budget year view, bills
// that may have ended, the forecast, mortgage tools, super projections and Borrowing Power.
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
  const el = (id) => (els[id] = els[id] || { id, value: '', innerHTML: '', textContent: '', style: {}, dataset: {},
    classList: { toggle() {}, add() {}, remove() {} }, matches: () => false, getContext: () => null });
  const ctx = {
    console, Date: FixedDate,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
      key: (i) => Object.keys(store)[i] ?? null,
      get length() { return Object.keys(store).length; },
    },
    document: { getElementById: (id) => el(id), querySelectorAll: () => [], querySelector: () => null, addEventListener() {}, documentElement: {} },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    confirm: () => true, toast() {}, ICON: (n) => '<i ' + n + '>', iconTag: () => '',
    fmt: (n) => (n < 0 ? '-' : '') + '$' + Math.abs(Math.round(n)).toLocaleString('en-AU'),
    fmtWhole: (n) => (n < 0 ? '−' : '') + '$' + Math.abs(Math.round(n)).toLocaleString('en-AU'),
  };
  ctx.window = ctx;
  ctx.els = els;
  ctx.store = store;
  vm.createContext(ctx);
  const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  run('js/storage.js');
  Object.assign(ctx, plain(Object.assign({
    TX: [], TRANSFERS: [], MORTGAGE: {}, LIABILITIES: [], LIAB_MONTHLY: {}, SUPER: {}, SUPER_MONTHLY: {},
    EQ_MONTHLY: {}, EQUITIES: [], CT: {}, CT_DATES: {}, CTCFG: {}, BILLS: [], LCATS: [], LBUDGETS: {}, INS: [],
    ACCOUNTS: [{ id: 'home', name: 'Everyday' }],
  }, Object.fromEntries(Object.entries(state).filter(([k]) => k !== 'localStorage')))));
  files.forEach(run);
  ctx.activeTX = () => ctx.TX;
  ctx.isTransferTx = () => false;
  ctx.save = (k, v) => { ctx.saved = { k, v: plain(v) }; };
  ctx.run = (code) => vm.runInContext(code, ctx);
  return ctx;
}

test('dates are local, so the 1st of the month in Sydney is not last month', () => {
  // 8am on 1 Jan 2027 in Sydney is still 31 Dec 2026 in UTC
  const a = loadApp({}, ['js/app.js'], [2027, 0, 1, 8]);
  assert.equal(a.run('today()'), '2027-01-01');
  assert.equal(a.run('thisMonth()'), '2027-01');
});

test('resetting categories keeps the current version, so custom categories survive the next load', () => {
  const a = loadApp({}, ['js/data.js', 'js/pages/categories.js']);
  a.renderCategories = () => {}; a.populateTxCatSelect = () => {};
  a.run('resetDefaultCategories()');
  assert.equal(Number(a.store.cff_cat_version), a.run('CAT_VERSION'));
});

test('insurance cover counts policies saved for one person, not only joint ones', () => {
  const a = loadApp({ INS: [
    { id: 1, type: 'Life', covered: 'brenton', cover: 500000 },
    { id: 2, type: 'Life', covered: 'joint', cover: 100000 },
    { id: 3, type: 'Life', covered: 'shelley', cover: 300000 },
    { id: 4, type: 'Income Protection', covered: 'shelley', ipBenefit: 6000 },
  ] }, ['js/pages/insurance.js']);
  assert.equal(a._insCoverForPerson('b', 'Life'), 600000);
  assert.equal(a._insCoverForPerson('s', 'Life'), 400000);
  assert.equal(a._insIPMonthlyForPerson('s'), 6000);
  assert.equal(a._insIPMonthlyForPerson('b'), 0);
});

test('net worth names each debt by its type instead of a raw code', () => {
  const a = loadApp({ LIABILITIES: [
    { id: 'c', type: 'credit_card', balance: 2400 },
    { id: 'p', type: 'personal_loan', balance: 8000 },
    { id: 'x', type: 'something_new', balance: 100 },
  ] }, ['js/pages/assets.js']);
  const labels = plain(a._assetsLiabSegments().map((s) => s.label)).sort();
  assert.deepEqual(labels, ['Credit Card', 'Other Debt', 'Personal Loan']);
});

test('the transfers chart uses local months, and "All time" starts at the first transfer', () => {
  const a = loadApp({ TRANSFERS: [{ date: '2026-10-14' }, { date: '' }, { date: '2026-11-02' }] },
    ['js/pages/transfers.js'], [2027, 0, 1, 8]);
  a.run("_trPeriod = '6m'");
  assert.deepEqual(plain(a.run('_trGetMonthLabels()')), ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01']);
  a.run("_trPeriod = 'all'");
  assert.deepEqual(plain(a.run('_trGetMonthLabels()')), ['2026-10', '2026-11', '2026-12', '2027-01']);
});

test('the Bank Accounts goal is measured from the start balance, not the whole balance', () => {
  const a = loadApp({
    CT: { home: { '2026-10': 150000, '2026-11': 151000, '2026-12': 152500 } },
    CTCFG: { goalAmt: 2000, goalFreq: 'monthly', goalStart: '2026-10' },
  }, ['js/pages/cash.js']);
  a.ctBankTotal = (m) => a.CT.home[m] || 0;
  a.ctAllMonths = () => Object.keys(a.CT.home).sort();
  a.ctGoalStatus();
  const html = a.els['ct-goal-status'].innerHTML;
  assert.doesNotMatch(html, /Goal reached/);
  assert.match(html, /Saved \$2,500 since Oct 2026, \$1,500 behind the goal line/);
});

test('the Budget year view counts only the months so far for the current year', () => {
  const a = loadApp({}, ['js/pages/bva.js']);
  const now = new a.Date(2027, 2, 15, 12); // 15 March 2027: 2 months plus 15 of 31 days
  assert.equal(a.bvaBudgetMonths(2026, now), 12);
  assert.ok(Math.abs(a.bvaBudgetMonths(2027, now) - (2 + 15 / 31)) < 1e-9);
});

test('a bill that may have ended drops out of the Bills page totals and charts', () => {
  const ended = { id: 'lens', status: 'confirmed', source: 'detected', frequency: 'monthly', isAnnual: false,
    nextDueDate: '2026-07-09', lastSeenDate: '2026-06-09', amount: 512 };
  const annualEnded = { id: 'mag', status: 'confirmed', source: 'detected', frequency: 'annual', isAnnual: true,
    nextDueDate: '2025-09-14', lastSeenDate: '2024-09-14', amount: 120 };
  const live = { id: 'net', status: 'confirmed', source: 'detected', frequency: 'monthly',
    nextDueDate: '2027-01-20', lastSeenDate: '2026-12-20', amount: 89 };
  const a = loadApp({ BILLS: [ended, annualEnded, live] }, ['js/pages/bills.js']);
  a.today = () => '2027-01-15';
  assert.deepEqual(plain(a.blProjectOccurrences(a.BILLS[0], 30)), []);
  assert.deepEqual(plain(a.blProjectOccurrences(a.BILLS[2], 30)), ['2027-01-20']);
  // Past charges still show; nothing is projected after the last one
  const occ = plain(a.blOccurrencesInRange(a.BILLS[0], '2026-06-01', '2027-03-31'));
  assert.equal(occ.length, 1);
  assert.ok(occ.every((d) => d <= '2026-06-09'));
  assert.equal(a.blAnnualBuffer(a.BILLS[1]), 0);
  assert.equal(a.blTotalAnnualBuffer(), 0);
});

test('the forecast uses average money in and out, not figures made up from the net', () => {
  const a = loadApp({ TX: [
    { date: '2026-11-05', type: 'income', amount: 10000 }, { date: '2026-11-20', type: 'expense', amount: 7000 },
    { date: '2026-12-05', type: 'income', amount: 12000 }, { date: '2026-12-20', type: 'expense', amount: 9000 },
  ] }, ['js/pages/forecast.js']);
  a.fc2TaxOn = () => false;
  const months = a.fc2BuildBaseline();
  const feb = months.find((m) => m.month === '2027-02');
  assert.equal(feb.isAvgProxy, true);
  assert.equal(feb.income, 11000);
  assert.equal(feb.expenses, 8000);
  assert.equal(feb.net, 3000);
});

test('the forecast adds the bank balance to the 12-month net, or labels it as a change', () => {
  const a = loadApp({ localStorage: { forecastStartingBalance: '20000' } }, ['js/pages/forecast.js']);
  a.fc2TaxOn = () => false;
  const months = Array.from({ length: 12 }, (_, i) => ({ month: 'm' + i, label: 'M' + i, net: 500, isForecast: true }));
  a.fc2RenderKPIs(months);
  assert.match(a.els['fc2-kpis'].innerHTML, /Projected Cash in 12 Months<\/div><div[^>]*>\$26,000/);
  delete a.store.forecastStartingBalance;
  a.fc2RenderKPIs(months);
  assert.match(a.els['fc2-kpis'].innerHTML, /Net Change Over 12 Months<\/div><div[^>]*>\$6,000/);
});

test('mortgage tools read the property on screen, and a linked loan keeps its repayment', () => {
  const a = loadApp({ MORTGAGE: { balance: 400000, rate: 6, years: 25, properties: [
    { name: 'Home', balance: 400000, rate: 6, years: 25, reptype: 'pi' },
    { name: 'Unit', balance: 0, rate: 0, years: 0, reptype: 'pi' },
  ] } }, ['js/pages/mortgage.js']);
  a.run('_mortgagePropIdx = 1');
  assert.equal(a._mortgageToolsReady(), false); // property 2 has no loan, even though property 1 does
  a.run('_mortgagePropIdx = 0');
  assert.equal(a._mortgageToolsReady(), true);
  assert.equal(a.mortgageMonthlyPayment(a.MORTGAGE.properties[0]), 2577.21);
  assert.equal(a.mortgageMonthlyPayment({ balance: 300000, rate: 6, years: 30, reptype: 'io' }), 1500);
});

test('super uses the 12% guarantee and takes 15% contributions tax off', () => {
  const a = loadApp({}, ['js/pages/insurance.js']);
  assert.equal(a.superSgRate({ sgc: 11.5 }), 12);
  assert.equal(a.superSgRate({}), 12);
  assert.equal(a.superSgRate({ sgc: 14 }), 14);
  const rows = a.projectSuper({ balance: 0, age: 40, retire: 41, salary: 100000, extra: 0, ret: 0, fees: 0, inflation: 0 });
  assert.equal(Math.round(rows[1].nominal), 10200); // 12% of $100,000, less 15%
});

test('Borrowing Power keeps your changes and averages whole months only', () => {
  const a = loadApp({ TX: [
    { date: '2026-01-10', type: 'income', amount: 1000, catId: 'salary' }, // 12 whole months back: counted
    { date: '2025-12-31', type: 'income', amount: 9999, catId: 'salary' }, // before the window
    { date: '2027-01-05', type: 'income', amount: 7777, catId: 'salary' }, // this month isn't over: left out
    { date: '2026-10-03', type: 'expense', amount: 300, catId: 'food_eating_out', subcategory: 'Groceries' },
    { date: '2026-09-30', type: 'expense', amount: 999, catId: 'food_eating_out', subcategory: 'Groceries' },
    { date: '2027-01-03', type: 'expense', amount: 999, catId: 'food_eating_out', subcategory: 'Groceries' },
  ] }, ['js/pages/borrowing.js']);
  ['bcRestore', 'bcRenderReview', 'bcRenderBadges'].forEach((f) => { a[f] = () => {}; });
  a.bcSync();
  const st = () => plain(a.run('bcST'));
  assert.equal(st().bc_b1_salary, 1000);
  assert.equal(st().bc_exp_groceries, 100);
  // You correct the salary; the next open keeps it
  a.run("bcST.bc_b1_salary = '95000'");
  a.bcSync();
  assert.equal(st().bc_b1_salary, '95000');
  // Clear the box and the figure from your data comes back
  a.run("bcST.bc_b1_salary = ''");
  a.bcSync();
  assert.equal(st().bc_b1_salary, 1000);
});
