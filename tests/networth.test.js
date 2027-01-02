// Unit tests for the shared net worth calculation (js/networth.js) and the save paths that
// feed it. Run: node --test "tests/**/*.test.js". Every figure here is made up.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const plain = (x) => JSON.parse(JSON.stringify(x));

// Classic scripts sharing one global scope, as in the browser. Today is fixed at 15 Jan 2027.
function loadApp(state = {}, stored = {}) {
  const store = {}, fields = {};
  Object.keys(stored).forEach((k) => { store[k] = JSON.stringify(stored[k]); });
  class FixedDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(2027, 0, 15, 12); }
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
    document: {
      getElementById: (id) => (id in fields ? { value: fields[id], checked: false, style: {}, classList: { remove() {}, add() {} } } : null),
      querySelectorAll: () => [],
    },
    confirm: () => true, toast: (m) => { ctx.lastToast = m; }, today: () => '2027-01-15',
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  run('js/storage.js');
  Object.assign(ctx, plain(Object.assign({
    TX: [], TRANSFERS: [], MORTGAGE: {}, LIABILITIES: [], LIAB_MONTHLY: {}, SUPER: {}, SUPER_MONTHLY: {},
    EQ_MONTHLY: {}, EQUITIES: [], CT: {}, CT_DATES: {}, CTCFG: {}, BILLS: [],
    ACCOUNTS: [{ id: 'home', name: 'Everyday' }, { id: 'sav1', name: 'Savings' }],
  }, state)));
  ['js/networth.js', 'js/pages/cash.js', 'js/pages/super.js', 'js/pages/equities.js', 'js/pages/liabilities.js', 'js/pages/mortgage.js', 'js/pages/insurance.js'].forEach(run);
  ctx.EQUITIES = plain(state.EQUITIES || []);
  ['liabRenderPage', 'renderLiabMonthlyGrid', '_superRefresh', 'renderSuperMonthlyGrid'].forEach((f) => { ctx[f] = () => {}; });
  return { ctx, store, fields, month: (mo) => ctx.nwMonthly().find((e) => e.month === mo), now: () => ctx.computeCurrentNetWorth() };
}
const house = (extra) => Object.assign({ id: 1, name: 'House', homeValue: 900000, balance: 600000, acquiredDate: '2026-06-10', linkedLiabilityId: null }, extra);
const cash = (o) => ({ home: o });

test('a mortgage starts with its property, not with the oldest debt', () => {
  const a = loadApp({
    CT: cash({ '2024-12': 50000, '2026-12': 50000 }), SUPER: { b: { balance: 300000 } }, MORTGAGE: { properties: [house()] },
    LIABILITIES: [{ id: 'cc', type: 'credit_card', lender: 'Card', balance: 2000, openedDate: '2025-01-05' }],
  });
  assert.equal(a.month('2024-12').netWorth, 350000);
  assert.equal(a.month('2025-01').netWorth, 348000);
  assert.equal(a.month('2026-05').liabilities, 2000);
  assert.equal(a.month('2026-06').netWorth, 648000);
  assert.equal(a.month('2027-01').netWorth, 648000);
});

test('a linked mortgage also waits for the property, whatever its own dates say', () => {
  const a = loadApp({
    CT: cash({ '2026-04': 10000 }), MORTGAGE: { properties: [house({ linkedLiabilityId: 'l1' })] },
    LIABILITIES: [{ id: 'l1', type: 'mortgage', balance: 600000, createdAt: '2026-04-01' }],
  });
  assert.equal(a.month('2026-05').netWorth, 10000);
  assert.equal(a.month('2026-06').netWorth, 310000);
});

test('two properties each start in their own month', () => {
  const a = loadApp({ CT: cash({ '2025-01': 0 }), MORTGAGE: { properties: [
    house({ acquiredDate: '2025-03-01' }), house({ id: 2, homeValue: 500000, balance: 400000, acquiredDate: '2026-09-01' })] } });
  assert.deepEqual(['2025-02', '2025-03', '2026-08', '2026-09'].map((m) => a.month(m).netWorth), [0, 300000, 300000, 400000]);
});

test('a property with no dates is filled in with its loan, and marked estimated', () => {
  const a = loadApp({ CT: cash({ '2026-10': 1000 }), MORTGAGE: { properties: [house({ acquiredDate: '' })] } });
  const m = a.month('2026-10');
  assert.equal(m.netWorth, 301000);
  assert.deepEqual(plain(m.estParts).sort(), ['liabilities', 'property']);
});

