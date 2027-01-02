// Fixes for figures that were wrong or data that was lost quietly: transfers in the monthly
// summary export, account names on Transactions and CSV import, transfer pairs left behind
// by deleted transactions, Smart Rules (built-ins, match counts, search, Rescan), and
// category edits (subcategories, rules, import).
// Run: node --test "tests/**/*.test.js". Every figure and name is made up.
process.env.TZ = 'Australia/Sydney';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const plain = (x) => JSON.parse(JSON.stringify(x));

// The page scripts share one global scope, as in the browser. Globals that data.js
// normally sets are declared with var so the scripts can reassign them.
function loadApp(files, globals = {}, store = {}) {
  const els = {};
  const el = (id) => (els[id] = els[id] || {
    id, value: '', innerHTML: '', textContent: '', style: {}, dataset: {}, checked: false,
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    addEventListener() {}, setAttribute() {}, appendChild() {}, remove() {}, querySelector: () => null,
  });
  const ctx = {
    console: { log() {}, warn() {}, group() {}, groupEnd() {} },
    setTimeout: (f) => { ctx.timers.push(f); return ctx.timers.length; },
    clearTimeout() {},
    timers: [],
    toasts: [],
    undo: null,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
      key: (i) => Object.keys(store)[i] ?? null,
      get length() { return Object.keys(store).length; },
    },
    document: {
      getElementById: (id) => el(id), querySelectorAll: () => [], querySelector: () => null,
      createElement: () => el('_new'), addEventListener() {}, body: { appendChild() {} }, documentElement: {},
    },
    confirm: () => true, prompt: () => null,
    ICON: (n) => '<i ' + n + '>', iconTag: () => '',
    fmt: (n) => '$' + Math.round(n),
    getUserName: (p) => ({ brenton: 'Alex', shelley: 'Sam' }[p] || p),
    renderTx() {}, renderDashboard() {}, renderBVA() {}, renderExportPage() {}, populateTxCatSelect() {}, renderIconPicker() {},
  };
  ctx.toast = (m) => ctx.toasts.push(m);
  ctx.showUndoToast = (msg, ms, fn) => { ctx.undo = { msg, fn }; };
  ctx.window = ctx;
  ctx.els = els;
  ctx.store = store;
  vm.createContext(ctx);
  const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  run('js/storage.js');
  const g = Object.assign({
    TX: [], TRANSFERS: [], TRANSFERS_PENDING: [], LCATS: [], LBUDGETS: {}, LRULES: {},
    ACCOUNTS: [{ id: 'offset', name: 'Offset Account' }, { id: 'home', name: 'Joint Transaction' },
      { id: 'sav1', name: 'Savings Account 1' }, { id: 'acct_99', name: 'Everyday Visa' }],
    activeProfile: 'joint',
  }, globals);
  Object.keys(g).forEach((k) => { ctx.__v = plain(g[k]); vm.runInContext('var ' + k + ' = __v;', ctx); });
  run('js/core.js');
  files.forEach(run);
  ctx.run = (code) => vm.runInContext(code, ctx);
  return ctx;
}

const tx = (id, o) => Object.assign({ id, date: '2026-11-10', type: 'expense', amount: 100, person: 'brenton' }, o);

// ── 4b. Monthly summary CSV ─────────────────────────────────────
test('the monthly summary CSV leaves transfers out of income and expenses, as Home does', () => {
  const app = loadApp(['js/pages/export.js'], {
    TX: [
      tx(1, { category: 'Groceries', amount: 80 }),
      tx(2, { category: 'Other', amount: 500 }),                                      // paired transfer out
      tx(3, { type: 'income', category: 'Other', amount: 500, person: 'shelley' }),   // paired transfer in
      tx(4, { category: 'Transfers', catId: 'transfers', amount: 300 }),              // never paired
      tx(5, { type: 'income', category: 'Salary', amount: 2000, person: 'brenton' }),
    ],
    TRANSFERS: [{ id: 'p1', debitTxId: 2, creditTxId: 3, amount: 500 }],
  });
  let out = null;
  app.downloadFile = (content) => { out = content; };
  app.exportSummaryCSV();
  const [head, row] = out.split('\n');
  const cols = head.split(','), vals = row.split(',');
  const v = (name) => vals[cols.indexOf(name)];
  assert.equal(v('Total Income'), '2000.00');   // was 2500.00
  assert.equal(v('Total Expenses'), '80.00');   // was 880.00
  assert.equal(v('Net'), '1920.00');
  assert.ok(!cols.includes('Transfers (Expense)'));
});

