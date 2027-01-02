// Security: text from a bank file, a backup or a form can't run as code. esc() and jsq()
// escape it for HTML and for JS strings inside onclick="…", a policy's document link only
// opens web addresses, and pages show a crafted name as text.
// Run: node --test "tests/**/*.test.js". Every figure is made up.
process.env.TZ = 'Australia/Sydney';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const plain = (x) => JSON.parse(JSON.stringify(x));
const XSS = '<img src=x onerror=alert(1)>';

function makeEl(id) {
  const classes = new Set();
  return {
    id, innerHTML: '', textContent: '', value: '', style: {}, dataset: {}, attrs: {},
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c), toggle: () => {} },
    setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() {}, appendChild() {}, querySelector: () => null, querySelectorAll: () => [],
  };
}

function load(files, state = {}) {
  const store = {};
  const els = {};
  const ctx = {
    console, URL,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
      key: (i) => Object.keys(store)[i] ?? null,
      get length() { return Object.keys(store).length; },
    },
    document: {
      body: makeEl('body'), addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
      createElement: (tag) => makeEl(tag),
      getElementById: (id) => (els[id] = els[id] || makeEl(id)),
    },
    setTimeout: () => 0, go: () => {}, showUndoToast: () => {},
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  run('js/storage.js');
  files.forEach(run);
  Object.assign(ctx, plain(state));
  ctx.els = els;
  ctx.run = (c) => vm.runInContext(c, ctx);
  return ctx;
}