test('history follows a correction instead of keeping the old total', () => {
  const a = loadApp({ CT: cash({ '2026-10': 1000 }) });
  assert.equal(a.month('2026-10').netWorth, 1000);
  a.ctx.MORTGAGE = { properties: [house()] };
  assert.equal(a.month('2026-10').netWorth, 301000);
});

test('months are continuous, carry balances forward and say when they are stale', () => {
  const a = loadApp({ CT: cash({ '2026-01': 5000, '2026-12': 6000 }) });
  const all = a.ctx.nwMonthly();
  assert.equal(all.length, 13);
  assert.equal(a.month('2026-04').bank, 5000);
  assert.equal(a.month('2026-04').estimated, false);
  assert.equal(a.month('2026-05').estimated, true);
});

test('no total before the first cash balance', () => {
  const a = loadApp({ CT: cash({ '2026-11': 5000 }), SUPER_MONTHLY: { s: { '2026-09': 100 } } },
    { cff_super_accts: { brenton: [{ id: 's', balance: 100 }], shelley: [] } });
  assert.equal(a.month('2026-09').netWorth, null);
  assert.equal(a.month('2026-11').netWorth, 5100);
});

test('super uses recorded months, old household totals and each person\'s own source', () => {
  const a = loadApp({ CT: cash({ '2026-08': 0 }), SUPER: { b: { balance: 999 }, s: { balance: 70 } }, SUPER_MONTHLY: { s: { '2026-11': 150 } } },
    { cff_super_accts: { brenton: [{ id: 's', balance: 200 }], shelley: [] }, cff_super_history: { '2026-09': { brenton: 100, shelley: 60 } } });
  assert.deepEqual(['2026-08', '2026-09', '2026-10', '2026-11', '2027-01'].map((m) => a.month(m).super_), [160, 160, 160, 210, 270]);
  assert.equal(a.month('2026-08').estimated, true);
});

test('equities: nothing before the first purchase, then cost, then recorded values', () => {
  const a = loadApp({ CT: cash({ '2026-07': 0 }), EQ_MONTHLY: { '2026-10': { closing: 1500 } },
    EQUITIES: [{ id: 1, type: 'stock', qty: 10, cost: 100, currentPrice: 200, purchaseDate: '2026-08-05', sales: [] }] });
  assert.deepEqual(['2026-07', '2026-08', '2026-10', '2026-11', '2027-01'].map((m) => a.month(m).equities), [0, 1000, 1500, 1500, 2000]);
});

test('older single-property totals are used, but a 0 value means not entered', () => {
  const a = loadApp({ CT: cash({ '2026-06': 0 }), MORTGAGE: { properties: [house()] } },
    { cff_mortgage_history: { '2026-07': { homeValue: 0, balance: 610000 }, '2026-08': { homeValue: 850000, balance: 605000 } } });
  a.ctx.nwAdoptOldPropertyTotals();
  assert.equal(a.store.cff_mortgage_history, undefined);
  a.ctx.MORTGAGE.properties.push(house({ id: 2, homeValue: 0, balance: 0 })); // adding another keeps them
  assert.equal(a.month('2026-07').property, 850000);
  assert.equal(a.month('2026-07').liabilities, 610000);
  assert.equal(a.month('2026-08').netWorth, 245000);
});

test('deleting a linked liability keeps the loan and its recorded balances', () => {
  const a = loadApp({ CT: cash({ '2026-06': 0 }), MORTGAGE: { properties: [house({ linkedLiabilityId: 'l1' })] },
    LIABILITIES: [{ id: 'l1', type: 'mortgage', balance: 600000 }], LIAB_MONTHLY: { l1: { '2026-07': 620000 } } });
  a.ctx.liabConfirmDelete('l1');
  assert.equal(a.now().liabilities, 600000);
  assert.equal(a.month('2026-07').liabilities, 620000);
  assert.equal(a.ctx.MORTGAGE.properties[0].linkedLiabilityId, null);
});

test('a link to a liability that is already gone still counts the loan', () => {
  const a = loadApp({ MORTGAGE: { properties: [house({ linkedLiabilityId: 'gone' })] } });
  assert.equal(a.now().netWorth, 300000);
});