// ── 5. Accounts ─────────────────────────────────────────────────
test('Transactions names the account from Bank Accounts, old codes, or the text saved', () => {
  const app = loadApp(['js/pages/transactions.js']);
  assert.equal(app.txAcctLabel({ account: 'acct_99' }), 'Everyday Visa');   // was "—"
  assert.equal(app.txAcctLabel({ account: 'offset' }), 'Offset Account');
  assert.equal(app.txAcctLabel({ account: 'brenton' }), 'Savings Account 1');   // old code, as net worth reads it
  assert.equal(app.txAcctLabel({ account: 'joint' }), 'Joint / Other');
  assert.equal(app.txAcctLabel({ account: 'amex platinum' }), 'amex platinum');   // imported text: was "—"
  assert.equal(app.txAcctLabel({ account: '' }), '—');
  // The row and the filter use the same key
  const opts = app.txAcctOptions(['amex platinum', 'acct_99'], 'acct_99', 'All Accounts');
  assert.match(opts, /<option value="acct_99" selected>Everyday Visa<\/option>/);
  assert.match(opts, /<option value="amex platinum">amex platinum<\/option>/);
  assert.equal((opts.match(/acct_99/g) || []).length, 1);
  assert.equal(app.txAcctKey({ account: 'brenton' }), 'sav1');
});

test('a CSV import files the account column under the Bank Account with that name', () => {
  const app = loadApp(['js/pages/export.js']);
  assert.equal(app.csvAccountFor('  everyday VISA '), 'acct_99');
  assert.equal(app.csvAccountFor('Offset'), 'offset');   // matches the id
  assert.equal(app.csvAccountFor('Amex Platinum'), 'Amex Platinum');   // no match: kept as written
  assert.equal(app.csvAccountFor(''), '');
});

// ── 6. Transfer pairs ───────────────────────────────────────────
test('deleting a transaction removes its transfer pair and suggestions, and the count follows', () => {
  const app = loadApp(['js/pages/transfers.js', 'js/pages/transactions.js'], {
    TX: [tx(1, { amount: 500 }), tx(2, { type: 'income', amount: 500 }), tx(3, { amount: 40 }),
      tx(4, { type: 'income', amount: 40 }), tx(5, { catId: 'transfers', category: 'Transfers' })],
    TRANSFERS: [{ id: 'p1', debitTxId: 1, creditTxId: 2, amount: 500 }, { id: 'p2', txIdA: 9, txIdB: 10, amount: 70 }],
    TRANSFERS_PENDING: [{ id: 's1', debitTxId: 3, creditTxId: 4, amount: 40 }],
  });
  app.renderTx = () => {};
  assert.equal(app.kcIsTransferTx(app.run('TX')[1]), true);
  app.delTx(1);
  assert.deepEqual(plain(app.run('TRANSFERS.map(p => p.id)')), ['p2']);
  assert.equal(app.kcIsTransferTx(app.run('TX').find((t) => t.id === 2)), false);   // cache cleared
  assert.deepEqual(JSON.parse(app.store.cff_transfers).map((p) => p.id), ['p2']);
  app.delTx(3);
  assert.equal(app.run('TRANSFERS_PENDING.length'), 0);

  // The Excluded tile counts what's actually left out: the Transfers-category row, not 2 per pair
  app.renderTransfers();
  const html = app.els['page-transfers'].innerHTML;
  assert.match(html, /Excluded \(transfers\)[\s\S]*?>1</);
  assert.match(html, /0 pairs · \$0/);   // p2's transactions are gone, so it isn't counted
});

test('Clear Transactions also clears the transfer pairs and suggestions', () => {
  const app = loadApp(['js/pages/export.js'], {
    TX: [tx(1), tx(2, { type: 'income' })],
    TRANSFERS: [{ id: 'p1', debitTxId: 1, creditTxId: 2, amount: 100 }],
    TRANSFERS_PENDING: [{ id: 's1', debitTxId: 1, creditTxId: 2 }],
  });
  app.renderExportPage = () => {};
  app.run("EXPORT_SECTIONS.find(s => s.key === 'transactions').clear()");
  assert.equal(app.run('TX.length + TRANSFERS.length + TRANSFERS_PENDING.length'), 0);
  assert.equal(app.store.cff_transfers, '[]');
  assert.equal(app.store.cff_transfers_pending, '[]');
});

