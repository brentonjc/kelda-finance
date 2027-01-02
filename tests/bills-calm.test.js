// The calm Bills page: what's due in the next 30 days, Coming up, May have ended,
// Subscriptions, a bill's sheet (actual payments, paid or missed, amount changes, mark as
// ended / keep active), and what bills cost in a year against the year before, from
// actual payments. Every figure and name is made up.
process.env.TZ = 'Australia/Sydney';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const plain = (x) => JSON.parse(JSON.stringify(x));

function loadBills(state = {}, init = {}, at = [2027, 0, 2, 12]) {
  const store = Object.assign({}, init);
  class FixedDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(...at); }
    static now() { return new Date(...at).getTime(); }
  }
  const els = {};
  const page = { 'bills-calm': true, 'bills-classic': true };
  const mk = (id) => ({ id, innerHTML: '', hidden: false, className: '' });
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
      body: { appendChild(el) { if (el.id) els[el.id] = el; } },
      createElement: () => {
        const el = { id: '', innerHTML: '', className: '', attrs: {} };
        el.setAttribute = (k, v) => { el.attrs[k] = v; };
        el.addEventListener = () => {};
        el.showModal = () => { el.open = true; };
        el.close = () => { delete els[el.id]; };
        el.remove = () => { delete els[el.id]; };
        return el;
      },
      addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
      getElementById: (id) => els[id] || (page[id] ? (els[id] = mk(id)) : null),
    },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    toast: () => {}, go: () => {},
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  run('js/storage.js');
  run('js/app.js');
  Object.assign(ctx, plain(Object.assign({
    TX: [], TRANSFERS: [], LBUDGETS: {}, CT: {}, CT_DATES: {}, BILLS: [], BILLS_DISMISSED: [], BILL_ALIASES: {},
    GOALS: [], activeProfile: 'joint', LCATS: [{ id: 'util', name: 'Utilities', type: 'expense' }],
  }, state)));
  run('js/core.js');
  run('js/pages/bills-calm.js');
  run('js/pages/bills.js');
  ctx.toast = () => {};
  ctx.txAcctKey = (t) => t.account || '';
  ctx.txAcctLabelFor = (k) => ({ everyday: 'Everyday account' }[k] || k);
  ctx.els = els;
  ctx.store = store;
  ctx.html = () => els['bills-calm'].innerHTML;
  ctx.sheet = () => (els['blc-sheet'] || {}).innerHTML || '';
  return ctx;
}
// Keep detection out of the way, so each test sees only the bills it set up
function quiet(a) { a.renderBills = () => a.blcRender(); return a; }

function monthly(name, from, n, amount, extra) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1 + i, Number(from.slice(8, 10)));
    const ds = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    out.push(Object.assign({ id: name + ds, date: ds, type: 'expense', amount: typeof amount === 'function' ? amount(ds) : amount, name }, extra || {}));
  }
  return out;
}
const TX = [].concat(
  monthly('Streamflix', '2025-01-10', 24, (ds) => (ds < '2026-01-01' ? 18.99 : 22.99)),
  monthly('Power Co', '2026-10-20', 2, 150, { account: 'everyday' }),      // nothing on 20 Dec
  monthly('Gym Co', '2025-09-03', 12, 60),                                 // last on 3 Aug 2026
);
const BILLS = [
  { id: 'sf', displayName: 'Streamflix', merchantKey: 'streamflix', status: 'confirmed', source: 'detected', billType: 'subscription', frequency: 'monthly', amount: 22.99, nextDueDate: '2027-01-10', lastSeenDate: '2026-12-10' },
  { id: 'pw', displayName: 'Power Co', merchantKey: 'power co', status: 'confirmed', source: 'detected', billType: 'bill', frequency: 'monthly', amount: 150, nextDueDate: '2027-01-20', lastSeenDate: '2026-11-20' },
  { id: 'ins', displayName: 'Car <b>insurance</b>', merchantKey: 'car insurance', status: 'confirmed', source: 'manual', billType: 'bill', frequency: 'annual', amount: 1200, nextDueDate: '2027-06-01', lastSeenDate: '' },
  { id: 'gym', displayName: 'Gym Co', merchantKey: 'gym co', status: 'confirmed', source: 'detected', billType: 'subscription', frequency: 'monthly', amount: 60, nextDueDate: '2026-09-03', lastSeenDate: '2026-08-03' },
  { id: 'ph', displayName: 'Old phone plan', merchantKey: 'old phone', status: 'confirmed', source: 'detected', billType: 'bill', frequency: 'monthly', amount: 45, nextDueDate: '2026-10-05', lastSeenDate: '2026-09-05', endedAt: '2026-10-01' },
  { id: 'new', displayName: 'Water', merchantKey: 'water', status: 'pending_review', source: 'detected', billType: 'bill', frequency: 'quarterly', amount: 210, nextDueDate: '2027-02-01', confidence: 0.8 },
];