test('a debt can be paid off to $0 and stays in history', () => {
  const a = loadApp({ CT: cash({ '2026-06': 0 }), LIABILITIES: [{ id: 'car', type: 'car_loan', lender: 'Bank', balance: 8000, openedDate: '2026-06-01' }] });
  a.ctx.liabEditIdx = 0;
  Object.assign(a.fields, { 'liab-m-type': 'car_loan', 'liab-m-lender': 'Bank', 'liab-m-balance': '0', 'liab-m-opened': '2026-06-01' });
  a.ctx.liabSave();
  assert.equal(a.ctx.LIABILITIES[0].balance, 0);
  assert.equal(a.month('2026-10').liabilities, 8000);
  assert.equal(a.now().liabilities, 0);
});

test('a blank balance is still refused', () => {
  const a = loadApp({ LIABILITIES: [{ id: 'car', type: 'car_loan', lender: 'Bank', balance: 8000 }] });
  a.ctx.liabEditIdx = 0;
  Object.assign(a.fields, { 'liab-m-type': 'car_loan', 'liab-m-lender': 'Bank', 'liab-m-balance': '' });
  a.ctx.liabSave();
  assert.equal(a.ctx.LIABILITIES[0].balance, 8000);
});

test('editing a linked home loan keeps its type and updates the property', () => {
  const a = loadApp({ MORTGAGE: { balance: 600000, properties: [house({ linkedLiabilityId: 'l1' })] },
    LIABILITIES: [{ id: 'l1', type: 'mortgage', lender: 'Bank', balance: 600000 }] });
  a.ctx.liabEditIdx = 0;
  Object.assign(a.fields, { 'liab-m-type': '', 'liab-m-lender': 'Bank', 'liab-m-balance': '590000' });
  a.ctx.liabSave();
  assert.equal(a.ctx.LIABILITIES[0].type, 'mortgage');
  assert.equal(a.ctx.MORTGAGE.properties[0].balance, 590000);
  assert.equal(a.ctx.MORTGAGE.balance, 590000);
});

test('recording this month\'s balance updates the current one; an older month doesn\'t', () => {
  const a = loadApp({ LIABILITIES: [{ id: 'x', type: 'other', lender: 'L', balance: 500 }] });
  a.ctx.liabMonthUpdate('x', '2026-10', '700');
  assert.equal(a.ctx.LIABILITIES[0].balance, 500);
  a.ctx.liabMonthUpdate('x', '2027-01', '400');
  assert.equal(a.ctx.LIABILITIES[0].balance, 400);
});

test('a credit card kept as a cash account is money owed, either sign', () => {
  for (const typed of [2000, -2000]) {
    const a = loadApp({ ACCOUNTS: [{ id: 'home' }, { id: 'cc', acctType: 'Credit Card' }], CT: { home: { '2027-01': 10000 }, cc: { '2027-01': typed } } });
    assert.equal(a.now().netWorth, 8000);
  }
});

test('foreign currency converts at the entered rate, and is left out without one', () => {
  const state = (acct) => ({ ACCOUNTS: [{ id: 'home' }, acct], CT: { home: { '2027-01': 100 }, us: { '2027-01': 1000 } } });
  assert.equal(loadApp(state({ id: 'us', currency: 'USD', fxRate: 1.5 })).now().netWorth, 1600);
  assert.equal(loadApp(state({ id: 'us', currency: 'USD' }), { cff_eq_fx: { usdAud: 1.4 } }).now().netWorth, 1500);
  const none = loadApp(state({ id: 'us', currency: 'GBP' }), { cff_eq_fx: { usdAud: 1.4 } }).now();
  assert.equal(none.netWorth, 100);
  assert.deepEqual(plain(none.cash.noRate), ['us']);
});

test('transactions since the last balance count, but not future ones', () => {
  const a = loadApp({ CT: cash({ '2026-11': 50000 }), TX: [
    { id: 1, date: '2026-11-20', type: 'expense', amount: 100 }, { id: 2, date: '2026-12-20', type: 'expense', amount: 3000 },
    { id: 3, date: '2027-01-16', type: 'expense', amount: 9000 }] });
  assert.equal(a.now().netWorth, 47000);
  assert.equal(a.month('2026-12').netWorth, 47000);
});

