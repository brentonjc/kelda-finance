// Planning figures: Borrowing Power income and HELP, Super history and defaults, and smaller
// slips on Graphs, Mortgage, Tax and Quick Start. Run: node --test "tests/**/*.test.js".
// Every figure is made up.
process.env.TZ = 'Australia/Sydney';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const plain = (x) => JSON.parse(JSON.stringify(x));
const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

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
    GOALS: [], LRULES: {}, ACCOUNTS: [{ id: 'home', name: 'Everyday' }],
  }, Object.fromEntries(Object.entries(state).filter(([k]) => k !== 'localStorage')))));
  files.forEach(run);
  ctx.activeTX = () => ctx.TX;
  ctx.run = (code) => vm.runInContext(code, ctx);
  ctx.set = (id, v) => { el(id).value = String(v); };
  return ctx;
}

// ── 16. Borrowing Power ─────────────────────────────────────────
test('Borrowing Power puts each income transaction in the field for its type and person', () => {
  const tx = (catId, amount, extra) => Object.assign({ date: '2026-06-10', type: 'income', catId, amount }, extra);
  const a = loadApp({ TX: [
    tx('salary', 90000, { subcategory: 'Regular Pay', person: 'brenton' }),
    tx('salary', 5000, { subcategory: 'Overtime', person: 'brenton' }),
    tx('bonus', 10000, { person: 'brenton' }),
    tx('salary', 60000, { subcategory: 'Regular Pay', person: 'shelley' }),
    tx('salary', 2000, { subcategory: 'Commission', person: 'shelley' }),
    tx('salary', 3000, { subcategory: 'Regular Pay', name: 'Centrelink family tax benefit', person: 'joint' }),
    tx('interest', 1200, { person: 'joint' }),
    tx('', 800, { name: 'VAS dividend' }),
    tx('investment_property', 24000),
    tx('capital_gains', 50000),
    tx('other', 400, { name: 'Marketplace sale' }),
    tx('salary', 7000, { subcategory: 'Regular Pay', name: 'Acme Distribution Pty Ltd payroll' }),
  ] }, ['js/pages/borrowing.js']);
  ['bcRestore', 'bcRenderReview', 'bcRenderBadges'].forEach((f) => { a[f] = () => {}; });
  a.bcSync();
  const st = plain(a.run('bcST'));
  assert.equal(st.bc_b1_salary, 97000);      // 90,000 + the payroll named "Distribution", not investment income
  assert.equal(st.bc_b1_overtime, 5000);
  assert.equal(st.bc_b1_bonus, 10000);
  assert.equal(st.bc_b2_salary, 60000);
  assert.equal(st.bc_b2_bonus, 2000);
  assert.equal(st.bc_gov_income, 3000);
  assert.equal(st.bc_invest_income, 2000);   // interest + dividend
  assert.equal(st.bc_rental_income, 24000);
  assert.equal(st.bc_other_income, 400);
  assert.ok(st.importLog.some((l) => /capital gains/.test(l.msg)), 'capital gains are named as left out');
});

test('Borrowing Power keeps an other-income figure you typed before it was synced', () => {
  const a = loadApp({ TX: [{ date: '2026-06-10', type: 'income', catId: 'interest', amount: 1200 }],
    localStorage: { kf_borrowing: JSON.stringify({ bc_invest_income: '5000', _synced: {} }) } }, ['js/pages/borrowing.js']);
  ['bcRestore', 'bcRenderReview', 'bcRenderBadges'].forEach((f) => { a[f] = () => {}; });
  a.bcLoad();
  a.bcSync();
  assert.equal(plain(a.run('bcST')).bc_invest_income, '5000');
});

test('HELP repayments use the ATO marginal bands for the income year', () => {
  assert.equal(loadApp({}, ['js/pages/borrowing.js']).bcHelpYear(), '2026-27'); // 15 Jan 2027
  const a = loadApp({}, ['js/pages/borrowing.js']);
  assert.equal(a.bcHelpYear(new Date(2026, 0, 15)), '2025-26');
  assert.equal(a.bcHelpYear(new Date(2025, 8, 1)), '2025-26');
  assert.equal(a.bcHelpYear(new Date(2031, 0, 1)), '2026-27');      // latest bands until a new row is added
  const r = (inc, bal) => Math.round(a.bcHelpRepayment(inc, bal === undefined ? 1e6 : bal, '2025-26') * 100) / 100;
  assert.equal(r(67000), 0);
  assert.equal(r(100000), 4950);          // 15c per $1 over $67,000
  assert.equal(r(150000), 12950);         // $8,700 + 17c per $1 over $125,000
  assert.equal(r(200000), 20000);         // 10% of all repayment income over $179,285
  assert.equal(r(150000, 3000), 3000);    // never more than is owed
  assert.equal(r(150000, 0), 0);
});

