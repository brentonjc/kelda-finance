// The calm Goals page: each goal as a row with a bar, a plan-by-now marker and a plain
// status; a sheet per goal with plan, pace, amount needed and the linked balance's date;
// an Add sheet that saves through addGoalFromPage; and the classic view a tap away.
// Today is fixed at 2 Jul 2026. Every goal, account and amount here is made up.
process.env.TZ = 'Australia/Sydney';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const plain = (x) => JSON.parse(JSON.stringify(x));

function fakeEl(id) {
  return {
    id, innerHTML: '', hidden: false, className: '', value: '', disabled: false, attrs: {},
    setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() {}, focus() {},
    showModal() { this.open = true; }, close() { this.open = false; this.removed = true; },
    remove() { this.removed = true; }, querySelectorAll: () => [],
  };
}

function loadGoalsCalm({ goals = [], ct = {}, ctDates = {} } = {}, init = {}, at = [2026, 6, 2, 12]) {
  const store = Object.assign({}, init);
  class FixedDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(...at); }
    static now() { return new Date(...at).getTime(); }
  }
  const els = {};
  const sheets = [];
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
      body: { appendChild(d) { els[d.id] = d; sheets.push(d); } },
      createElement: () => fakeEl(''),
      addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
      getElementById: (id) => {
        if (id in els && !els[id].removed) return els[id];
        if (id === 'gl-sheet') return null;
        return (els[id] = fakeEl(id));
      },
    },
    toast: () => {}, go: () => {}, confirm: () => true, showUndoToast: () => {},
    ICON: (k) => `<i class="ti ti-${k}"></i>`,
    iconTag: (k) => `<i class="ti ti-${k}"></i>`,
    ICON_PICKER_SET: ['target'],
    getAccountName: (id) => ({ sav1: 'Holiday Saver' }[id] || id),
    activeTX: () => [],
    ctAllMonths: () => [...new Set(Object.values(ct).flatMap((m) => Object.keys(m)))].sort(),
    ctBalanceAt: (id, mo) => {
      const v = (ct[id] || {})[mo];
      return v == null ? { value: 0, carried: false, month: null } : { value: Number(v), carried: false, month: mo };
    },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  run('js/storage.js');
  run('js/app.js');
  Object.assign(ctx, plain({ TX: [], TRANSFERS: [], LBUDGETS: {}, BILLS: [], ACCOUNTS: [{ id: 'sav1' }], activeProfile: 'joint', LCATS: [] }));
  ctx.CT = ct; ctx.CT_DATES = ctDates; ctx.GOALS = goals;
  run('js/core.js');
  run('js/goals-calc.js');
  run('js/pages/goals-calm.js');
  run('js/pages/goals.js');
  // app.js has the real ones; these fakes stand in for the browser-only parts
  Object.assign(ctx, { toast: () => {}, showUndoToast: () => {}, getAccountName: (id) => ({ sav1: 'Holiday Saver' }[id] || id) });
  ctx.els = els;
  ctx.val = (id, v) => { ctx.document.getElementById(id).value = v; };
  ctx.sheets = sheets;
  ctx.store = store;
  ctx.html = () => els['goals-calm'].innerHTML;
  ctx.sheet = () => els['gl-sheet'] && !els['gl-sheet'].removed ? els['gl-sheet'].innerHTML : '';
  return ctx;
}

const monthly = (amt, months) => months.map((m, i) => ({ id: 'c' + i + amt, date: m + '-05', amount: amt, person: 'joint' }));
const H1 = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06'];
const base = (over) => Object.assign({ schemaVersion: 2, icon: 'target', type: 'save', owner: 'joint', targetDate: '', createdAt: '2026-01-01',
  source: { kind: 'manual' }, contributions: [], status: 'active', milestonesHit: [], cycle: 1 }, over);

