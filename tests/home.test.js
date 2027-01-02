// The redesigned Home: spending against the year's budget, insights that follow the
// dates picked, tiles you can move, size and hide, and a switch to hide amounts.
// Run: node --test "tests/**/*.test.js". Every figure is made up.
process.env.TZ = 'Australia/Sydney';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const plain = (x) => JSON.parse(JSON.stringify(x));

function loadHome(state = {}, init = {}, at = [2027, 0, 2, 12]) {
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
    document: { body: null, addEventListener() {}, getElementById: (id) => (els[id] = els[id] || { id, innerHTML: '' }), querySelectorAll: () => [] },
    toast: () => {}, go: () => {}, showUndoToast: () => {},
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  run('js/storage.js');
  run('js/app.js');
  Object.assign(ctx, plain(Object.assign({
    TX: [], TRANSFERS: [], LBUDGETS: {}, CT: {}, CT_DATES: {}, BILLS: [], GOALS: [], activeProfile: 'joint',
    LCATS: [{ id: 'groc', name: 'Groceries', type: 'expense' }, { id: 'dine', name: 'Dining out', type: 'expense' }],
  }, state)));
  run('js/core.js');
  run('js/pages/home.js');
  ctx.CT_ACCTS = [];
  ctx.showUndoToast = () => {};
  ctx.els = els;
  ctx.store = store;
  ctx.run = (c) => vm.runInContext(c, ctx);
  ctx.html = () => els['page-dashboard'].innerHTML;
  return ctx;
}

const TX = [
  { id: 1, date: '2025-05-10', type: 'expense', amount: 2000, catId: 'dine' },
  { id: 2, date: '2026-05-10', type: 'expense', amount: 3000, catId: 'dine' },
  { id: 3, date: '2026-06-10', type: 'expense', amount: 13000, catId: 'groc' },
  { id: 4, date: '2026-07-10', type: 'expense', amount: 60 },
];

test('Home opens on last year, leading with spending against the year’s budget', () => {
  const a = loadHome({ TX }, { ledger_budgets: JSON.stringify({ groc: 1000 }) });
  a.kdHomeRender();
  const h = a.html();
  assert.match(h, /aria-pressed="true"[^>]*>2026</);
  assert.match(h, /Spending in 2026/);
  assert.match(h, /\$16,060/);               // everyday spending, all categories
  assert.match(h, /\$1,000<\/span> over<\/span> the 2026 budget/);
  assert.ok(h.indexOf('Spending in 2026') < h.indexOf('Worth a look'), 'spending leads');
});

test('Worth a look follows the dates picked', () => {
  const a = loadHome({ TX }, { ledger_budgets: JSON.stringify({ groc: 1000 }) });
  a.kdHomeRender();
  let h = a.html();
  assert.match(h, /Groceries went \$1,000 over budget/);
  assert.match(h, /Dining out rose 50% on 2025/);
  assert.match(h, /1 transaction to sort/);
  a.hmPick('calendar', 2025);
  h = a.html();
  assert.doesNotMatch(h, /Groceries went/);
  assert.doesNotMatch(h, /to sort/);
});

test('a dismissed insight stays dismissed', () => {
  const a = loadHome({ TX }, { ledger_budgets: JSON.stringify({ groc: 1000 }) });
  a.kdHomeRender();
  a.hmDismiss('over:groc:2026');
  assert.doesNotMatch(a.html(), /Groceries went/);
});

test('tiles can be moved, sized and hidden, and come back from the gallery', () => {
  const a = loadHome({ TX });
  a.hmEdit(true);
  a.hmMove('looks', -1);
  let order = plain(a.hmPref().layout.map((t) => t.id));
  assert.deepEqual(order.slice(0, 2), ['looks', 'year']);
  a.hmSize('banks', 'l');
  a.hmShow('networth', false);
  const p = a.hmPref();
  assert.equal(p.layout.find((t) => t.id === 'banks').size, 'l');
  assert.equal(p.layout.find((t) => t.id === 'networth').show, false);
  assert.match(a.html(), /Add a tile/);
  a.hmReset();
  assert.equal(a.hmPref().layout[0].id, 'year');
});

test('hide amounts marks every figure to blur', () => {
  const a = loadHome({ TX });
  a.hmToggleHide();
  assert.match(a.html(), /class="calm hm kf-hide"/);
  assert.match(a.html(), /<span class="kf-amt">\$16,060<\/span>/);
});

test('a financial year can lead instead', () => {
  const a = loadHome({ TX }, { cff_period_pref: JSON.stringify({ mode: 'fy' }) });
  a.kdHomeRender();
  assert.match(a.html(), /aria-pressed="true"[^>]*>FY 2025–26</);
});

test('the classic dashboard stays one tap away', () => {
  const a = loadHome();
  assert.equal(a.hmUsesClassic(), false);
  a.renderDashboard = () => {};
  a.hmClassic(true);
  assert.equal(a.hmUsesClassic(), true);
});
