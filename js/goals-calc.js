// ══════════════════════════════════════════════════════════════
// GOALS — record shape, migration and maths (pure)
// ══════════════════════════════════════════════════════════════
// Nothing here reads globals. Callers pass a context:
//   { today: 'YYYY-MM-DD',
//     balanceOf(acctId)      → latest Cash Tracker balance, or null when none,
//     balanceHistory(acctId) → [{ month:'YYYY-MM', value }] oldest first,
//     goals                  → every goal (bucket goals share their account),
//     fallbackRate           → monthly $ for a goal with no contributions yet }
// Loaded before data.js so its migration can run at startup.

var GOAL_SCHEMA = 2;
var GOAL_MILESTONES = [25, 50, 75, 100];
// Contributions that move a balance onto the goal rather than save new money.
// They count toward the amount saved, never toward pace or streaks.
var GOAL_NON_PACE_NOTES = ['opening balance', 'carried over'];

// ── Dates ──────────────────────────────────────────────────────
function goalToday(d) {
  d = d || new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function goalAddMonths(ym, n) {
  var y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)) - 1 + n;
  y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
  return y + '-' + String(m + 1).padStart(2, '0');
}
// Whole months from ym a to ym b (b − a)
function goalMonthDiff(a, b) {
  return (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + (Number(b.slice(5, 7)) - Number(a.slice(5, 7)));
}

// ── Records ────────────────────────────────────────────────────
function _goalUid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}
function makeContribution(amount, opts) {
  opts = opts || {};
  var c = { id: 'c_' + _goalUid(), date: opts.date || goalToday(), amount: Math.round(Number(amount) * 100) / 100, person: opts.person || 'joint' };
  if (opts.note) c.note = opts.note;
  return c;
}
// Every goal is created through here, so nothing writes the old shape again
function makeGoal(f) {
  f = f || {};
  var today = f.createdAt || goalToday();
  return {
    id: f.id || 'g_' + _goalUid(),
    schemaVersion: GOAL_SCHEMA,
    name: f.name || 'Goal',
    icon: f.icon || 'target',
    type: f.type || 'save',
    owner: f.owner || 'joint',
    target: Number(f.target) || 0,
    targetDate: f.targetDate || '',
    createdAt: today,
    source: f.accountId ? { kind: 'account', accountId: f.accountId } : { kind: 'manual' },
    contributions: [],
    status: 'active',
    milestonesHit: [],
    cycle: 1
  };
}

function goalAccountId(g) {
  return g && g.source && (g.source.kind === 'account' || g.source.kind === 'bucket') ? g.source.accountId : '';
}