test('re-run detection keeps suggestions that still match and warns only about what it removes', () => {
  const app = loadApp(['js/pages/transfers.js'], {
    TX: [tx(3, { amount: 40, name: 'x' }), tx(4, { type: 'income', amount: 40, name: 'y' })],
    TRANSFERS_PENDING: [{ id: 's1', debitTxId: 3, creditTxId: 4, amount: 40 },
      { id: 's2', debitTxId: 7, creditTxId: 8, amount: 60 }],   // its transactions are gone
  }, { kf_transfer_threshold: '0.9' });
  const r = app.detectTransfers(app.run('TX'), { rerunAll: true });
  assert.deepEqual(plain(r.pending.map((p) => [p.debitTxId, p.creditTxId])), [[3, 4]]);   // before: [] (all lost)
  assert.equal(r.droppedPending, 1);
  // The warning shows and says what's true
  app.runDetection(true);
  app.timers.shift()();
  assert.match(app.els['tr-rerun-preview-msg'].textContent, /remove 1 suggestion waiting for review.*Confirmed pairs are kept/);
  assert.equal(app.els['tr-rerun-preview'].style.display, 'block');
});

// ── 7. Smart Rules ──────────────────────────────────────────────
function loadRules(store = {}, globals = {}) {
  const app = loadApp(['js/pages/autocategorise.js', 'js/pages/categories.js'], Object.assign({
    LCATS: [{ id: 'food_eating_out', name: 'Food & Eating Out', subcats: ['Groceries'] },
      { id: 'transfers', name: 'Transfers' }, { id: 'shopping', name: 'Shopping', subcats: [] }, { id: 'other', name: 'Other' }],
  }, globals), store);
  app.run('LRULES = load(K.rules) || {};');
  app.seedLRulesFromCSV();
  return app;
}

test('a deleted built-in rule stays off at the next sign-in', () => {
  const app = loadRules();
  const key = Object.keys(app.run('SEED_LRULES'))[0];
  assert.ok(app.run('LRULES')[key]);
  app.renderCategories = () => {};
  app.deleteRule(key);
  assert.equal(app.run('LRULES')[key], undefined);
  // Sign in again: LRULES comes from storage and the seeds run
  const again = loadRules(app.store);
  assert.equal(again.run('LRULES')[key], undefined);   // before: back again
  assert.ok(JSON.parse(app.store.cff_rules_off).includes(key));
});

test('a Contains rule counts the transactions the categoriser would match', () => {
  const app = loadRules({}, {
    TX: [tx(1, { name: 'Woolworths Metro 1234 Sydney' }), tx(2, { name: 'WOOLWORTHS' }),
      tx(3, { name: 'Purchase at Woolworths Chatswood NSW' }), tx(4, { name: 'Big W' })],
  });
  app.run("LRULES['woolworths'] = { catId: 'food_eating_out', subcat: 'Groceries', pattern: 'contains', userModified: true };");
  assert.equal(app.ruleMatchCount('woolworths'), 3);   // before: 1 (the name equal to the key)
  const html = app._buildRuleCardHtml('woolworths', 'food_eating_out', 'Groceries', 'lrule', null);
  assert.match(html, /3 transactions matched/);
  app.run("LRULES['big w'] = { catId: 'shopping', subcat: '', pattern: 'exact', userModified: true };");
  assert.equal(app.ruleMatchCount('big w'), 1);
});

test('the rules search box keeps focus and the caret while typing', () => {
  const app = loadRules();
  const focus = [];
  let current = null;
  const box = () => {
    const b = { value: '', selectionStart: 3, focus() { focus.push('focus'); }, setSelectionRange(a) { focus.push('caret ' + a); } };
    return b;
  };
  current = box();
  app.document.getElementById = (id) => (id === 'rules-search-input' ? current : (id === 'rules-list' ? { innerHTML: '' } : null));
  const real = app.renderRulesList;
  app.renderRulesList = () => { real(); current = box(); };   // the list renders a new input
  app.rulesSearchUpdate('woo');
  assert.deepEqual(focus, ['focus', 'caret 3']);
  app.rulesSearchUpdate('woo');   // arrow key: no re-render
  assert.equal(focus.length, 2);
});

