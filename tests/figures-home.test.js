// Wrong figures on the classic Home dashboard and the Net worth page: budgets pro-rated as
// the Budget page does, assets kept apart from debts, one spending rule, and net worth with
// one row per asset type. Run: node --test "tests/**/*.test.js". Every figure is made up.
process.env.TZ = 'Australia/Sydney';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const plain = (x) => JSON.parse(JSON.stringify(x));

// Today is fixed at 15 Jan 2027, halfway through January (15 of 31 days).
function loadApp(state = {}, stored = {}) {
  const store = {};
  Object.keys(stored).forEach((k) => { store[k] = typeof stored[k] === 'string' ? stored[k] : JSON.stringify(stored[k]); });
  class FixedDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(2027, 0, 15, 12); }
    static now() { return new Date(2027, 0, 15, 12).getTime(); }
  }
  const els = {};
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
      body: null, addEventListener() {}, querySelectorAll: () => [],
      // Canvases are left out, so no chart is drawn
      getElementById: (id) => (/chart|canvas|nw-history/.test(id) ? null : (els[id] = els[id] || { id, innerHTML: '', textContent: '', style: {} })),
    },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    confirm: () => true, toast() {}, go() {}, showUndoToast() {},
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  run('js/storage.js');
  run('js/app.js');
  run('js/icons.js');
  Object.assign(ctx, plain(Object.assign({
    TX: [], TRANSFERS: [], LBUDGETS: {}, MORTGAGE: {}, LIABILITIES: [], LIAB_MONTHLY: {}, SUPER: {}, SUPER_MONTHLY: {},
    EQ_MONTHLY: {}, EQUITIES: [], CT: {}, CT_DATES: {}, CTCFG: {}, BILLS: [], GOALS: [], activeProfile: 'joint',
    ACCOUNTS: [{ id: 'home', name: 'Everyday' }],
    LCATS: [{ id: 'groc', name: 'Groceries', type: 'expense' }, { id: 'dine', name: 'Dining out', type: 'expense' }],
  }, state)));
  run('js/core.js');
  ['js/networth.js', 'js/pages/cash.js', 'js/pages/super.js', 'js/pages/equities.js', 'js/pages/liabilities.js',
    'js/pages/mortgage.js', 'js/pages/insurance.js', 'js/pages/dashboard.js', 'js/pages/assets.js'].forEach(run);
  ctx.EQUITIES = plain(state.EQUITIES || []);
  ['liabRenderPage', 'renderLiabMonthlyGrid', '_superRefresh', 'renderSuperMonthlyGrid'].forEach((f) => { ctx[f] = () => {}; });
  Object.assign(ctx, { goalCtx: () => ({}), fc2GetMonths: () => [], hasSecondUser: () => false, getUserName: (p) => p, go() {}, today: () => '2027-01-15' });
  ctx.els = els;
  ctx.run = (c) => vm.runInContext(c, ctx);
  return ctx;
}
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

// ── 1. Budget tile ───────────────────────────────────────────

test('classic Home, year to date: January counts only the part of its budget that has passed', () => {
  // $1,240 a month (14,880 a year), nothing spent: by 15 Jan, 15/31 of a month is due
  const a = loadApp({}, { cff_budgets_v2: { groc: [{ from: '0000-01', annual: 14880, lumpy: false }] } });
  const b = a.kdBudgetActualsRange(a.kdPeriodRange('ytd'));
  assert.equal(Math.round(b.budgeted), 600);
  assert.equal(Math.round(b.left), 600);
});

test('classic Home, last year: each month uses the budget in force then, not today’s times 12', () => {
  // $6,000 a year until July 2026, then $12,000 a year: 2026 is 6 × 500 + 6 × 1,000
  const a = loadApp({
    TX: [{ id: 1, date: '2026-03-10', type: 'expense', amount: 700, catId: 'groc' }],
  }, { cff_budgets_v2: { groc: [{ from: '0000-01', annual: 6000, lumpy: false }, { from: '2026-07', annual: 12000, lumpy: false }] } });
  const b = a.kdBudgetActualsRange(a.kdPeriodRange('lastYear'));
  assert.equal(b.budgeted, 9000);
  assert.equal(b.spent, 700);
  assert.equal(b.left, 8300);
});

test('classic Home, last month: December’s own budget', () => {
  const a = loadApp({ TX: [{ id: 1, date: '2026-12-10', type: 'expense', amount: 100, catId: 'groc' }] },
    { cff_budgets_v2: { groc: [{ from: '0000-01', annual: 1200, lumpy: false }, { from: '2027-01', annual: 2400, lumpy: false }] } });
  const b = a.kdBudgetActualsRange(a.kdPeriodRange('lastMonth'));
  assert.equal(b.budgeted, 100);
  assert.equal(b.left, 0);
});

// ── 2. Your assets tile ──────────────────────────────────────

const fullState = {
  CT: { home: { '2026-12': 20000 } },
  SUPER: { b: { balance: 100000 } },
  MORTGAGE: { properties: [{ id: 1, name: 'House', homeValue: 800000, balance: 500000, acquiredDate: '2020-01-01' }] },
  EQUITIES: [],
  EQ_MONTHLY: { '2027-01': { closing: 30000 } },
};
const fullStored = (assets) => ({
  kf_profile: 'full', kf_user_name: 'Sam',
  kf_assets: assets,
  kf_ip_properties: [
    { id: 'ip1', currentMarketValue: 650000, loan: { currentBalance: 400000 } },
    // Linked to the Mortgage-page house, so already in Property
    { id: 'ip2', currentMarketValue: 800000, keldaLoanRef: 'mortgage:1' },
  ],
});

