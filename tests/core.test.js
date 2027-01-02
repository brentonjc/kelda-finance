// Shared foundations in core.js: periods, what counts as spending, annual budgets with
// history, how fresh each account is, and bill paid or ended states.
// Run: node --test "tests/**/*.test.js". Every figure is made up.
process.env.TZ = 'Australia/Sydney';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const plain = (x) => JSON.parse(JSON.stringify(x));

function loadCore(state = {}, init = {}) {
  const store = Object.assign({}, init);
  const ctx = {
    console,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
      key: (i) => Object.keys(store)[i] ?? null,
      get length() { return Object.keys(store).length; },
    },
    document: { body: null },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  run('js/storage.js');
  Object.assign(ctx, plain(Object.assign({ TX: [], TRANSFERS: [], LCATS: [], LBUDGETS: {}, CT: {}, CT_DATES: {}, BILLS: [], activeProfile: 'joint' }, state)));
  ctx.today = () => '2027-01-02';
  ctx.thisMonth = () => '2027-01';
  run('js/core.js');
  ctx.run = (code) => vm.runInContext(code, ctx);
  ctx.store = store;
  return ctx;
}
const NOW = new Date(2027, 0, 2, 12); // 2 Jan 2027, midday in Sydney

test('a calendar year and a financial year have the right months and labels', () => {
  const a = loadCore();
  const cal = a.kcPeriod('calendar', 2026, NOW);
  assert.equal(cal.label, '2026');
  assert.equal(cal.start, '2026-01-01');
  assert.equal(cal.end, '2026-12-31');
  assert.equal(cal.complete, true);
  const fy = a.kcPeriod('fy', 2026, NOW);
  assert.equal(fy.label, 'FY 2025–26');
  assert.equal(fy.start, '2025-07-01');
  assert.equal(fy.end, '2026-06-30');
  assert.equal(fy.months.length, 12);
});

test('the default is the last full year, and the current one knows how far through it is', () => {
  const a = loadCore();
  assert.equal(a.kcLastFullPeriod('calendar', NOW).label, '2026');
  assert.equal(a.kcLastFullPeriod('fy', NOW).label, 'FY 2025–26');
  const cur = a.kcCurrentPeriod('fy', NOW);
  assert.equal(cur.label, 'FY 2026–27');
  assert.equal(cur.current, true);
  assert.ok(Math.abs(cur.monthsElapsed - (6 + 2 / 31)) < 1e-9);
});

test('periods with data are listed newest first, with the current one', () => {
  const a = loadCore();
  const list = a.kcPeriodsWithData('calendar', [{ date: '2025-03-10' }, { date: '2026-11-01' }], NOW);
  assert.deepEqual(plain(list.map((p) => p.label)), ['2027', '2026', '2025']);
});

test('transfers are left out whether paired or only categorised, and the profile is respected', () => {
  const a = loadCore({
    activeProfile: 'brenton',
    LCATS: [{ id: 'groceries' }, { id: 'salary' }],
    TRANSFERS: [{ txIdA: 3, txIdB: 4 }],
    TX: [
      { id: 1, date: '2026-05-01', type: 'expense', amount: 100, catId: 'groceries', person: 'brenton' },
      { id: 2, date: '2026-05-02', type: 'expense', amount: 50, catId: 'transfers', person: 'brenton' },
      { id: 3, date: '2026-05-03', type: 'expense', amount: 500, catId: 'groceries', person: 'brenton' },
      { id: 5, date: '2026-05-04', type: 'expense', amount: 70, catId: 'groceries', person: 'shelley' },
      { id: 6, date: '2026-05-05', type: 'expense', amount: 30, catId: 'gone_cat', person: 'joint' },
      { id: 7, date: '2026-05-06', type: 'income', amount: 4000, catId: 'salary', person: 'brenton' },
    ],
  });
  const t = a.kcTotals(a.kcPeriod('calendar', 2026, NOW));
  assert.equal(t.spent, 130);
  assert.equal(t.byCat.groceries, 100);
  assert.equal(t.uncategorised, 30); // a deleted category stays in the total
  assert.equal(t.income, 4000);
  assert.equal(t.byMonth['2026-05'].spent, 130);
});

test('monthly limits become yearly budgets once, and a change keeps the earlier year', () => {
  const a = loadCore({}, { ledger_budgets: JSON.stringify({ groceries: 1000, travel: 500 }) });
  assert.deepEqual(plain(a.kcBudgets().groceries), [{ from: '0000-01', annual: 12000, lumpy: false }]);
  a.kcSetAnnualBudget('groceries', 18000, '2027-01');
  const y2026 = a.kcPeriodBudget('groceries', a.kcPeriod('calendar', 2026, NOW));
  const y2027 = a.kcPeriodBudget('groceries', a.kcPeriod('calendar', 2027, NOW));
  assert.equal(y2026.full, 12000);
  assert.equal(y2027.full, 18000);
  assert.ok(Math.abs(y2027.toDate - 1500 * 2 / 31) < 1e-6); // 2 days into January
  assert.equal(JSON.parse(a.store.ledger_budgets).groceries, 1500); // the old monthly limits follow
});