// ── Migration (v1 → v2) ────────────────────────────────────────
// Adds fields only; the old ones (targetAmount, currentAmount, saved, target,
// linkedAccount) stay for one release so a rollback still reads them.
// Idempotent: a v2 record is left alone. balanceOf(acctId) (optional) gives the
// latest Cash Tracker balance, which v1 showed for linked goals: it sets their
// milestones, and caps shared-account buckets at the balance, oldest goal first.
function goalsMigrateV2(list, today, balanceOf) {
  if (!Array.isArray(list)) return { goals: [], changed: false };
  today = today || goalToday();
  var bal = function(id) { var b = typeof balanceOf === 'function' ? balanceOf(id) : null; return b === undefined ? null : b; };
  var oldCurrent = function(g) { return Number(g.currentAmount) || Number(g.saved) || 0; };
  var users = {};
  list.forEach(function(g) {
    if (g && g.schemaVersion !== GOAL_SCHEMA && g.linkedAccount) (users[g.linkedAccount] = users[g.linkedAccount] || []).push(g);
  });
  var capped = new Map();
  Object.keys(users).forEach(function(id) {
    var left = bal(id);
    if (users[id].length < 2 || left === null) return;
    left = Math.max(0, left);
    users[id].slice().sort(function(a, b) { return String(a.createdAt || '') < String(b.createdAt || '') ? -1 : 1; }).forEach(function(g) {
      var amt = Math.min(oldCurrent(g), left);
      capped.set(g, amt);
      left -= amt;
    });
  });
  var changed = false;
  var goals = list.map(function(g) {
    if (!g || typeof g !== 'object' || g.schemaVersion === GOAL_SCHEMA) return g;
    changed = true;
    var n = Object.assign({}, g);
    if (typeof n.id === 'number' || (typeof n.id === 'string' && n.id.indexOf('g_') !== 0)) n.id = 'g_' + n.id;
    if (n.id === undefined || n.id === null || n.id === '') n.id = 'g_' + _goalUid();
    var target = Number(g.targetAmount) || Number(g.target) || 0;
    var current = capped.has(g) ? capped.get(g) : oldCurrent(g);
    var created = String(g.createdAt || today).slice(0, 10);
    n.schemaVersion = GOAL_SCHEMA;
    n.target = target;
    n.targetDate = g.targetDate || '';
    n.createdAt = created;
    n.icon = g.icon || 'target';
    n.type = g.type || 'save';
    n.owner = g.owner || 'joint';
    n.cycle = 1;
    if (g.linkedAccount) n.source = { kind: users[g.linkedAccount].length > 1 ? 'bucket' : 'account', accountId: g.linkedAccount };
    else n.source = { kind: 'manual' };
    // The old amount becomes an opening balance. For an account goal it only
    // shows while the account has no Cash Tracker balance.
    n.contributions = current > 0
      ? [{ id: 'c_' + n.id.slice(2) + '_open', date: created, amount: current, person: 'joint', note: 'opening balance' }]
      : [];
    // Milestones already passed are recorded, so none celebrate after the upgrade
    var shown = n.source.kind === 'account' && bal(g.linkedAccount) !== null ? Math.max(0, bal(g.linkedAccount)) : current;
    var pct = target > 0 ? Math.floor(shown / target * 100) : 0;
    n.milestonesHit = GOAL_MILESTONES.filter(function(m) { return pct >= m; });
    n.status = target > 0 && shown >= target ? 'achieved' : 'active';
    return n;
  });
  return { goals: goals, changed: changed };
}

// ── Contributions ──────────────────────────────────────────────
function _goalStoredSum(g) {
  return (g.contributions || []).reduce(function(s, c) { return s + (Number(c.amount) || 0); }, 0);
}
// Month-on-month balance changes of a dedicated account since the goal began.
// Worked out on every read, never stored, so editing a past Cash Tracker month
// or restoring a backup can't leave stale or duplicate entries.
function goalSyncContributions(g, ctx) {
  if (!g.source || g.source.kind !== 'account' || !ctx || typeof ctx.balanceHistory !== 'function') return [];
  var hist = ctx.balanceHistory(g.source.accountId) || [];
  if (!hist.length) return [];
  var startMo = String(g.createdAt || ctx.today).slice(0, 7);
  var prev = null;
  // Baseline = the last balance before the goal's first month
  hist.forEach(function(h) { if (h.month < startMo) prev = h.value; });
  var out = [];
  hist.forEach(function(h) {
    if (h.month < startMo) return;
    if (prev !== null && h.value !== prev) {
      out.push({ id: 'sync_' + h.month, date: h.month + '-01', amount: Math.round((h.value - prev) * 100) / 100, person: 'joint', note: 'balance sync', synthetic: true });
    }
    prev = h.value;
  });
  return out;
}
function goalContributions(g, ctx) {
  return (g.contributions || []).concat(goalSyncContributions(g, ctx));
}
function _goalPaceContribs(g, ctx) {
  return goalContributions(g, ctx).filter(function(c) { return GOAL_NON_PACE_NOTES.indexOf(c.note) === -1; });
}
// { 'YYYY-MM': net } of contributions that count toward pace
function _goalMonthlyNet(g, ctx) {
  var by = {};
  _goalPaceContribs(g, ctx).forEach(function(c) {
    var m = String(c.date).slice(0, 7);
    by[m] = (by[m] || 0) + (Number(c.amount) || 0);
  });
  return by;
}