test('HELP is worked out per person on their own income, not on combined salary', () => {
  const a = loadApp({}, ['js/pages/borrowing.js']);
  a.set('bc_b1_salary', 60000); a.set('bc_hecs', 20000);   // under the threshold: nothing
  a.set('bc_b2_salary', 110000); a.set('bc_b2_bonus', 10000);
  let h = a.bcHelpMonthly();
  assert.equal(h.b1, 0);
  assert.equal(h.b2, 0);                                     // no balance for borrower 2
  a.set('bc_b2_hecs', 30000);
  h = a.bcHelpMonthly();
  // 2026-27: 15c per $1 over $69,528 on borrower 2's $120,000
  assert.equal(Math.round(h.b2 * 100) / 100, Math.round((120000 - 69528) * 0.15 / 12 * 100) / 100);
  assert.equal(Math.round(a.bcGetCapacity().hm), Math.round(h.total));
});

test('the Borrowing Power report no longer says every figure was reviewed', () => {
  const a = loadApp({}, ['js/pages/borrowing.js']);
  a.run("bcImportLog = [{ type: 'success', msg: 'x' }]");
  a.bcGenerateReport();
  const html = a.els['bc-report-content'].innerHTML;
  assert.ok(html.length > 0);
  assert.doesNotMatch(html, /reviewed and confirmed|reviewed by you/);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'js/pages/borrowing.js'), 'utf8'), /reviewed by you|All figures reviewed/);
});

// ── 17. Super ──────────────────────────────────────────────────
function loadSuper(state) {
  const a = loadApp(Object.assign({ CT: { home: { '2026-06': 0 } } }, state),
    ['js/networth.js', 'js/pages/cash.js', 'js/pages/super.js', 'js/pages/equities.js', 'js/pages/liabilities.js', 'js/pages/mortgage.js', 'js/pages/insurance.js']);
  ['showSuperResults', 'renderSuperChart', 'renderD293Section', 'liabRenderPage', 'renderLiabMonthlyGrid', '_superRefresh', 'renderSuperMonthlyGrid'].forEach((f) => { a[f] = () => {}; });
  return a;
}

test('typing a super balance writes one history point when editing finishes, not one per key', () => {
  const a = loadSuper({ SUPER: { b: { balance: 300000 } } });
  for (const typed of ['3', '31', '310000']) { a.set('sb-balance', typed); a.calcSuper(); }
  assert.deepEqual(plain(a.SUPER_MONTHLY), {});            // nothing yet: still typing
  a.superCommitSingle('brenton');                           // change / blur
  assert.deepEqual(plain(a.SUPER_MONTHLY.single_brenton), { '2026-12': 300000, '2027-01': 310000 });
  a.superCommitSingle('brenton');                           // a second blur adds nothing
  assert.equal(Object.keys(a.SUPER_MONTHLY.single_brenton).length, 2);
});

test('super projection defaults are one set, matching the page', () => {
  const a = loadSuper({ SUPER: { b: { balance: 1 }, s: { balance: 1 } } });
  ['renderSuperAcctList', 'superSyncBalance', 'renderSuperAggTable', 'renderSuperMonthlyGrid', 'showSuperResults', 'renderSuperChart', 'renderD293Section'].forEach((f) => { a[f] = () => {}; });
  a.renderSuperPage();
  const d = plain(a.SUPER_DEFAULTS);
  assert.deepEqual(d, { ret: 7.7, fees: 0.7, inflation: 2.5 });
  ['sb', 'ss'].forEach((p) => {
    assert.equal(a.els[p + '-return'].value, d.ret);
    assert.equal(a.els[p + '-fees'].value, d.fees);
    assert.equal(a.els[p + '-inflation'].value, d.inflation);
    const attr = (f) => Number(new RegExp('id="' + p + '-' + f + '" value="([0-9.]+)"').exec(INDEX)[1]);
    assert.equal(attr('return'), d.ret);
    assert.equal(attr('fees'), d.fees);
    assert.equal(attr('inflation'), d.inflation);
  });
});

// ── 18a/b. Graphs ──────────────────────────────────────────────
function loadInsights(state) {
  const a = loadApp(state, ['js/pages/insights.js']);
  a.charts = [];
  a.safeChart = (c, cfg) => { a.charts.push(cfg); return { destroy() {} }; };
  return a;
}

test('the Graphs cash-flow label matches the 6 months the chart holds', () => {
  assert.doesNotMatch(INDEX, /Cash Flow — Last 12 Months/);
  const a = loadInsights({});
  const lbl = { textContent: '' };
  a.els['ins-cashflow-chart'] = { closest: () => ({ querySelector: () => lbl }) };
  a.safeChart = () => { throw new Error('no Chart.js'); };  // the label is right even if drawing fails
  assert.throws(() => a.insRenderCashFlowChart());
  assert.match(lbl.textContent, /^Cash Flow — Last 6 months ending /);
  a.safeChart = (c, cfg) => { a.cfg = cfg; return { destroy() {} }; };
  a.insRenderCashFlowChart();
  assert.equal(a.cfg.data.labels.length, 6);
});

