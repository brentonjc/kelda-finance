// Dashboard fixes in 2.12.3: net worth change from balances, bill due dates that move on,
// and budget bars on one scale. Run: node --test "tests/**/*.test.js". Every figure is made up.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const plain = (x) => JSON.parse(JSON.stringify(x));

// Today is fixed at 15 Jan 2027, as in the net worth tests.
function loadApp(state = {}) {
  const store = {};
  class FixedDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(2027, 0, 15, 12); }
    static now() { return new Date(2027, 0, 15, 12).getTime(); }
  }
  const ctx = {
    console, Date: FixedDate,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
      key: (i) => Object.keys(store)[i] ?? null,
      get length() { return Object.keys(store).length; },
    },
    document: { getElementById: () => null, querySelectorAll: () => [], addEventListener() {} },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    confirm: () => true, toast() {}, today: () => '2027-01-15',
    fmtWhole: (n) => (n < 0 ? '−' : '') + '$' + Math.abs(Math.round(n)).toLocaleString('en-AU'),
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  run('js/storage.js');
  Object.assign(ctx, plain(Object.assign({
    TX: [], TRANSFERS: [], MORTGAGE: {}, LIABILITIES: [], LIAB_MONTHLY: {}, SUPER: {}, SUPER_MONTHLY: {},
    EQ_MONTHLY: {}, EQUITIES: [], CT: {}, CT_DATES: {}, CTCFG: {}, BILLS: [], LCATS: [],
    ACCOUNTS: [{ id: 'home', name: 'Everyday' }],
  }, state)));
  ['js/networth.js', 'js/pages/cash.js', 'js/pages/super.js', 'js/pages/equities.js', 'js/pages/liabilities.js',
    'js/pages/mortgage.js', 'js/pages/insurance.js', 'js/pages/bills.js', 'js/pages/dashboard.js'].forEach(run);
  ctx.EQUITIES = plain(state.EQUITIES || []);
  ['liabRenderPage', 'renderLiabMonthlyGrid', '_superRefresh', 'renderSuperMonthlyGrid'].forEach((f) => { ctx[f] = () => {}; });
  ctx.activeTX = () => ctx.TX;
  ctx.save = (k, v) => { ctx.saved = { k, v: plain(v) }; };
  return ctx;
}

test('the net worth change comes from balances, not income minus spending', () => {
  const a = loadApp({
    CT: { home: { '2026-11': 50000, '2026-12': 56000 } },
    TX: [{ date: '2026-12-05', type: 'income', amount: 9000 }, { date: '2026-12-10', type: 'expense', amount: 12000 }],
  });
  const lastMonth = a.kdPeriodRange('lastMonth');
  assert.deepEqual(plain(lastMonth.months), ['2026-12']);
  assert.equal(lastMonth.deltaSuffix, 'last month');
  assert.equal(a.kdPeriodCashflow(lastMonth).surplus, -3000);
  assert.equal(a.kdNetWorthChange(lastMonth), 6000);
  assert.equal(a.kdNwDeltaText(6000, lastMonth), '↑ $6,000 last month');
});

test('no change is shown when the period starts before any recorded balance', () => {
  const a = loadApp({ CT: { home: { '2026-12': 56000 } } });
  assert.equal(a.kdNetWorthChange(a.kdPeriodRange('lastYear')), null);
  assert.match(a.kdNwDeltaText(null, a.kdPeriodRange('lastYear')), /^No net worth history for last year yet$/);
});

test('a bill whose date has passed moves on to its next date on the same schedule', () => {
  const a = loadApp({ BILLS: [
    { id: 'm', displayName: 'Council rates', status: 'confirmed', source: 'manual', frequency: 'quarterly', nextDueDate: '2026-07-20', lastSeenDate: '', amount: 500 },
    { id: 'w', displayName: 'Internet', status: 'confirmed', source: 'detected', frequency: 'monthly', nextDueDate: '2027-01-08', lastSeenDate: '2026-12-08', amount: 89 },
    { id: 'f', displayName: 'Fixed future', status: 'confirmed', source: 'manual', frequency: 'monthly', nextDueDate: '2027-02-01', lastSeenDate: '', amount: 10 },
  ] });
  assert.equal(a.blRollDueDatesForward(), true);
  assert.deepEqual(a.BILLS.map((b) => b.nextDueDate), ['2027-01-20', '2027-02-08', '2027-02-01']);
  assert.equal(a.blRollDueDatesForward(), false);
});

test('a detected bill that stopped charging is set aside, not rolled forward', () => {
  const a = loadApp({ BILLS: [
    { id: 'lens', displayName: 'Lens order', status: 'confirmed', source: 'detected', frequency: 'monthly', nextDueDate: '2026-07-09', lastSeenDate: '2026-06-09', amount: 512 },
    { id: 'man', displayName: 'Tax payment', status: 'confirmed', source: 'manual', frequency: 'quarterly', nextDueDate: '2026-10-17', lastSeenDate: '', amount: 19000 },
  ] });
  assert.equal(a.blMayHaveEnded(a.BILLS[0]), true);
  assert.equal(a.blMayHaveEnded(a.BILLS[1]), false);
  a.blRollDueDatesForward();
  assert.equal(a.BILLS[0].nextDueDate, '2026-07-09');
  assert.equal(a.BILLS[1].nextDueDate, '2027-01-17');
});

test('an over-budget bar is drawn to scale, in the danger colour, with the amount over', () => {
  const a = loadApp();
  const svg = a.kdBudgetChart([
    { name: 'Childcare', cap: 1000, spent: 1500 },
    { name: 'Groceries', cap: 2000, spent: 1000 },
  ]);
  assert.match(svg, /fill="var\(--red\)"/);
  assert.match(svg, />\+\$500</);
  assert.match(svg, />Childcare</);
  assert.doesNotMatch(svg, />over</);
  assert.doesNotMatch(svg, /var\(--pink\)/);
  // Groceries (the bigger budget) is drawn first, spent at half of the 2,000 scale: 46 of 92
  assert.match(svg, /y="64" width="34" height="46"/);
});

test('budget labels keep whole words up to about 10 characters', () => {
  const a = loadApp();
  assert.equal(a.kdBudgetLabel('Holidays'), 'Holidays');
  assert.equal(a.kdBudgetLabel('Home and utilities'), 'Home and…');
  assert.equal(a.kdBudgetLabel('Superannuation'), 'Superannu…');
});