test('Rescan leaves transfers alone', () => {
  const app = loadRules({}, {
    TX: [tx(1, { name: 'Woolworths Metro', catId: 'transfers', category: 'Transfers' }),
      tx(2, { name: 'Woolworths Metro', catId: 'other', category: 'Other' }),
      tx(3, { name: 'Woolworths Metro', catId: 'other', category: 'Other' }),
      tx(4, { name: 'Woolworths Metro', type: 'income', catId: 'other', category: 'Other' })],
    TRANSFERS: [{ id: 'p1', debitTxId: 3, creditTxId: 4 }],
  });
  app.run("LRULES['woolworths'] = { catId: 'food_eating_out', subcat: 'Groceries', pattern: 'contains', userModified: true };");
  let changed = null;
  app.AutoCat.reprocess(null, (n) => { changed = n; });
  while (app.timers.length) app.timers.shift()();
  const cats = app.run('TX.map(t => t.catId)');
  assert.deepEqual(cats, ['transfers', 'food_eating_out', 'other', 'other']);
  assert.equal(changed, 1);
});

// ── 8. Categories ───────────────────────────────────────────────
test('removing a subcategory can be undone', () => {
  const app = loadRules();
  app.renderCategories = () => {};
  app.run("LCATS[0].subcats = ['Groceries', 'Takeaway', 'Coffee'];");
  app.deleteSubcat('food_eating_out', 'Takeaway');
  assert.deepEqual(plain(app.run('LCATS[0].subcats')), ['Groceries', 'Coffee']);
  assert.ok(app.undo);
  app.undo.fn();
  assert.deepEqual(plain(app.run('LCATS[0].subcats')), ['Groceries', 'Takeaway', 'Coffee']);
  assert.deepEqual(JSON.parse(app.store.ledger_categories)[0].subcats, ['Groceries', 'Takeaway', 'Coffee']);
});

test('deleting a category removes the rules that file merchants under it', () => {
  const app = loadRules({}, { TX: [tx(1, { catId: 'shopping', category: 'Shopping' })] });
  app.renderCategories = () => {};
  app.run(`LRULES['my shop'] = { catId: 'shopping', pattern: 'exact', userModified: true };
    LRULES['my cafe'] = { catId: 'food_eating_out', pattern: 'exact', userModified: true,
      amountThresholds: [{ maxAmount: 10, catId: 'shopping', subcat: '' }] };`);
  const builtIn = Object.keys(app.run('SEED_LRULES')).find((k) => app.run('SEED_LRULES')[k].catId === 'shopping');
  app.run(`LRULES[${JSON.stringify(builtIn || 'zz')}] = LRULES[${JSON.stringify(builtIn || 'zz')}] || { catId: 'shopping', pattern: 'contains' };`);
  app.deleteCategory('shopping');
  const rules = app.run('LRULES');
  assert.equal(rules['my shop'], undefined);
  assert.ok(rules['my cafe']);
  assert.deepEqual(plain(rules['my cafe'].amountThresholds), []);
  assert.ok(!Object.values(rules).some((r) => r && r.catId === 'shopping'));
  assert.equal(app.run('TX[0].catId'), 'other');
  if (builtIn) {   // and the built-in one stays off
    const again = loadRules(app.store);
    assert.equal(again.run('LRULES')[builtIn], undefined);
  }
});

test('importing categories keeps transactions, budgets and rules on categories that still exist', () => {
  const app = loadRules({}, {
    TX: [tx(1, { catId: 'food_eating_out', category: 'Food & Eating Out' }),
      tx(2, { catId: 'shopping', category: 'Shopping' }),
      tx(3, { catId: 'pets_123', category: 'Pets' }),
      tx(4, { catId: 'transfers', category: 'Transfers' })],
    LBUDGETS: { shopping: 200, pets_123: 50 },
  });
  app.run("LCATS.push({ id: 'pets_123', name: 'Pets' }); LRULES['my shop'] = { catId: 'shopping', pattern: 'exact', userModified: true };");
  app.store.cff_budgets_v2 = JSON.stringify({ shopping: [{ from: '0000-01', annual: 2400 }], pets_123: [{ from: '0000-01', annual: 600 }] });
  const old = app.run('LCATS');
  const imported = [{ id: 'food_eating_out', name: 'Food & Eating Out' }, { id: 'shop_9', name: 'shopping ' }, { id: 'other', name: 'Other' }];
  app.remapAfterCategoryImport(old, imported);
  assert.deepEqual(app.run('TX.map(t => t.catId)'), ['food_eating_out', 'shop_9', 'other', 'transfers']);
  assert.equal(app.run('TX[1].category'), 'shopping ');
  assert.deepEqual(plain(app.run('LBUDGETS')), { shop_9: 200, pets_123: 50 });   // unmatched budget kept, not lost
  assert.deepEqual(Object.keys(JSON.parse(app.store.cff_budgets_v2)).sort(), ['pets_123', 'shop_9']);
  assert.equal(app.run("LRULES['my shop'].catId"), 'shop_9');
});