// ── Amounts ────────────────────────────────────────────────────
function goalTarget(g) {
  return Number(g && g.target) || 0;
}
function _goalBalance(ctx, acctId) {
  return ctx && typeof ctx.balanceOf === 'function' ? ctx.balanceOf(acctId) : null;
}
function goalCurrent(g, ctx) {
  if (!g) return 0;
  var kind = g.source && g.source.kind;
  var v;
  if (kind === 'account') {
    var bal = _goalBalance(ctx, g.source.accountId);
    v = bal !== null && bal !== undefined ? bal : _goalStoredSum(g);
  } else if (kind === 'bucket') {
    v = _goalStoredSum(g);
    var acctBal = _goalBalance(ctx, g.source.accountId);
    if (acctBal !== null && acctBal !== undefined && v > 0) {
      // Buckets never add up to more than the account holds: scale them down together
      var all = ((ctx && ctx.goals) || [g]).filter(function(o) {
        return o.source && o.source.kind === 'bucket' && o.source.accountId === g.source.accountId;
      });
      if (all.indexOf(g) === -1) all.push(g);
      var total = all.reduce(function(s, o) { return s + Math.max(0, _goalStoredSum(o)); }, 0);
      if (total > acctBal) v = acctBal > 0 ? v * acctBal / total : 0;
    }
  } else {
    v = _goalStoredSum(g);
  }
  return Math.max(0, v);
}
// Whole percent, 0–100. 100 only once the target is met (99.6 stays 99)
function goalPct(g, ctx) {
  var t = goalTarget(g);
  if (t <= 0) return 0;
  var c = goalCurrent(g, ctx);
  if (c >= t) return 100;
  return Math.max(0, Math.min(99, Math.floor(c / t * 100)));
}

// Sum of goal progress, counting each account's balance at most once.
// Buckets are already split, so they add up, unless a dedicated-account goal
// on the same account counts the whole balance.
function goalsTotalCurrent(goals, ctx) {
  var whole = {};
  (goals || []).forEach(function(g) {
    if (g.source && g.source.kind === 'account' && _goalBalance(ctx, g.source.accountId) !== null) whole[g.source.accountId] = true;
  });
  var seen = {};
  return (goals || []).reduce(function(s, g) {
    var acct = goalAccountId(g);
    if (acct && whole[acct]) {
      if (seen[acct]) return s;
      seen[acct] = true;
      return s + Math.max(0, _goalBalance(ctx, acct));
    }
    return s + goalCurrent(g, ctx);
  }, 0);
}

// ── Pace and projections ───────────────────────────────────────
// Average monthly net contribution over the last 6 full months, or every full
// month since the goal began when it's younger, so one big or empty month
// doesn't swing the finish date. When those months net to nothing, this
// month's money so far joins them as one more month, so a contribution shows
// up in the finish date straight away without being taken as a monthly rate.
// A goal with no full month yet uses this month's money. A goal with nothing
// logged yet falls back to ctx.fallbackRate (its share of household savings).
var GOAL_PACE_MONTHS = 6;
function goalPace(g, ctx) {
  var nowMo = String(ctx.today).slice(0, 7);
  var byMonth = _goalMonthlyNet(g, ctx);
  var months = Object.keys(byMonth);
  if (!months.length) return Math.max(0, Number(ctx.fallbackRate) || 0);
  var age = goalMonthDiff(String(g.createdAt || ctx.today).slice(0, 7), nowMo);
  var span = Math.min(GOAL_PACE_MONTHS, age);
  var cur = byMonth[nowMo] || 0;
  if (span < 1) return Math.max(0, cur);
  var sum = 0;
  for (var i = 1; i <= span; i++) sum += byMonth[goalAddMonths(nowMo, -i)] || 0;
  if (sum <= 0 && cur > 0) return (sum + cur) / (span + 1);
  return sum / span;
}
// { perMonth, perFortnight } still needed to hit the target date, or null without one
function goalNeeded(g, ctx) {
  if (!g.targetDate) return null;
  var left = Math.max(1, goalMonthDiff(String(ctx.today).slice(0, 7), String(g.targetDate).slice(0, 7)));
  var perMonth = Math.max(0, goalTarget(g) - goalCurrent(g, ctx)) / left;
  return { perMonth: perMonth, perFortnight: perMonth * 12 / 26, monthsLeft: left };
}
// 'achieved' | 'ahead' | 'on-track' | 'behind' | 'no-date'
function goalStatus(g, ctx) {
  if (goalTarget(g) > 0 && goalPct(g, ctx) === 100) return 'achieved';
  var need = goalNeeded(g, ctx);
  if (!need) return 'no-date';
  if (need.perMonth <= 0) return 'ahead';
  var r = goalPace(g, ctx) / need.perMonth;
  return r >= 1.1 ? 'ahead' : r >= 0.9 ? 'on-track' : 'behind';
}
// Months to finish at the current pace; null when pace is 0 or less
function goalEta(g, ctx) {
  var rem = goalTarget(g) - goalCurrent(g, ctx);
  if (rem <= 0) return 0;
  var pace = goalPace(g, ctx);
  return pace > 0 ? Math.ceil(rem / pace) : null;
}
// Consecutive calendar months with net new money, ending this month or last.
// This month is still in progress, so an empty one doesn't break the run.
function goalStreak(g, ctx) {
  var byMonth = _goalMonthlyNet(g, ctx);
  var mo = String(ctx.today).slice(0, 7);
  if (!((byMonth[mo] || 0) > 0)) mo = goalAddMonths(mo, -1);
  var n = 0;
  while ((byMonth[mo] || 0) > 0) { n++; mo = goalAddMonths(mo, -1); }
  return n;
}

