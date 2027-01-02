// Data safety in 2.13.0: saves that fail say so, another tab's changes aren't overwritten,
// the browser is asked to keep Kelda's data, imports that don't save are taken back out,
// and a new built-in category list keeps your own categories.
// Run: node --test "tests/**/*.test.js". Every figure is made up.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const plain = (x) => JSON.parse(JSON.stringify(x));

function makeStore(init = {}, { full = false } = {}) {
  const store = Object.assign({}, init);
  return {
    store,
    api: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { if (full) { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; } store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
      key: (i) => Object.keys(store)[i] ?? null,
      get length() { return Object.keys(store).length; },
    },
  };
}

function loadApp({ init = {}, full = false, files = [], navigator } = {}) {
  const ls = makeStore(init, { full });
  const listeners = {};
  const body = { children: [], appendChild(c) { this.children.push(c); } };
  const mk = (tag) => ({ tag, children: [], textContent: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; },
    appendChild(c) { this.children.push(c); }, remove() { body.children = body.children.filter((x) => x !== this); } });
  const ctx = {
    console, localStorage: ls.api,
    document: { body, createElement: mk, getElementById: (id) => body.children.find((c) => c.id === id) || null, querySelector: () => null },
    addEventListener: (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); },
    navigator: navigator || {},
    toast: (m) => { ctx.toasts.push(m); }, toasts: [],
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  run('js/storage.js');
  files.forEach(run);
  ctx.run = (code) => vm.runInContext(code, ctx);
  ctx.fire = (ev, e) => (listeners[ev] || []).forEach((fn) => fn(e));
  ctx.banner = () => body.children.find((c) => c.id === 'kf-data-banner');
  ctx.ls = ls;
  return ctx;
}

test('a save that fails says so, instead of only logging it', () => {
  const a = loadApp({ full: true });
  assert.equal(a.save('cff_tx', [{ id: 1 }]), false);
  const b = a.banner();
  assert.ok(b, 'a banner is shown');
  assert.equal(b.attrs.role, 'alert');
  assert.match(b.children[0].textContent, /couldn’t save your last change/);
  assert.equal(b.children[1].textContent, 'Back up now');
});

test('a change in another tab stops this tab overwriting it', () => {
  const a = loadApp();
  assert.equal(a.save('cff_tx', [1]), true);
  a.fire('storage', { key: 'cff_tx', storageArea: a.localStorage });
  assert.equal(a.save('cff_tx', [1, 2]), false);
  assert.equal(a.ls.store.cff_tx, '[1]');
  assert.match(a.banner().children[0].textContent, /changed in another tab/);
  assert.equal(a.banner().children[1].textContent, 'Reload');
});

test('the Investment Property frame and other sites’ keys don’t count as another tab', () => {
  const a = loadApp();
  a.fire('storage', { key: 'kf_ip_properties', storageArea: a.localStorage });
  a.fire('storage', { key: 'someone_else', storageArea: a.localStorage });
  assert.equal(a.save('cff_tx', [1]), true);
  assert.equal(a.banner(), undefined);
});

test('Kelda asks the browser to keep its data', async () => {
  let asked = 0;
  const a = loadApp({ navigator: { storage: { persisted: async () => false, persist: async () => { asked++; return true; } } } });
  assert.equal(await a.kfRequestPersist(), true);
  assert.equal(asked, 1);
  assert.equal(a.run('kfPersisted'), true);
  const none = loadApp();
  assert.equal(await none.kfRequestPersist(), null);
});

test('storage use counts Kelda’s keys only, and warns from 80%', () => {
  const big = 'x'.repeat(Math.ceil(0.85 * 5 * 1024 * 1024 / 2));
  const a = loadApp({ init: { cff_tx: big, other_site: 'x'.repeat(1000) } });
  assert.equal(a.kfStorageUsed(), (6 + big.length) * 2);
  a.kfCheckStorage();
  assert.match(a.banner().children[0].textContent, /^Kelda is using 4\.3 MB of about 5 MB/);
  const small = loadApp({ init: { cff_tx: '[]' } });
  small.kfCheckStorage();
  assert.equal(small.banner(), undefined);
});

test('an import that can’t be saved is taken back out, not reported as imported', () => {
  const a = loadApp({ full: true, files: [] });
  a.run(`var TX=[{id:'old'}]; var LCATS=[]; var activeProfile='brenton'; function today(){return '2027-01-15';}`);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/pages/export.js'), 'utf8'), a, { filename: 'export.js' });
  a.run(`_csvParsed=[{date:'2027-01-10',type:'expense',amount:12,category:'Food'}]`);
  assert.throws(() => a.csvCommitRows(), /Could not save/);
  assert.deepEqual(plain(a.run('TX')), [{ id: 'old' }]);
});

test('a new built-in category list keeps your own categories', () => {
  const saved = [
    { id: 'home', name: 'House', color: '#111', subcats: ['Rates', 'My own'] },
    { id: 'my_cat', name: 'Surfing', subcats: ['Wax'] },
  ];
  const a = loadApp({ init: { ledger_categories: JSON.stringify(saved), cff_cat_version: '6' } });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/data.js'), 'utf8'), a, { filename: 'data.js' });
  const cats = plain(a.run('LCATS'));
  const home = cats.find((c) => c.id === 'home');
  assert.equal(home.name, 'House');
  assert.equal(home.color, '#111');
  assert.ok(home.subcats.includes('My own'));
  assert.ok(home.subcats.includes('Strata Fees'), 'built-in subcategories are added');
  assert.ok(cats.some((c) => c.id === 'my_cat'), 'custom categories stay');
  assert.ok(cats.some((c) => c.id === 'investment_property'), 'new built-in categories are added');
  assert.equal(Number(a.ls.store.cff_cat_version), a.run('CAT_VERSION'));
});