test('a balance taken part-way through a month counts what came after it', () => {
  const a = loadApp({ CT: cash({ '2026-12': 1000 }), CT_DATES: { home: { '2026-12': '2026-12-05' } }, TX: [
    { id: 1, date: '2026-12-04', type: 'expense', amount: 10 }, { id: 2, date: '2026-12-06', type: 'expense', amount: 200 }] });
  assert.equal(a.now().netWorth, 800);
});

test('updating savings doesn\'t stop spending on the everyday account being counted', () => {
  const a = loadApp({ CT: { home: { '2026-11': 50000 }, sav1: { '2027-01': 1 } }, TX: [
    { id: 1, date: '2026-12-20', type: 'expense', amount: 3000 },
    { id: 2, date: '2026-12-21', type: 'expense', amount: 500, account: 'home' },
    { id: 3, date: '2026-12-22', type: 'income', amount: 700, account: 'brenton' }] });
  assert.equal(a.now().netWorth, 46501); // the last is already in the newer savings balance
});

test('a transfer only moves the side whose balance is older', () => {
  const a = loadApp({ CT: { home: { '2026-11': 1000 }, sav1: { '2027-01': 400 } }, TRANSFERS: [{ debitTxId: 1, creditTxId: 2 }], TX: [
    { id: 1, date: '2026-12-20', type: 'expense', amount: 400, account: 'home' }, { id: 2, date: '2026-12-20', type: 'income', amount: 400, account: 'sav1' }] });
  assert.equal(a.now().netWorth, 1000);
});

test('purchases on a card or loan don\'t come out of cash', () => {
  const a = loadApp({ CT: cash({ '2026-12': 1000 }), TX: [{ id: 1, date: '2027-01-02', type: 'expense', amount: 50, account: 'liab:cc' }] });
  assert.equal(a.now().netWorth, 1000);
});

test('estimated tax is taken off each month as it stood then', () => {
  const a = loadApp({ CT: cash({ '2026-11': 1000 }) });
  a.ctx.taxNetWorthDeduction = (d) => (d >= '2026-12-31' ? 300 : 0);
  assert.deepEqual(['2026-11', '2026-12', '2027-01'].map((m) => a.month(m).netWorth), [1000, 700, 700]);
});

test('Today and the last month of history are the same figure', () => {
  const a = loadApp({ CT: cash({ '2026-11': 1234.56 }), MORTGAGE: { properties: [house()] }, SUPER: { b: { balance: 10.1 } } });
  const all = a.ctx.nwMonthly();
  assert.equal(all[all.length - 1].netWorth, a.now().netWorth);
});

test('old saved totals are backed up once, then dropped', () => {
  const entries = [{ date: '2026-01-31', netWorth: -5 }];
  const a = loadApp({}, { cff_networth_history: entries });
  a.ctx.nwRetireSavedHistory();
  assert.equal(a.store.cff_networth_history, undefined);
  assert.deepEqual(JSON.parse(a.store.cff_networth_history_backup).entries, entries);
  a.store.cff_networth_history = '[]';
  a.ctx.nwRetireSavedHistory();
  assert.deepEqual(JSON.parse(a.store.cff_networth_history_backup).entries, entries);
});

test('old totals stay put if the backup can\'t be written', () => {
  const a = loadApp({}, { cff_networth_history: [{ date: '2026-01-31', netWorth: 1 }] });
  a.ctx.localStorage.setItem = () => { throw new Error('full'); };
  a.ctx.nwRetireSavedHistory();
  assert.ok(a.store.cff_networth_history);
});

test('recording this month in a grid keeps the old balance for earlier months', () => {
  const a = loadApp({ CT: cash({ '2026-06': 0 }), LIABILITIES: [{ id: 'x', type: 'other', lender: 'L', balance: 8000, openedDate: '2026-01-01' }] },
    { cff_super_accts: { brenton: [{ id: 's', balance: 300 }], shelley: [] } });
  a.ctx.liabMonthUpdate('x', '2027-01', '0');
  a.ctx.superMonthUpdate('s', '2027-01', '400');
  assert.equal(a.month('2026-10').liabilities, 8000);
  assert.equal(a.month('2026-10').super_, 300);
  assert.equal(a.now().liabilities, 0);
  assert.equal(a.now().super_, 400);
});

