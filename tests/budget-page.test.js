// The redesigned Budget page: a year against yearly budgets, with a marker for even
// spending in the current year, and edits that keep earlier years' budgets.
// Run: node --test "tests/**/*.test.js". Every figure is made up.
process.env.TZ = 'Australia/Sydney';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const plain = (x) => JSON.parse(JSON.stringify(x));

function loadPage(state = {}, init = {}, at = [2027, 0, 2, 12]) {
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
    document: { body: null, addEventListener() {}, getElementById: (id) => (els[id] = els[id] || { id, innerHTML: '', value: '' }), querySelectorAll: () => [] },
    toast: () => {}, go: () => {},
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  run('js/storage.js');
  run('js/app.js');
  Object.assign(ctx, plain(Object.assign({
    TX: [], TRANSFERS: [], LBUDGETS: {}, CT: {}, CT_DATES: {}, BILLS: [], activeProfile: 'joint',
    LCATS: [{ id: 'groc', name: 'Groceries', type: 'expense' }, { id: 'trav', name: 'Travel', type: 'expense' }, { id: 'dine', name: 'Dining out', type: 'expense' }],
  }, state)));
  run('js/core.js');
  run('js/pages/bva.js');
  ctx.els = els;
  ctx.store = store;
  ctx.run = (c) => vm.runInContext(c, ctx);
  return ctx;
}

const TX = [
  { id: 1, date: '2026-03-10', type: 'expense', amount: 9000, catId: 'groc' },
  { id: 2, date: '2026-09-10', type: 'expense', amount: 4000, catId: 'groc' },
  { id: 3, date: '2026-06-01', type: 'expense', amount: 7000, catId: 'trav' },
  { id: 4, date: '2026-07-01', type: 'expense', amount: 500, catId: 'dine' },
  { id: 5, date: '2026-07-02', type: 'expense', amount: 80 },
];

test('the page opens on last year, against yearly budgets, with categories over budget first', () => {
  const a = loadPage({ TX }, { ledger_budgets: JSON.stringify({ groc: 1000, trav: 500 }) });
  a.renderBVA();
  const h = a.els['bva-calm'].innerHTML;
  assert.match(h, /aria-pressed="true"[^>]*>2026</);
  assert.match(h, /Spent in 2026/);
  assert.match(h, /\$20,000<\/p>/);           // 13,000 groceries + 7,000 travel
  assert.match(h, /\$18,000<\/span> budget/); // 12,000 + 6,000
  assert.match(h, /\$2,000 over/);
  assert.ok(h.indexOf('Groceries') < h.indexOf('Travel'), 'the category furthest over comes first');
  assert.match(h, /Not sorted/);               // the transaction with no category
  assert.match(h, /Dining out<\/span><span class="d">Set a budget/);
});

test('the current year shows spending so far against the budget so far, with a marker', () => {
  const a = loadPage({ TX: [{ id: 9, date: '2027-01-01', type: 'expense', amount: 40, catId: 'groc' }] },
    { ledger_budgets: JSON.stringify({ groc: 1000 }) });
  a.bvaPick('calendar', 2027);
  const h = a.els['bva-calm'].innerHTML;
  assert.match(h, /Spent so far in 2027/);
  assert.match(h, /\$65<\/span> budgeted so far/); // 2 of 31 days of $1,000
  assert.match(h, /<b style="left:/);
});

test('a financial year can be shown instead', () => {
  const a = loadPage({ TX }, { ledger_budgets: JSON.stringify({ groc: 1000 }) });
  a.bvaSetMode('fy');
  const h = a.els['bva-calm'].innerHTML;
  assert.match(h, /FY 2025–26/);
  assert.match(h, /Show calendar years/);
});

test('a lumpy category has no pace marker and says so', () => {
  const a = loadPage({ TX: [{ id: 9, date: '2027-01-01', type: 'expense', amount: 3000, catId: 'trav' }] });
  a.kcSetAnnualBudget('trav', 10000, '2027-01', true);
  a.bvaPick('calendar', 2027);
  const h = a.els['bva-calm'].innerHTML;
  assert.match(h, /comes in lumps/);
  assert.match(h, /\$7,000 left/); // lumpy: measured against the whole year
});

test('with no budgets the page offers to set them', () => {
  const a = loadPage({ TX });
  a.renderBVA();
  assert.match(a.els['bva-calm'].innerHTML, /haven’t set a budget for 2026/);
});