// What the browser does to an attribute's value before running it as JS
function decodeAttr(s) {
  return s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

// ── esc / jsq ───────────────────────────────────────────────────
test('esc() escapes the five HTML characters', () => {
  const a = load([]);
  assert.equal(a.esc(`<a href="x" title='y'>&`), '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;');
  assert.equal(a.esc(null), '');
  assert.equal(a.esc(12.5), '12.5');
});

test('jsq() text in onclick="f(\'…\')" reaches the handler unchanged and can\'t break out', () => {
  const a = load([]);
  const samples = [
    "');alert(1);//",
    `it's "quoted"`,
    'back\\slash \\\' and \\',
    'two\nlines\r\nhere and a lone\rreturn',
    XSS,
    '</script><script>alert(1)</script>',
    '&#39; already an entity &amp;',
  ];
  for (const v of samples) {
    const attr = 'f(\'' + a.jsq(v) + '\')';
    // Nothing in it ends the attribute or starts a tag
    assert.doesNotMatch(attr, /["<>]/, 'attribute stays closed for ' + JSON.stringify(v));
    let got;
    const sandbox = vm.createContext({ f: (x) => { got = x; }, alert: () => { throw new Error('alert ran'); } });
    vm.runInContext(decodeAttr(attr), sandbox);
    assert.equal(got, v, 'round-trips ' + JSON.stringify(v));
  }
});

test('esc() alone is not enough inside a JS string in an attribute (why jsq exists)', () => {
  const a = load([]);
  const decoded = decodeAttr("f('" + a.esc("');alert(1);//") + "')");
  assert.equal(decoded, "f('');alert(1);//')", 'the browser turns &#39; back into a quote');
});

// ── Insurance document link ─────────────────────────────────────
test('insSafeLink() allows only http and https addresses', () => {
  const a = load(['js/pages/insurance.js']);
  assert.equal(a.insSafeLink('https://example.com/policy.pdf'), 'https://example.com/policy.pdf');
  assert.equal(a.insSafeLink('http://example.com/a b'), 'http://example.com/a%20b');
  assert.equal(a.insSafeLink('  HTTPS://Example.com  '), 'https://example.com/');
  for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'java\nscript:alert(1)',
    'data:text/html,<script>alert(1)</script>', 'file:///C:/policies/home.pdf', 'vbscript:x', 'blob:https://example.com/x',
    'C:\\Policies\\home.pdf', 'Drawer 3, blue folder', '//evil.example/x', '', null, undefined]) {
    assert.equal(a.insSafeLink(bad), '', 'refuses ' + JSON.stringify(bad));
  }
});

function loadInsurance(policies) {
  const a = load(['js/icons.js', 'js/app.js', 'js/pages/insurance.js'], { INS: policies, SUPER: {}, USER_CONFIG: {} });
  a.run('renderInsCoverage = function(){}; renderInsCoverageChart = function(){};');
  a.run('renderInsurance()');
  return a.els['ins-list'].innerHTML;
}

test('a policy link that isn\'t a web address shows as text, never as a link', () => {
  const html = loadInsurance([
    { id: 1, name: 'Home', type: 'Home & Contents', prov: 'Insurer', prem: 100, freq: 'monthly', doclink: 'javascript:alert(1)' },
    { id: 2, name: 'Car', type: 'Car / Vehicle', prov: 'Insurer', prem: 50, freq: 'monthly', doclink: 'data:text/html,<b>x</b>' },
  ]);
  assert.doesNotMatch(html, /<a /, 'no link is made');
  assert.doesNotMatch(html, /href=/);
  assert.match(html, /javascript:alert\(1\)/, 'the saved text is still shown');
  assert.match(html, /data:text\/html,&lt;b&gt;x&lt;\/b&gt;/, 'shown escaped');
});

test('a web address opens in a new tab with noopener noreferrer', () => {
  const html = loadInsurance([{ id: 1, name: 'Life', type: 'Life', prem: 10, freq: 'monthly', doclink: 'https://example.com/p.pdf?a=1&b=2' }]);
  assert.match(html, /<a href="https:\/\/example\.com\/p\.pdf\?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">/);
});

test('a policy name, provider and notes show as text', () => {
  const html = loadInsurance([{ id: 1, name: XSS, type: 'Other', prov: XSS, notes: XSS, prem: 10, freq: XSS }]);
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

// ── Rendering: categories and transactions ──────────────────────
const LCATS = [
  { id: 'groc', name: 'Groceries', type: 'expense', subcats: ['Supermarket'] },
  { id: "x');alert(1);//", name: XSS, type: 'expense', color: '" onmouseover="alert(1)', subcats: [XSS, "a'b"] },
];

test('category options show a crafted category name as text', () => {
  const a = load(['js/icons.js', 'js/pages/categories.js'], { LCATS, TX: [] });
  const html = a.buildCatOptions('groc');
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /<option value="x&#39;\);alert\(1\);\/\/">&lt;img src=x onerror=alert\(1\)&gt;<\/option>/);
});

test('the categories page shows names as text and passes ids safely to its buttons', () => {
  const a = load(['js/icons.js', 'js/pages/categories.js'], { LCATS, TX: [] });
  a.run('renderIconPicker = function(){}; renderRulesList = function(){}; window._catFilter = "all";');
  a.run('renderCategories()');
  const html = a.els['cat-list'].innerHTML;
  assert.doesNotMatch(html, /<img/, 'no tag from a name');
  assert.doesNotMatch(html, /" onmouseover=/, 'a colour can\'t add an attribute');
  // Every onclick still hands the real id and subcategory to its function
  const calls = [];
  const sandbox = vm.createContext({
    deleteSubcat: (...x) => calls.push(['deleteSubcat', ...x]), promptAddSubcat: (...x) => calls.push(['promptAddSubcat', ...x]),
    renameCategory: (...x) => calls.push(['renameCategory', ...x]), deleteCategory: (...x) => calls.push(['deleteCategory', ...x]),
    alert: () => { throw new Error('alert ran'); },
  });
  for (const m of html.matchAll(/onclick="([^"]*)"/g)) vm.runInContext(decodeAttr(m[1]), sandbox);
  assert.deepEqual(calls.filter((c) => c[1] === LCATS[1].id).map((c) => c.slice(0, 3)), [
    ['deleteSubcat', LCATS[1].id, XSS], ['deleteSubcat', LCATS[1].id, "a'b"],
    ['promptAddSubcat', LCATS[1].id], ['renameCategory', LCATS[1].id], ['deleteCategory', LCATS[1].id],
  ]);
});

test('a transaction row shows a crafted description, name and category as text', () => {
  const a = load(['js/icons.js', 'js/app.js', 'js/pages/categories.js', 'js/pages/transactions.js'], {
    LCATS, TRANSFERS: [], USER_CONFIG: {},
    TX: [],
  });
  const t = { id: 5, date: '2026-11-03', type: 'expense', amount: 12.5, name: XSS, description: XSS, catId: LCATS[1].id, subcat: XSS, account: XSS };
  const tr = a.txMakeRow(t);
  assert.doesNotMatch(tr.innerHTML, /<img/);
  assert.equal((tr.innerHTML.match(/&lt;img src=x onerror=alert\(1\)&gt;/g) || []).length >= 4, true, 'name, description, category and subcategory all show as text');
  assert.match(tr.innerHTML, /onclick="delTx\(5\)"/);
});

test('a backup id can\'t add code to the transaction delete button', () => {
  const a = load(['js/icons.js', 'js/app.js', 'js/pages/categories.js', 'js/pages/transactions.js'], { LCATS, TRANSFERS: [], USER_CONFIG: {}, TX: [] });
  const tr = a.txMakeRow({ id: '1);alert(1);//', date: '2026-11-03', type: 'expense', amount: 1, catId: 'groc' });
  assert.doesNotMatch(tr.innerHTML, /alert\(1\)\)/);
  assert.match(tr.innerHTML, /onclick="delTx\(NaN\)"/);
});

test('toast() shows a message as text', () => {
  const a = load(['js/icons.js', 'js/app.js']);
  a.toast('Account deleted — ' + XSS);
  const html = a.els.toast.innerHTML;
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /<span>Account deleted — &lt;img src=x onerror=alert\(1\)&gt;<\/span>/);
});