// True when goalPace is the household fallback, not the goal's own money
function goalPaceIsEstimate(g, ctx) {
  return !Object.keys(_goalMonthlyNet(g, ctx)).length;
}

// ── Plan by now ────────────────────────────────────────────────
// Where a dated goal should be today: a straight line from its starting amount
// on its start date to the target on the target date. Goals saved before
// startAmount/startDate existed (and any goal added without a starting amount)
// start from their created date and $0, so a goal that began with money
// already put aside can read as ahead until a starting amount is set.
var GOAL_PLAN_TOLERANCE = 0.02;   // within 2% of the target counts as on track
function _goalDayNum(ds) {
  ds = String(ds || '');
  var t = Date.UTC(Number(ds.slice(0, 4)), Number(ds.slice(5, 7)) - 1, Number(ds.slice(8, 10)) || 1);
  return isFinite(t) ? t / 86400000 : NaN;
}
function goalPlanStart(g) {
  var has = g && g.startAmount !== undefined && g.startAmount !== null && g.startAmount !== '' && isFinite(Number(g.startAmount));
  return {
    date: String((g && (g.startDate || g.createdAt)) || '').slice(0, 10),
    amount: has ? Math.max(0, Number(g.startAmount)) : 0,
    saved: !!has
  };
}
// The amount the plan line reaches today, or null without a target date
function goalPlanByNow(g, ctx) {
  var t = goalTarget(g);
  if (!g || !g.targetDate || t <= 0) return null;
  var s = goalPlanStart(g);
  var d0 = _goalDayNum(s.date || ctx.today), d1 = _goalDayNum(g.targetDate), dn = _goalDayNum(ctx.today);
  if (!isFinite(d1) || !isFinite(dn)) return null;
  if (!isFinite(d0)) d0 = dn;
  var start = Math.min(s.amount, t);
  if (dn >= d1 || d1 <= d0) return t;
  if (dn <= d0) return start;
  return start + (t - start) * (dn - d0) / (d1 - d0);
}
// { state: 'achieved'|'no-date'|'ahead'|'on-track'|'behind', plan, saved, gap }
// gap = saved − plan (positive = ahead). Done and undated come from goalStatus.
function goalPlanStatus(g, ctx) {
  var saved = goalCurrent(g, ctx);
  var st = goalStatus(g, ctx);
  if (st === 'achieved' || st === 'no-date') return { state: st, plan: null, saved: saved, gap: 0 };
  var plan = goalPlanByNow(g, ctx);
  if (plan === null) return { state: 'no-date', plan: null, saved: saved, gap: 0 };
  var gap = saved - plan;
  var band = Math.max(1, goalTarget(g) * GOAL_PLAN_TOLERANCE);
  return { state: gap > band ? 'ahead' : gap < -band ? 'behind' : 'on-track', plan: plan, saved: saved, gap: gap };
}
// Record a new goal's starting amount. Where the amount saved comes from an
// account's live balance, a blank starting amount means that balance, and the
// amount is only the plan's baseline. Otherwise it is also money already saved,
// logged as an opening balance (which never counts toward pace).
function goalApplyStart(g, amount, ctx, opts) {
  var live = g.source && g.source.kind === 'account' && _goalBalance(ctx, g.source.accountId) !== null && _goalBalance(ctx, g.source.accountId) !== undefined;
  var blank = amount === undefined || amount === null || String(amount).trim() === '' || !isFinite(Number(amount));
  if (blank) {
    if (live) { g.startAmount = Math.max(0, Math.round(_goalBalance(ctx, g.source.accountId) * 100) / 100); g.startDate = ctx.today; }
    return g;
  }
  var a = Math.max(0, Math.round(Number(amount) * 100) / 100);
  g.startAmount = a;
  g.startDate = ctx.today;
  if (!live && a > 0) {
    g.contributions = g.contributions || [];
    g.contributions.push(makeContribution(a, { date: ctx.today, person: opts && opts.person, note: 'opening balance' }));
  }
  return g;
}

