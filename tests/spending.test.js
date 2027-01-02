// The calm Spending page: the year's spending against budget, a to-sort prompt,
// a month chart that filters the list, search, transfers listed but not counted,
// Year in review, and the classic list one tap away. Every figure is made up.
process.env.TZ = 'Australia/Sydney';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const plain = (x) => JSON.parse(JSON.stringify(x));

function loadSpend(state = {}, init = {}, at = [2027, 0, 2, 12]) {
  const store = Object.assign({}, init);
  class FixedDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(...at); }
    static now() { return new Date(...at).getTime(); }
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
    document: { body: { appendChild() {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
      getElementById: (id) => (els[id] = els[id] || { id, innerHTML: '', hidden: false, className: '' }) },
    toast: () => {}, go: () => {},
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  run('js/storage.js');
  run('js/app.js');
  Object.assign(ctx, plain(Object.assign({
    TX: [], TRANSFERS: [], LBUDGETS: {}, CT: {}, CT_DATES: {}, BILLS: [], GOALS: [], activeProfile: 'joint',
    LCATS: [{ id: 'groc', name: 'Groceries', type: 'expense' }, { id: 'dine', name: 'Dining out', type: 'expense' },
            { id: 'transfers', name: 'Transfers', type: 'expense' }, { id: 'other', name: 'Other', type: 'expense' }],
  }, state)));
  run('js/core.js');
  run('js/pages/spending.js');
  ctx.txAcctKey = (t) => t.account || '';
  ctx.renderTx = () => ctx.spRender();
  ctx.els = els;
  ctx.store = store;
  ctx.html = () => els['spend-calm'].innerHTML;
  return ctx;
}

const TX = [
  { id: 1, date: '2025-03-10', type: 'expense', amount: 1000, catId: 'groc', name: 'Supermarket' },
  { id: 2, date: '2026-03-10', type: 'expense', amount: 1200, catId: 'groc', name: 'Supermarket' },
  { id: 3, date: '2026-12-20', type: 'expense', amount: 400, catId: 'dine', name: 'Cafe <b>Rio</b>' },
  { id: 4, date: '2026-12-28', type: 'expense', amount: 60, name: 'Mystery shop' },
  { id: 5, date: '2026-12-29', type: 'expense', amount: 5000, catId: 'transfers', name: 'To savings' },
  { id: 6, date: '2026-12-30', type: 'income', amount: 3000, catId: 'other', name: 'Salary' },
];

test('Spending opens on last year with spending against the budget', () => {
  const a = loadSpend({ TX }, { ledger_budgets: JSON.stringify({ groc: 100 }) });
  a.spRender();
  const h = a.html();
  assert.match(h, /aria-pressed="true"[^>]*>2026</);
  assert.match(h, /Everyday spending in 2026/);
  assert.match(h, /\$1,660/);                       // 1,200 + 400 + 60; the transfer isn't spending
  assert.match(h, /\$0<\/span> under<\/span> your 2026 budget/);
  assert.equal(a.els['tx-classic'].hidden, true);
});

test('unsorted spending is counted and the prompt filters to it', () => {
  const a = loadSpend({ TX });
  a.spRender();
  assert.match(a.html(), /1 transaction to sort/);
  a.spFilter('cat', 'unsorted');
  const h = a.html();
  assert.match(h, /Mystery shop/);
  assert.doesNotMatch(h, /Supermarket/);
  assert.match(h, /Not sorted: 1 transaction/);
});

test('tapping a month shows only that month, and a second tap shows the year', () => {
  const a = loadSpend({ TX });
  a.spRender();
  a.spFilter('month', '2026-03');
  assert.match(a.html(), /March 2026: 1 transaction, <span class="kf-amt">\$1,200<\/span> out/);
  assert.doesNotMatch(a.html(), /Mystery shop/);
  a.spFilter('month', '2026-03');
  assert.match(a.html(), /Mystery shop/);
});

test('transfers are listed as transfers, and names are shown as text', () => {
  const a = loadSpend({ TX });
  a.spRender();
  const h = a.html();
  assert.match(h, /To savings<\/span><span class="d">Transfer · 29 Dec/);
  assert.match(h, /Cafe &lt;b&gt;Rio&lt;\/b&gt;/);
  assert.doesNotMatch(h, /<b>Rio/);
});

test('Year in review compares like for like with the year before', () => {
  const a = loadSpend({ TX });
  const R = a.spReviewRows(a.spPeriod());
  const groc = R.rows.find((r) => r.id === 'groc');
  assert.equal(groc.spent, 1200);
  assert.equal(groc.prev, 1000);
  assert.ok(R.rows.some((r) => r.id === 'unsorted' && r.spent === 60));
});

test('a year to date is compared with the same months a year earlier', () => {
  const a = loadSpend({ TX: TX.concat([
    { id: 7, date: '2026-01-05', type: 'expense', amount: 90, catId: 'dine' },
    { id: 8, date: '2027-01-01', type: 'expense', amount: 50, catId: 'dine' },
  ]) });
  a.spPick('calendar', 2027);
  const R = a.spReviewRows(a.spPeriod());
  const dine = R.rows.find((r) => r.id === 'dine');
  assert.equal(dine.spent, 50);
  assert.equal(dine.prev, 90);                      // January 2026 only, not all of 2026
});

test('the classic list stays one tap away', () => {
  const a = loadSpend({ TX });
  a.spRender();
  a.spClassic(true);
  assert.equal(a.spUsesClassic(), true);
  assert.equal(a.els['spend-calm'].hidden, true);
  assert.equal(a.els['tx-classic'].hidden, false);
});
