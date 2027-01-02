// The service worker keeps an installed Kelda opening when the host serves something that
// isn't Kelda: an error, or a "Site not available" page when the hosting allowance runs out.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function res(status, body, type) {
  return {
    status, body,
    headers: { get: (h) => (h.toLowerCase() === 'content-type' ? type : null) },
    clone() { return res(status, body, type); },
    text() { return Promise.resolve(body); },
  };
}

function loadSW(network) {
  const store = new Map();
  const handlers = {};
  const cache = { put: (req, r) => { store.set(typeof req === 'string' ? req : req.url, r); return Promise.resolve(); }, addAll: () => Promise.resolve() };
  const ctx = {
    URL, console,
    location: { origin: 'https://kelda.example' },
    self: { addEventListener: (n, f) => { handlers[n] = f; }, skipWaiting() {}, clients: { claim() {} } },
    caches: {
      open: () => Promise.resolve(cache),
      keys: () => Promise.resolve([]),
      delete: () => Promise.resolve(true),
      match: (req) => Promise.resolve(store.get(typeof req === 'string' ? new URL(req, 'https://kelda.example/').href : req.url)),
    },
    fetch: () => network(),
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8'), ctx);
  const get = (url, mode) => new Promise((resolve) => {
    handlers.fetch({ request: { method: 'GET', url, mode: mode || 'no-cors' }, respondWith: (p) => resolve(p) });
  });
  return { store, get };
}

const KELDA = '<!DOCTYPE html><meta name="kelda-app" content="1"/><title>Kelda</title>';
const PAUSED = '<!DOCTYPE html><title>Site not available</title>';
const IDX = 'https://kelda.example/index.html';

test('a paused-site page is never used or cached in place of Kelda', async () => {
  const sw = loadSW(() => Promise.resolve(res(200, PAUSED, 'text/html')));
  sw.store.set(IDX, res(200, KELDA, 'text/html'));
  const r = await sw.get('https://kelda.example/', 'navigate');
  assert.equal(r.body, KELDA);
  assert.equal(sw.store.get(IDX).body, KELDA);
  assert.equal(sw.store.get('https://kelda.example/'), undefined);
});

test('a server error falls back to the saved copy', async () => {
  const sw = loadSW(() => Promise.resolve(res(503, 'busy', 'text/plain')));
  sw.store.set('https://kelda.example/js/app.js', res(200, 'app', 'text/javascript'));
  const r = await sw.get('https://kelda.example/js/app.js');
  assert.equal(r.body, 'app');
});

test('the real Kelda page is used and refreshes the saved copy', async () => {
  const fresh = KELDA + '<!-- new -->';
  const sw = loadSW(() => Promise.resolve(res(200, fresh, 'text/html')));
  sw.store.set(IDX, res(200, KELDA, 'text/html'));
  const r = await sw.get(IDX, 'navigate');
  assert.equal(r.body, fresh);
  await new Promise((r2) => setTimeout(r2, 0));
  assert.equal(sw.store.get(IDX).body, fresh);
});

test('offline still opens the saved copy', async () => {
  const sw = loadSW(() => Promise.reject(new Error('offline')));
  sw.store.set(IDX, res(200, KELDA, 'text/html'));
  const r = await sw.get('https://kelda.example/some/route', 'navigate');
  assert.equal(r.body, KELDA);
});