test('a paid-off debt has no monthly repayment', () => {
  const a = loadApp({ LIABILITIES: [{ id: 'x', type: 'car_loan', balance: 0, payment: 450 }, { id: 'y', type: 'other', balance: 10, payment: 5 }] });
  assert.equal(a.ctx.liabMonthlyTotal(), 5);
});

test('deleting the first property leaves the other with its own loan history', () => {
  const a = loadApp({ CT: cash({ '2026-06': 0 }), MORTGAGE: { properties: [house({ acquiredDate: '' }), house({ id: 2, balance: 200000, acquiredDate: '' })] },
    LIAB_MONTHLY: { mortgage_primary: { '2026-07': 610000 }, mortgage_prop_2: { '2026-07': 210000 } } });
  ['renderMortgage', 'mortgageRenderTabs'].forEach((f) => { a.ctx[f] = () => {}; });
  a.ctx.mortgageDeleteProp(0);
  assert.equal(a.month('2026-07').liabilities, 210000);
  a.ctx.nwForgetProperties();
  assert.deepEqual(plain(a.ctx.LIAB_MONTHLY), {});
});

test('recorded equities before the first purchase are ignored, and not carried past it', () => {
  const shares = [{ id: 1, type: 'stock', qty: 10, cost: 100, currentPrice: 200, purchaseDate: '2026-08-05', sales: [] }];
  const at = (a) => ['2026-05', '2026-06', '2026-07', '2026-08', '2027-01'].map((m) => a.month(m).equities);
  const typed = loadApp({ CT: cash({ '2026-05': 0 }), EQ_MONTHLY: { '2026-06': { closing: 700 } }, EQUITIES: shares });
  assert.deepEqual(at(typed), [0, 0, 0, 1000, 2000]);
  const saved = loadApp({ CT: cash({ '2026-05': 0 }), EQUITIES: shares }, { cff_eq_history: { '2026-06': 700 } });
  assert.deepEqual(at(saved), [0, 0, 0, 1000, 2000]);
});

test('a property with no date waits for the earliest dated one, with its loan', () => {
  const a = loadApp({ CT: cash({ '2026-05': 0 }), MORTGAGE: { properties: [
    house({ acquiredDate: '' }), house({ id: 2, homeValue: 500000, balance: 400000, acquiredDate: '2026-08-10' })] } });
  assert.deepEqual(['2026-05', '2026-07'].map((m) => [a.month(m).property, a.month(m).liabilities]), [[0, 0], [0, 0]]);
  assert.deepEqual([a.month('2026-08').property, a.month('2026-08').liabilities], [1400000, 1000000]);
});

test('a property with no date counts from its first recorded value or loan, if sooner', () => {
  const props = { properties: [house({ acquiredDate: '' }), house({ id: 2, homeValue: 500000, balance: 0, acquiredDate: '2026-08-10' })] };
  const at = (a) => ['2026-05', '2026-06', '2026-08'].map((m) => [a.month(m).property, a.month(m).liabilities]);
  const value = loadApp({ CT: cash({ '2026-05': 0 }), MORTGAGE: props }, { cff_prop_monthly: { 1: { '2026-06': 850000 } } });
  assert.deepEqual(at(value), [[0, 0], [850000, 600000], [1350000, 600000]]);
  const loan = loadApp({ CT: cash({ '2026-05': 0 }), MORTGAGE: props, LIAB_MONTHLY: { mortgage_primary: { '2026-05': 0, '2026-06': 610000 } } });
  assert.deepEqual(at(loan), [[0, 0], [900000, 610000], [1400000, 610000]]);
  // Its own date still wins over an earlier record
  const dated = loadApp({ CT: cash({ '2026-05': 0 }), MORTGAGE: { properties: [house({ acquiredDate: '2026-08-01' })] } }, { cff_prop_monthly: { 1: { '2026-06': 850000 } } });
  assert.deepEqual(at(dated), [[0, 0], [0, 0], [900000, 600000]]);
});

test('recorded equities are kept while any holding has no purchase date', () => {
  const share = (id, purchaseDate) => ({ id, type: 'stock', qty: 10, cost: 100, currentPrice: 200, purchaseDate, sales: [] });
  const a = loadApp({ CT: cash({ '2026-05': 0 }), EQ_MONTHLY: { '2026-06': { closing: 700 } }, EQUITIES: [share(1, ''), share(2, '2026-08-05')] });
  assert.deepEqual(['2026-05', '2026-06', '2026-07', '2026-08'].map((m) => a.month(m).equities), [0, 700, 700, 700]);
});