test('Bills leads with what is due in the next 30 days, leaving out bills that may have ended', () => {
  const a = quiet(loadBills({ TX, BILLS }));
  assert.equal(a.blcRender(), true);
  const h = a.html();
  assert.match(h, /<h1>Bills<\/h1>/);
  assert.match(h, /Due in the next 30 days/);
  assert.match(h, /\$173<\/span>/);                                 // 22.99 + 150; the gym isn't counted
  assert.match(h, /2 bills · <span class="kf-amt">\$3,276<\/span> a year in total/);  // 275.88 + 1,800 + 1,200
  assert.equal(a.els['bills-classic'].hidden, true);
  assert.match(h, /1 bill to check/);
});

test('Coming up lists each active bill soonest first, with one short detail', () => {
  const a = quiet(loadBills({ TX, BILLS }));
  a.blcRender();
  const h = a.html();
  const order = ['Streamflix', 'Power Co', 'Car &lt;b&gt;insurance&lt;/b&gt;'].map((n) => h.indexOf('<span class="t">' + n));
  assert.ok(order.every((i) => i > 0) && order[0] < order[1] && order[1] < order[2]);
  assert.match(h, /Streamflix<\/span><span class="d">Up 21% on last year/);
  assert.match(h, /Power Co<\/span><span class="d c-warn">No payment seen for 20 Dec 2026/);
  assert.match(h, /insurance&lt;\/b&gt;<\/span><span class="d">Yearly/);
  assert.doesNotMatch(h, /<b>insurance/);
  assert.match(h, /Jan<b>10<\/b>/);
});

test('Coming up shows five, then the rest behind Show more', () => {
  const many = Array.from({ length: 7 }, (_, i) => ({ id: 'b' + i, displayName: 'Bill ' + i, merchantKey: 'bill ' + i, status: 'confirmed', source: 'manual', frequency: 'monthly', amount: 10, nextDueDate: '2027-01-' + String(10 + i), lastSeenDate: '' }));
  const a = quiet(loadBills({ BILLS: many }));
  a.blcRender();
  assert.doesNotMatch(a.html(), /Bill 5/);
  assert.match(a.html(), /Show 2 more/);
  a.blcShowAll(true);
  assert.match(a.html(), /Bill 6/);
  assert.match(a.html(), /Show fewer/);
});

test('bills that may have ended are listed with their last charge, and subscriptions are counted', () => {
  const a = quiet(loadBills({ TX, BILLS }));
  a.blcRender();
  const h = a.html();
  assert.match(h, /Gym Co<\/span><span class="d">Last charged 3 Aug 2026<\/span><\/span><span class="r bl-c-act">Review/);
  assert.match(h, /Subscriptions<\/span><span class="d">1 · <span class="kf-amt">\$276<\/span> a year/);   // the gym isn't active
  assert.match(h, /1 bill you marked as ended/);
  assert.doesNotMatch(h, /Old phone plan/);
});

test("a bill's sheet shows actual payments by year, paid or missed, and the account", () => {
  const a = quiet(loadBills({ TX, BILLS }));
  a.blcOpenBill('pw');
  const s = a.sheet();
  assert.match(s, /2026<\/span><span class="d">2 payments<\/span><\/span><span class="r num"><span class="kf-amt">\$300\.00/);
  assert.match(s, /20 Dec 2026<\/span><\/span><span class="r c-bad">No payment seen/);
  assert.match(s, /20 Nov 2026<\/span><\/span><span class="r c-ok">Paid/);
  assert.doesNotMatch(s, /20 Sep 2026/);                            // before the first charge Kelda can see
  assert.match(s, /Paid from Everyday account/);
  a.blcOpenBill('sf');
  assert.match(a.sheet(), /Amount changes/);
  assert.match(a.sheet(), /\$18\.99<\/span> to <span class="kf-amt">\$22\.99<\/span><\/span><\/span><span class="r">Up 21%/);
});

