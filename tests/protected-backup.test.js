// Password-protected backups: the file is encrypted with a key made from the password,
// the right password restores it, a wrong one doesn't, and older plain backups still work.
// Run: node --test "tests/**/*.test.js". Every figure is made up.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

function loadExport(init = {}) {
  const store = Object.assign({}, init);
  const ctx = {
    console, crypto: globalThis.crypto, TextEncoder, TextDecoder, btoa, atob,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
      key: (i) => Object.keys(store)[i] ?? null,
      get length() { return Object.keys(store).length; },
    },
    document: { addEventListener() {}, getElementById: () => null, querySelector: () => null },
    toast: () => {},
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  run('js/storage.js');
  run('js/pages/export.js');
  ctx.store = store;
  return ctx;
}

const PAYLOAD = { _app: 'Test household', _version: 3, _exported: '2027-01-02T00:00:00.000Z',
  transactions: [{ id: 1, date: '2026-05-10', type: 'expense', amount: 123.45, desc: 'Café “Ünïcode” <b>' }],
  storage: { cff_budgets_v2: '{"groc":{"annual":1200}}' } };

test('a protected backup hides every figure and the household name', async () => {
  const a = loadExport();
  const env = await a.kfEncryptBackup(PAYLOAD, 'correct horse battery');
  const text = JSON.stringify(env);
  assert.equal(env._format, 'kelda-protected-backup');
  assert.equal(env.kdf.name, 'PBKDF2');
  assert.ok(env.kdf.iterations >= 600000);
  assert.doesNotMatch(text, /Test household|123\.45|groc|Café/);
  assert.equal(a.kfIsProtectedBackup(env), true);
  assert.equal(a.kfIsProtectedBackup(PAYLOAD), false);
});

test('the right password opens it exactly as it was', async () => {
  const a = loadExport();
  const env = await a.kfEncryptBackup(PAYLOAD, 'correct horse battery');
  const back = await a.kfDecryptBackup(JSON.parse(JSON.stringify(env)), 'correct horse battery');
  assert.deepEqual(JSON.parse(JSON.stringify(back)), PAYLOAD);
});

test('a wrong password, or a damaged file, does not open it', async () => {
  const a = loadExport();
  const env = await a.kfEncryptBackup(PAYLOAD, 'correct horse battery');
  await assert.rejects(a.kfDecryptBackup(env, 'Correct horse battery'), (e) => e.code === 'wrong-password');
  const damaged = Object.assign({}, env, { data: env.data.slice(0, -8) + 'AAAAAAA=' });
  await assert.rejects(a.kfDecryptBackup(damaged, 'correct horse battery'), (e) => e.code === 'wrong-password');
});

test('each backup gets its own salt and nonce', async () => {
  const a = loadExport();
  const one = await a.kfEncryptBackup(PAYLOAD, 'same password here');
  const two = await a.kfEncryptBackup(PAYLOAD, 'same password here');
  assert.notEqual(one.kdf.salt, two.kdf.salt);
  assert.notEqual(one.cipher.iv, two.cipher.iv);
  assert.notEqual(one.data, two.data);
});

test('a file claiming odd key settings is refused', async () => {
  const a = loadExport();
  const env = await a.kfEncryptBackup(PAYLOAD, 'correct horse battery');
  await assert.rejects(a.kfDecryptBackup(Object.assign({}, env, { kdf: Object.assign({}, env.kdf, { iterations: 1 }) }), 'correct horse battery'));
});

test('an older plain backup still restores through the same path', () => {
  const a = loadExport();
  a.confirm = () => true;
  a.location = { reload() { a.reloaded = true; } };
  const msgs = [];
  a.kfRestoreParsed(PAYLOAD, (t) => msgs.push(t), {});
  assert.equal(a.reloaded, true);
  assert.equal(a.store.cff_budgets_v2, '{"groc":{"annual":1200}}');
  assert.match(a.store.kf_restore_toast, /Restored backup/);
});