test('classic Home, full profile: total assets leave debts out and include investment property', () => {
  const a = loadApp(fullState, fullStored(['property', 'equities', 'super', 'liabilities', 'investment-property']));
  assert.equal(a.kdInvestmentPropertyValue(), 650000);
  a.kdRenderDashboard();
  const t = text(a.els['page-dashboard'].innerHTML);
  assert.match(t, /Your assets/);
  assert.match(t, /Investment property \$650,000/);
  assert.match(t, /Liabilities −\$500,000/);
  // 800,000 + 30,000 + 100,000 + 650,000, with the $500,000 debt shown but not taken off
  assert.match(t, /Total assets \$1,580,000/);
  assert.doesNotMatch(t, /Cashflow forecast/);
});

test('classic Home, full profile with Property picked keeps the assets tile; household gets the forecast', () => {
  const a = loadApp(fullState, fullStored(['property']));
  a.kdRenderDashboard();
  assert.match(text(a.els['page-dashboard'].innerHTML), /Your assets.*Total assets \$800,000/);
  assert.doesNotMatch(a.els['page-dashboard'].innerHTML, /Cashflow forecast/);
  const h = loadApp(fullState, Object.assign(fullStored([]), { kf_profile: 'household' }));
  h.kdRenderDashboard();
  assert.match(h.els['page-dashboard'].innerHTML, /Cashflow forecast/);
});

// ── 3. Transfers that aren't paired ──────────────────────────

test('an unpaired transfer is not spending on classic Home, Home or Budget', () => {
  const a = loadApp({ TX: [
    { id: 1, date: '2026-12-05', type: 'expense', amount: 80, catId: 'groc' },
    { id: 2, date: '2026-12-06', type: 'expense', amount: 5000, catId: 'transfers' },
    { id: 3, date: '2026-12-07', type: 'expense', amount: 3000, category: 'Transfers' },
  ] });
  assert.equal(a.activeTX().length, 1);
  assert.equal(a.kdPeriodCashflow(a.kdPeriodRange('lastMonth')).expenses, 80);
  assert.equal(a.kcTotals(a.kcPeriod('calendar', 2026)).spent, 80);
});

// ── 4. One spending rule ─────────────────────────────────────

test('classic Home cashflow counts spending by the core rule, deleted categories included', () => {
  const a = loadApp({ TX: [
    { id: 1, date: '2026-12-05', type: 'expense', amount: 80, catId: 'groc' },
    { id: 2, date: '2026-12-06', type: 'expense', amount: 45, catId: 'pets' }, // category since deleted
    { id: 3, date: '2026-12-07', type: 'expense', amount: 20, catId: 'dine', person: 'shelley' },
    { id: 4, date: '2026-12-08', type: 'income', amount: 1000 },
  ], activeProfile: 'brenton' });
  const range = a.kdPeriodRange('lastMonth');
  const tot = a.kcTotals(range.period);
  const cf = a.kdPeriodCashflow(range);
  assert.equal(cf.expenses, 125);
  assert.equal(cf.expenses, tot.spent);
  assert.equal(tot.uncategorised, 45);
  assert.equal(cf.surplus, 875);
});

test('classic Home budget spending matches the Budget page for a category', () => {
  const a = loadApp({ TX: [
    { id: 1, date: '2026-12-05', type: 'expense', amount: 80, catId: 'groc' },
    { id: 2, date: '2026-12-06', type: 'expense', amount: 40, category: 'Groceries' },
  ] }, { cff_budgets_v2: { groc: [{ from: '0000-01', annual: 2400, lumpy: false }] } });
  a.catIdFor = (name) => (name === 'Groceries' ? 'groc' : '');
  const range = a.kdPeriodRange('lastMonth');
  assert.equal(a.kdBudgetActualsRange(range).spent, a.kcTotals(range.period).byCat.groc);
});

// ── 12. Net worth page ───────────────────────────────────────

test('Net worth page: investments get a row, the offset shows once, and Home agrees', () => {
  const a = loadApp({
    CT: { home: { '2026-12': 20000 }, offset: { '2026-12': 50000 } },
    ACCOUNTS: [{ id: 'home', name: 'Everyday' }, { id: 'offset', name: 'Offset' }],
    MORTGAGE: { properties: [{ id: 1, name: 'House', homeValue: 800000, balance: 500000, offset: 50000, acquiredDate: '2020-01-01' }] },
    EQ_MONTHLY: { '2027-01': { closing: 30000 } },
  });
  a.renderAssets();
  const nw = a.computeCurrentNetWorth();
  assert.equal(nw.equities, 30000);
  assert.match(text(a.els['assets-equities'].innerHTML), /Total Investments \$30,000\.00/);
  // The offset is cash, counted under Bank, and not listed again under Property
  assert.match(text(a.els['assets-bank'].innerHTML), /\$50,000\.00/);
  assert.doesNotMatch(a.els['assets-property'].innerHTML, /Offset/);
  // Rows add up to gross assets, which carries the offset once
  const gross = 20000 + 50000 + 800000 + 30000;
  assert.match(text(a.els['assets-stats'].innerHTML), new RegExp('Gross Assets \\$' + gross.toLocaleString('en-AU') + '\\.00'));
  assert.equal(nw.netWorth, gross - 500000);
  // Home's net worth tile shows the same figure
  const home = loadHomeTile(a);
  assert.match(text(home), new RegExp('\\$' + (gross - 500000).toLocaleString('en-AU')));
});

function loadHomeTile(a) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/pages/home.js'), 'utf8'), a, { filename: 'js/pages/home.js' });
  return a.hmTileNetworth(a.kcPeriod('calendar', 2026));
}