test('a lumpy category is flagged, and a budget can end from a month', () => {
  const a = loadCore();
  a.kcSetAnnualBudget('travel', 10000, '2026-01', true);
  const fy = a.kcPeriod('fy', 2026, NOW); // Jul 2025 to Jun 2026: budget only from Jan 2026
  const b = a.kcPeriodBudget('travel', fy);
  assert.equal(b.lumpy, true);
  assert.ok(Math.abs(b.full - 5000) < 1e-9);
  a.kcSetAnnualBudget('travel', 0, '2026-07');
  assert.equal(a.kcPeriodBudget('travel', a.kcPeriod('fy', 2027, NOW)).full, 0);
  assert.deepEqual(plain(a.kcBudgetedCats(fy)), ['travel']);
});

test('an account is as fresh as its newest balance, bank file or transaction', () => {
  const a = loadCore({
    CT: { home: { '2026-11': 5000, '2026-12': 4210 } },
    CT_DATES: { home: { '2026-12': '2026-12-24' } },
    TX: [{ id: 1, account: 'home', date: '2026-12-20' }],
  }, { cff_balance_sync: JSON.stringify({ anchors: { offset: [{ date: '2026-12-31' }] } }) });
  const home = a.kcAccountAsOf('home', NOW);
  assert.equal(home.date, '2026-12-24');
  assert.equal(home.daysOld, 9);
  assert.equal(home.stale, true);
  const off = a.kcAccountAsOf('offset', NOW);
  assert.equal(off.date, '2026-12-31');
  assert.equal(off.stale, false);
  assert.equal(a.kcAccountAsOf('nothing', NOW), null);
});

test('imports are logged per account, newest first', () => {
  const a = loadCore();
  a.kcRecordImport({ account: 'home', from: '2026-12-01', to: '2026-12-24', count: 40 });
  a.kcRecordImport({ account: 'offset', from: '2026-12-01', to: '2026-12-31', count: 12 });
  assert.deepEqual(plain(a.kcImportLog().map((l) => l.account)), ['offset', 'home']);
  assert.equal(a.kcAccountAsOf('home', NOW).date, '2026-12-24');
});

test('a bill due date is paid when a charge lands within a week, missed when none does', () => {
  const a = loadCore();
  const charges = [{ date: '2026-12-10' }];
  assert.equal(a.kcOccurrenceStatus({}, '2026-12-08', charges, '2027-01-02'), 'paid');
  assert.equal(a.kcOccurrenceStatus({}, '2026-11-08', charges, '2027-01-02'), 'missed');
  assert.equal(a.kcOccurrenceStatus({}, '2027-01-05', charges, '2027-01-02'), 'upcoming');
});

test('you can mark a bill as ended, or as still going', () => {
  const a = loadCore({ BILLS: [{ id: 'b1', source: 'detected', frequency: 'monthly', lastSeenDate: '2026-12-01' }] });
  assert.equal(a.kcMarkBillEnded('b1', true), true);
  assert.equal(a.run('BILLS[0].endedAt'), '2027-01-02');
  a.kcMarkBillEnded('b1', false);
  assert.equal(a.run('BILLS[0].keepActive'), true);
  assert.equal(a.run('BILLS[0].endedAt'), undefined);
});

test('paired transfer ids are looked up from a set that follows the pair list', () => {
  const a = loadCore({ TRANSFERS: [{ debitTxId: 'x1', creditTxId: 'x2' }] });
  assert.equal(a.kcIsTransferTx({ id: 'x1' }), true);
  a.run("TRANSFERS.push({ txIdA: 'y1', txIdB: 'y2' })");
  assert.equal(a.kcIsTransferTx({ id: 'y2' }), true);
  assert.equal(a.kcIsTransferTx({ id: 'z' }), false);
});

test('a balance for this month counts from today, not from the month’s end', () => {
  const a = loadCore({ CT: { home: { '2027-01': 100 } } });
  assert.equal(a.kcAccountAsOf('home', NOW).date, '2027-01-02');
});

test('saving the pair list refreshes the paired ids', () => {
  const a = loadCore({ TRANSFERS: [{ txIdA: 'a', txIdB: 'b' }] });
  assert.equal(a.kcIsTransferTx({ id: 'a' }), true);
  a.run("TRANSFERS[0] = { txIdA: 'c', txIdB: 'd' }; save(K.transfers, TRANSFERS)");
  assert.equal(a.kcIsTransferTx({ id: 'a' }), false);
  assert.equal(a.kcIsTransferTx({ id: 'c' }), true);
});