test('this year on Graphs is compared with the same part of last year', () => {
  const e = (date, amount) => ({ date, type: 'expense', amount });
  const a = loadInsights({ TX: [e('2027-01-10', 100), e('2026-01-10', 80), e('2026-01-20', 40), e('2026-06-01', 5000)] });
  const hdr = { textContent: '' };
  a.els['ins-compare-chart'] = { closest: () => ({ querySelector: () => hdr }) };
  a.run("insMode = 'year'; insYear = 2027");
  a.insRenderCompareChart();
  const [prev, cur] = a.charts[0].data.datasets;
  assert.equal(prev.data[1], 80);        // 1 Jan – 15 Jan 2026, not all of 2026
  assert.equal(cur.data[1], 100);
  assert.match(hdr.textContent, /2026 to 15 Jan .*vs.* 2027 to 15 Jan/);
  // A past year is still compared whole with the year before
  a.charts = [];
  a.run('insYear = 2026');
  a.insRenderCompareChart();
  assert.equal(a.charts[0].data.datasets[1].data[1], 5120);
});

// ── 18c. Mortgage ──────────────────────────────────────────────
test('a mortgage figure can go back to 0', () => {
  const a = loadApp({ MORTGAGE: { properties: [{ id: 1, name: 'House', balance: 400000, offset: 20000, homeValue: 900000, rate: 6, years: 25 }] } },
    ['js/networth.js', 'js/pages/mortgage.js']);
  a.set('m-balance', '0'); a.set('m-offset', '0'); a.set('m-homevalue', ''); a.set('m-rate', '6'); a.set('m-years', '25');
  a._mortgageSaveActive();
  const p = a.MORTGAGE.properties[0];
  assert.equal(p.balance, 0);
  assert.equal(p.offset, 0);
  assert.equal(p.homeValue, 900000);    // an empty box still keeps what's saved
});

// ── 18d. Tax ───────────────────────────────────────────────────
test('Tax shows only one person when the household has one', () => {
  const a = loadApp({}, ['js/tax/rules.js', 'js/tax/engine.js', 'js/pages/tax.js']);
  a.hasSecondUser = () => false;
  assert.deepEqual(plain(a.taxPeopleShown()), ['brenton']);
  a.run("taxUi.person = 'household'");
  a._taxInitUi();
  assert.equal(a.run('taxUi.person'), 'brenton');
  a.run("taxUi.person = 'shelley'");
  a._taxInitUi();
  assert.equal(a.run('taxUi.person'), 'brenton');
  a.hasSecondUser = () => true;
  assert.deepEqual(plain(a.taxPeopleShown()), ['brenton', 'shelley']);
  a.run("taxUi.person = 'household'");
  a._taxInitUi();
  assert.equal(a.run('taxUi.person'), 'household');
});

// ── 18e. Quick Start ───────────────────────────────────────────
test('Quick Start ticks a step only when you have done what it asks', () => {
  const LCATS = [{ id: 'salary' }, { id: 'food_eating_out' }, { id: 'other' }];
  const a = loadApp({
    LCATS,
    TX: [{ date: '2027-01-02', type: 'expense', amount: 5, catId: 'food_eating_out' }, { date: '2027-01-03', type: 'expense', amount: 9, catId: 'other' }],
    LRULES: { woolworths: { catId: 'food_eating_out', pattern: 'contains', userModified: false, source: 'seed' } },
    BILLS: [{ id: 'b1', status: 'confirmed', source: 'detected' }],
  }, ['js/core.js', 'js/pages/quickstart.js']);
  const tasks = () => plain(a.run('load(K.quickstart).tasks'));
  a.qsCheckAndAutoComplete();
  let t = tasks();
  assert.equal(t['step-1-add-tx'], true);
  assert.equal(t['step-2-categorise'], false);   // one still "Other"
  assert.equal(t['step-3-rules'], false);        // built-in rules only
  assert.equal(t['step-6-bills'], false);        // detected and confirmed automatically
  assert.equal(t['step-7-budget'], false);
  a.TX[1].catId = 'food_eating_out';
  a.LRULES.mycafe = { catId: 'food_eating_out', pattern: 'exact', userModified: true, source: 'manual' };
  a.BILLS[0]._userConfirmed = true;
  a.kcSetAnnualBudget('food_eating_out', 6000, '2027-02');   // starts next month
  a.qsCheckAndAutoComplete();
  t = tasks();
  assert.equal(t['step-2-categorise'], true);
  assert.equal(t['step-3-rules'], true);
  assert.equal(t['step-6-bills'], true);
  assert.equal(t['step-7-budget'], true);
});