test('mark as ended and keep active use the saved ended state', () => {
  const a = quiet(loadBills({ TX, BILLS }));
  a.blcOpenBill('gym');
  assert.match(a.sheet(), /Mark as ended/);
  assert.match(a.sheet(), /Keep it active/);
  a.blcSetEnded('gym', false);
  const gym = a.BILLS.find((b) => b.id === 'gym');
  assert.equal(gym.keepActive, true);
  assert.equal(gym.nextDueDate, '2027-01-03');                      // moved on to its next date
  a.blcRender();
  assert.doesNotMatch(a.html(), /May have ended/);
  assert.match(a.html(), /\$233<\/span>/);                          // 172.99 + 60
  a.blcSetEnded('gym', true);
  assert.equal(a.BILLS.find((b) => b.id === 'gym').endedAt, '2027-01-02');
  assert.match(a.html(), /2 bills you marked as ended/);
  assert.match(a.html(), /\$173<\/span>/);
  assert.ok(JSON.parse(a.store.cff_bills).some((b) => b.id === 'gym' && b.endedAt));
});

test('what bills cost last year against the year before comes from actual payments', () => {
  const a = quiet(loadBills({ TX, BILLS }));
  const R = a.blcYoyRows(a.blcYoyPeriod());
  assert.equal(Math.round(R.now * 100) / 100, 1055.88);              // 275.88 + 300 + 480 (the gym was paid)
  assert.equal(Math.round(R.was * 100) / 100, 467.88);               // 227.88 + 240
  assert.equal(R.rows.find((r) => r.b.id === 'ins'), undefined);     // never paid, so not a projection
  a.blcOpenYoy();
  const s = a.sheet();
  assert.match(s, /What bills cost in 2026 against 2025/);
  assert.match(s, /Up <span class="kf-amt">\$588<\/span> \(126%\) on 2025/);
  assert.match(s, /Power Co<\/span><span class="d">Nothing in 2025/);
});

test('a year still under way is compared with the same months a year earlier', () => {
  const a = quiet(loadBills({ TX: TX.concat([{ id: 'x', date: '2027-01-01', type: 'expense', amount: 23, name: 'Streamflix' }]), BILLS }));
  a.blcOpenYoy(2027);
  const R = a.blcYoyRows(a.blcYoyPeriod());
  const sf = R.rows.find((r) => r.b.id === 'sf');
  assert.equal(sf.now, 23);
  assert.equal(sf.was, 22.99);                                       // January 2026 only
  assert.match(R.prevLabel, /2026 to the same month/);
});

test('renderBills draws the calm page, and the classic page stays one tap away', () => {
  const a = loadBills({ BILLS: [BILLS[2]] });
  a.renderBills();
  assert.match(a.html(), /Car &lt;b&gt;insurance/);
  assert.equal(a.els['bills-calm'].hidden, false);
  quiet(a);
  a.blcClassic(true);
  assert.equal(a.blcUsesClassic(), true);
  assert.equal(a.els['bills-calm'].hidden, true);
  assert.equal(a.els['bills-classic'].hidden, false);
  assert.match(a.store.cff_bills_calm_pref, /"classic":true/);
});

test('with no bills the page says how they get there', () => {
  const a = quiet(loadBills());
  a.blcRender();
  assert.match(a.html(), /No bills yet/);
  assert.match(a.html(), /blOpenAddModal\(\)/);
});

test('bill dates step in local time', () => {
  const a = loadBills();
  assert.equal(a.blAddDays('2027-01-02', 1), '2027-01-03');
  assert.equal(a.blAddDays('2027-01-02', 7), '2027-01-09');
  assert.equal(a.blAddMonths('2027-01-15', 1), '2027-02-15');
  assert.equal(a.blMondayOf('2027-01-06'), '2027-01-04');
});