const BEHIND = base({ id: 'g_a', name: 'Car <fund>', target: 12000, targetDate: '2027-01-01', contributions: monthly(500, H1) });
const DONE = base({ id: 'g_b', name: 'Laptop', target: 1000, contributions: [{ id: 'o', date: '2026-01-01', amount: 1000, person: 'joint', note: 'opening balance' }] });
const UNDATED = base({ id: 'g_c', name: 'Rainy day', target: 5000, contributions: monthly(200, H1) });
const LINKED = base({ id: 'g_d', name: 'Holiday', target: 10000, targetDate: '2027-07-01', startAmount: 4000, startDate: '2026-01-01',
  source: { kind: 'account', accountId: 'sav1' } });
const CT = { sav1: { '2026-05': 5000, '2026-06': 6000 } };
const CT_DATES = { sav1: { '2026-06': '2026-06-28' } };
const all = () => plain([BEHIND, DONE, UNDATED, LINKED]);

test('plan by now is a straight line from the start to the target', () => {
  const a = loadGoalsCalm();
  const ctx = { today: '2026-07-02' };
  // No start saved: the created date and $0. 182 of 365 days gone.
  assert.equal(Math.round(a.goalPlanByNow(plain(BEHIND), ctx) * 100) / 100, 5983.56);
  // With a starting amount: 4,000 + 6,000 × 182/546
  assert.equal(Math.round(a.goalPlanByNow(plain(LINKED), ctx)), 6000);
  // Before the start it's the starting amount; after the target date it's the target
  assert.equal(a.goalPlanByNow(plain(LINKED), { today: '2025-12-01' }), 4000);
  assert.equal(a.goalPlanByNow(plain(LINKED), { today: '2027-08-01' }), 10000);
  assert.equal(a.goalPlanByNow(plain(UNDATED), ctx), null);
});

test('status says on track, behind or ahead by the gap to the plan', () => {
  const a = loadGoalsCalm({ ct: CT, ctDates: CT_DATES });
  const ctx = a.goalCtx();
  const behind = a.goalPlanStatus(plain(BEHIND), ctx);
  assert.equal(behind.state, 'behind');
  assert.equal(Math.round(-behind.gap), 2984);
  assert.equal(a.goalPlanStatus(plain(LINKED), ctx).state, 'on-track');
  const ahead = base({ target: 12000, targetDate: '2027-01-01', contributions: monthly(1400, H1) });
  assert.equal(a.goalPlanStatus(ahead, ctx).state, 'ahead');
  assert.equal(a.goalPlanStatus(plain(DONE), ctx).state, 'achieved');
  assert.equal(a.goalPlanStatus(plain(UNDATED), ctx).state, 'no-date');
  assert.equal(a.GOAL_PACE_MONTHS, 6);   // the longer pace window is in place
});