// ── Household fallback rate (PR 1) ─────────────────────────────
// Average monthly net savings (income − expenses) over the last 6 full months
// that have any activity (the same window as goalPace).
function goalAvgMonthlySavings(txns, now) {
  var arr = [];
  for (var i = 1; i <= GOAL_PACE_MONTHS; i++) {
    var d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    var p = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    var inc = 0, exp = 0;
    (txns || []).forEach(function(t) {
      if (!t.date || !t.date.startsWith(p)) return;
      if (t.type === 'income') inc += Number(t.amount) || 0;
      else if (t.type === 'expense') exp += Number(t.amount) || 0;
    });
    if (inc > 0 || exp > 0) arr.push(inc - exp);
  }
  return arr.length ? arr.reduce(function(a, b) { return a + b; }, 0) / arr.length : 0;
}
// The average split evenly across unfinished goals
function goalMonthlyRate(goals, avgSavings, ctx) {
  var open = (goals || []).filter(function(g) { var t = goalTarget(g); return t > 0 && goalCurrent(g, ctx) < t; }).length;
  return (open && avgSavings > 0) ? avgSavings / open : 0;
}

// ── Edits ──────────────────────────────────────────────────────
// Set the amount saved by logging the difference as a contribution.
// Returns false when nothing changed or the amount comes from a live balance.
function goalSetCurrent(g, amount, ctx, opts) {
  if (g.source && g.source.kind === 'account' && _goalBalance(ctx, g.source.accountId) !== null) return false;
  var delta = Math.round((Number(amount) - goalCurrent(g, ctx)) * 100) / 100;
  if (!isFinite(delta) || Math.abs(delta) < 0.01) return false;
  g.contributions = g.contributions || [];
  g.contributions.push(makeContribution(delta, { date: ctx.today, person: opts && opts.person, note: 'adjusted' }));
  return true;
}
// Link a goal to an account ('' = none). Leaving a live account keeps the
// amount saved by carrying the balance over as a contribution.
function goalSetAccount(g, acctId, ctx) {
  var cur = goalAccountId(g);
  if ((acctId || '') === (cur || '')) return false;
  var wasLive = g.source && g.source.kind === 'account' && _goalBalance(ctx, g.source.accountId) !== null;
  if (wasLive && !acctId) {
    var carry = Math.round((goalCurrent(g, ctx) - _goalStoredSum(g)) * 100) / 100;
    if (Math.abs(carry) >= 0.01) {
      g.contributions = g.contributions || [];
      g.contributions.push(makeContribution(carry, { date: ctx.today, note: 'carried over' }));
    }
  }
  g.source = acctId ? { kind: 'account', accountId: acctId } : { kind: 'manual' };
  return true;
}
// An account is being deleted: its goals become manual at their last balance
function goalsDetachAccount(goals, acctId, ctx) {
  var n = 0;
  (goals || []).forEach(function(g) {
    if (goalAccountId(g) !== acctId) return;
    if (g.source.kind === 'bucket') g.source = { kind: 'manual' }; // allocations already are the amount
    else goalSetAccount(g, '', ctx);
    n++;
  });
  return n;
}