test('a purchase date saved only in the older format still counts', () => {
  const a = loadApp({ CT: cash({ '2026-05': 0 }), MORTGAGE: { acquiredDate: '2026-08-10', properties: [house({ acquiredDate: '' })] } });
  assert.deepEqual(['2026-07', '2026-08'].map((m) => a.month(m).property), [0, 900000]);
});

test('adding a property starts with an empty form and keeps unsaved edits to the first', () => {
  const a = loadApp({ CT: cash({ '2026-05': 0 }), MORTGAGE: { properties: [house({ rate: 6, years: 30, original: 650000, offset: 1000 })] } });
  const els = {}, el = (id) => els[id] || (els[id] = { value: '', style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {} });
  a.ctx.document.getElementById = el;
  a.ctx.prompt = () => 'Second';
  // Only the form fields matter here: stop where the results panel starts
  const render = a.ctx.renderMortgage, stop = new Error('results panel');
  a.ctx.mortgageRenderTabs = () => {};
  a.ctx.mortgagePopulateLiabilitySelect = () => { throw stop; };
  a.ctx.renderMortgage = () => { try { render(); } catch (e) { if (e !== stop) throw e; } };
  el('m-linked-liability').value = '__none__';
  a.ctx.renderMortgage();
  el('m-homevalue').value = '950000';
  a.ctx.mortgageAddProperty();
  assert.equal(JSON.parse(a.store.cff_mortgage).properties[0].homeValue, 900000); // not stored until saved
  ['m-balance', 'm-original', 'm-rate', 'm-years', 'm-homevalue', 'm-offset', 'm-acquired', 'm-purchase-price'].forEach((id) => assert.equal(el(id).value, '', id));
  a.ctx.mortgageSwitchProp(0);
  const [first, second] = a.ctx.MORTGAGE.properties;
  assert.deepEqual([first.homeValue, first.balance, second.homeValue, second.balance], [950000, 600000, 0, 0]);
  assert.equal(el('m-homevalue').value, 950000);
  first.years = 0;
  el('m-years').value = '25'; // still being typed when the page is opened again
  a.ctx.renderMortgage();
  assert.equal(el('m-years').value, '25');
});

test('deleting the first property also drops its purchase date', () => {
  const a = loadApp({ CT: cash({ '2026-05': 0 }), MORTGAGE: { acquiredDate: '2026-08-10', properties: [house({ acquiredDate: '2026-08-10' }), house({ id: 2, acquiredDate: '' })] } });
  ['renderMortgage', 'mortgageRenderTabs'].forEach((f) => { a.ctx[f] = () => {}; });
  a.ctx.mortgageDeleteProp(0);
  assert.equal(a.month('2026-06').property, 900000);
});

test('typing a new single super balance keeps the old one for earlier months', () => {
  const a = loadApp({ CT: cash({ '2026-06': 0 }), SUPER: { b: { balance: 300000 } } });
  ['showSuperResults', 'renderSuperChart', 'renderD293Section'].forEach((f) => { a.ctx[f] = () => {}; });
  for (const typed of ['3', '31', '310000']) { a.fields['sb-balance'] = typed; a.ctx.calcSuper(); }
  a.ctx.superCommitSingle('brenton'); // editing finished (change/blur)
  assert.equal(a.month('2026-12').super_, 300000);
  assert.equal(a.now().super_, 310000);
  const b = loadApp({ CT: cash({ '2026-06': 0 }) }); // first entry: nothing older to keep
  ['showSuperResults', 'renderSuperChart', 'renderD293Section'].forEach((f) => { b.ctx[f] = () => {}; });
  for (const typed of ['1', '18', '185000']) { b.fields['sb-balance'] = typed; b.ctx.calcSuper(); }
  b.ctx.superCommitSingle('brenton');
  assert.equal(b.month('2026-12').super_, 185000);
});

test('switching property tabs before saving remembers the old value', () => {
  const a = loadApp({ MORTGAGE: { properties: [house({ acquiredDate: '' })] } });
  a.fields['m-homevalue'] = '950000';
  a.ctx._mortgageSaveActive();
  assert.equal(a.ctx._mortgageUnsaved['1'].homeValue, 900000);
});