test('the page leads with a row per goal: bar, plan marker and a plain status', () => {
  const a = loadGoalsCalm({ goals: all(), ct: CT, ctDates: CT_DATES });
  a.renderGoalsPage();
  const h = a.html();
  assert.equal(a.els['goals-calm'].hidden, false);
  assert.equal(a.els['goals-classic'].hidden, true);
  assert.match(h, /<h1>Goals<\/h1>/);
  assert.match(h, /onclick="glOpenAdd\(\)">Add</);
  assert.match(h, /Car &lt;fund&gt;/);
  assert.doesNotMatch(h, /<fund>/);
  assert.match(h, /<span class="c-warn">Behind by <span class="kf-amt">\$2,984<\/span><\/span> · by Jan 2027/);
  assert.match(h, /<b style="left:49\.9%"><\/b>/);             // 5,983.56 of 12,000
  assert.match(h, /style="width:25\.0%"/);                      // 3,000 of 12,000
  assert.match(h, /<span class="c-ok">Done<\/span>/);
  assert.match(h, /At this pace, done around Feb 2028/);       // undated: no on-track claim
  assert.match(h, /<span class="c-ok">On track<\/span> · by July 2027/);
  assert.doesNotMatch(h, /Total Saved|Total Target|Add New Goal/);
  assert.match(h, /glClassic\(true\)">Use the classic view</);
  assert.equal(a.els['goals-content'].innerHTML, '');           // the classic form isn't drawn behind it
});

test('a goal\u2019s sheet has plan, pace, amount needed and the linked balance date', () => {
  const a = loadGoalsCalm({ goals: all(), ct: CT, ctDates: CT_DATES });
  a.glOpen('g_a');
  let s = a.sheet();
  assert.match(s, /Plan by now/);
  assert.match(s, /No starting amount is saved, so it starts from \$0/);
  assert.match(s, /At this pace.*About <span class="kf-amt">\$500<\/span> a month over the last 6 months\. That’s 12 months after your target date.*Jan 2028/);
  assert.match(s, /Needed.*\(6 months left\).*<span class="kf-amt">\$1,500<\/span>/);
  assert.match(s, /glOpenEdit\('g_a'\)">Edit/);
  assert.match(s, /glDelete\('g_a'\)">Delete/);
  a.glOpen('g_d');
  s = a.sheet();
  assert.match(s, /Linked account<\/span><span class="d">Holiday Saver · <span class="goal-asof">as of 28 June<\/span>/);
  assert.match(s, /<span class="r num"><span class="kf-amt">\$6,000<\/span><\/span>/);
  assert.match(s, /from <span class="kf-amt">\$4,000<\/span> on 1 Jan 2026/);
  assert.doesNotMatch(s, /No starting amount is saved/);
});

test('Add saves through addGoalFromPage, with a starting amount and at most 8 icons', () => {
  const a = loadGoalsCalm({ goals: [] });
  a.renderGoalsPage();
  assert.match(a.html(), /No goals yet/);
  a.glOpenAdd();
  const s = a.sheet();
  assert.ok((s.match(/aria-pressed=/g) || []).length <= 8);
  assert.match(s, /id="g-start"/);
  a.val('g-name', 'Emergency fund');
  a.val('g-target', '6000');
  a.val('g-date', '2027-07-01');
  a.val('g-start', '1500');
  a._glNewIcon('shield-check');
  a.glSaveNew();
  const saved = JSON.parse(a.store.cff_goals);
  assert.equal(saved.length, 1);
  const g = saved[0];
  assert.equal(g.schemaVersion, 2);
  assert.equal(g.name, 'Emergency fund');
  assert.equal(g.icon, 'shield-check');
  assert.equal(g.target, 6000);
  assert.equal(g.startAmount, 1500);
  assert.equal(g.startDate, '2026-07-02');
  assert.equal(g.contributions.length, 1);
  assert.equal(g.contributions[0].note, 'opening balance');     // counts as saved, never as pace
  assert.equal(a.sheet(), '');                                   // the sheet closed
  assert.match(a.html(), /Emergency fund/);
});

test('a linked goal added with no starting amount starts from the account balance', () => {
  const a = loadGoalsCalm({ goals: [], ct: CT, ctDates: CT_DATES });
  a.glOpenAdd();
  a.val('g-name', 'Trip');
  a.val('g-target', '9000');
  a.val('g-account', 'sav1');
  a.glSaveNew();
  const g = JSON.parse(a.store.cff_goals)[0];
  assert.equal(g.startAmount, 6000);
  assert.deepEqual(g.contributions, []);                         // the balance is the amount saved
});

test('edit sets or clears the plan start, through saveGoalEdit', () => {
  const a = loadGoalsCalm({ goals: all(), ct: CT, ctDates: CT_DATES });
  a.glOpenEdit('g_a');
  assert.match(a.sheet(), /id="ge-name-0" type="text" value="Car &lt;fund&gt;"/);
  a.val('ge-name-0', 'Car fund');
  a.val('ge-target-0', '12000');
  a.val('ge-current-0', '3000');
  a.val('ge-date-0', '2027-01-01');
  a.val('ge-icon-0', 'car');
  a.val('ge-start-0', '3000');
  a.val('ge-startdate-0', '2026-07-01');
  a.glSaveEdit('g_a');
  let g = JSON.parse(a.store.cff_goals)[0];
  assert.equal(g.name, 'Car fund');
  assert.equal(g.icon, 'car');
  assert.equal(g.startAmount, 3000);
  assert.equal(g.startDate, '2026-07-01');
  assert.equal(a.goalPlanStatus(g, a.goalCtx()).state, 'on-track');
  a.glOpenEdit('g_a');
  a.val('ge-start-0', '');
  a.glSaveEdit('g_a');
  g = JSON.parse(a.store.cff_goals)[0];
  assert.equal('startAmount' in g, false);
  assert.equal('startDate' in g, false);
});

test('delete keeps its confirm, and a no leaves the goal', () => {
  const a = loadGoalsCalm({ goals: all() });
  a.confirm = () => false;
  a.glOpen('g_b');
  a.glDelete('g_b');
  assert.equal(a.GOALS.length, 4);
  assert.notEqual(a.sheet(), '');
  a.confirm = () => true;
  a.glDelete('g_b');
  assert.equal(a.GOALS.length, 3);
  assert.equal(a.sheet(), '');
});

test('an old v1 goal with no start fields still shows a status', () => {
  const a = loadGoalsCalm();
  a.GOALS = a.goalsMigrateV2([{ id: 7, name: 'Old', targetAmount: 2000, currentAmount: 500, targetDate: '2026-12-31', createdAt: '2026-01-01' }], '2026-07-02').goals;
  a.renderGoalsPage();
  assert.match(a.html(), /Old/);
  assert.match(a.html(), /Behind by|On track|Ahead by/);
});

test('amounts blur with Home\u2019s Hide amounts, and the classic view is a tap away', () => {
  const a = loadGoalsCalm({ goals: all() });
  a.hmPref = () => ({ hide: true });
  a.renderGoalsPage();
  assert.match(a.els['goals-calm'].className, /kf-hide/);
  a.glClassic(true);
  assert.equal(a.glUsesClassic(), true);
  assert.equal(JSON.parse(a.store.cff_goals_pref).classic, true);
  assert.equal(a.els['goals-calm'].hidden, true);
  assert.equal(a.els['goals-classic'].hidden, false);
  assert.match(a.els['goals-content'].innerHTML, /Add New Goal/);
  a.glClassic(false);
  assert.equal(a.els['goals-calm'].hidden, false);
});

test('a stored icon is quoted safely in the edit sheet', () => {
  const a = loadGoalsCalm({ goals: [base({ id: 'g_x', name: 'X', target: 100, icon: "x');alert(1);('" })] });
  a.glOpenEdit('g_x');
  assert.doesNotMatch(a.sheet(), /'x'\);alert/);
  assert.match(a.sheet(), /_goalPickIcon\(0,'x\\&#39;\);alert\(1\);\(\\&#39;'\)/);
});

test('Home judges goals by the same plan line as the Goals page', () => {
  const a = loadGoalsCalm({ goals: all(), ct: CT, ctDates: CT_DATES });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/pages/home.js'), 'utf8'), a, { filename: 'js/pages/home.js' });
  const h = a.hmTileGoals();
  const page = (g) => a.goalPlanStatus(plain(g), a.goalCtx()).state;
  const want = [BEHIND, DONE, UNDATED, LINKED].filter((g) => ['achieved', 'ahead', 'on-track'].includes(page(g))).length;
  assert.match(h, new RegExp(want + ' of 4 on track'));
  assert.equal(page(LINKED), 'on-track');
  assert.match(h, /Holiday<\/span><span class="d">On track/);
  assert.match(h, /Car &lt;fund&gt;<\/span><span class="d c-warn">Behind by/);
});
