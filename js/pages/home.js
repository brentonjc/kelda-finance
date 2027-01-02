// ══════════════════════════════════════════════════════════════
// HOME — the calm redesign of the dashboard
// Looks back over a year by default. Spending against the year's budget leads, then
// insights worth a look, then tiles you can show, hide, size and reorder. Figures come
// from core.js, the same ones the Budget page uses. "Classic dashboard" in the edit
// panel switches back to the previous six-tile layout.
// ══════════════════════════════════════════════════════════════

K.homePref      = 'cff_home_pref';      // { sel:{mode,year}|null, hide:bool, layout:[{id,show,size}], classic:bool }
K.homeDismissed = 'cff_home_dismissed'; // { insightKey: 'YYYY-MM-DD' }
K.homeSetup     = 'cff_home_setup';     // { on:'YYYY-MM-DD', done?:'YYYY-MM-DD', dismissed?:'YYYY-MM-DD' }, set by onboarding

var HM_TILES = [
  { id: 'year',     name: 'Spending against budget', size: 'l', show: true },
  { id: 'looks',    name: 'Worth a look',            size: 'm', show: true },
  { id: 'budget',   name: 'Budget',                  size: 'm', show: true },
  { id: 'goals',    name: 'Savings goals',           size: 'm', show: true },
  { id: 'banks',    name: 'Bank balances',           size: 'm', show: true },
  { id: 'bills',    name: 'Coming up',               size: 'm', show: true },
  { id: 'forecast', name: 'Cashflow forecast',       size: 's', show: true },
  { id: 'networth', name: 'Net worth',               size: 's', show: true },
  { id: 'cats',     name: 'Spending by category',    size: 'm', show: false }
];
var hmEditing = false;

function hmPref() {
  var p = load(K.homePref) || {};
  var known = {};
  var layout = (Array.isArray(p.layout) ? p.layout : []).filter(function(t) {
    var ok = t && !known[t.id] && HM_TILES.some(function(d) { return d.id === t.id; });
    if (ok) known[t.id] = true; return ok;
  });
  HM_TILES.forEach(function(d) { if (!known[d.id]) layout.push({ id: d.id, show: d.show, size: d.size }); });
  return { sel: p.sel || null, hide: !!p.hide, layout: layout, classic: !!p.classic };
}
function hmSavePref(p) { save(K.homePref, p); }
function hmUsesClassic() { return hmPref().classic; }

function hmEsc(s) { return typeof esc === 'function' ? esc(s) : String(s == null ? '' : s); }
function hmMoney(n) { return '<span class="kf-amt">' + (typeof fmtWhole === 'function' ? fmtWhole(n) : '$' + Math.round(n)) + '</span>'; }
function hmPlain(n) { return typeof fmtWhole === 'function' ? fmtWhole(n) : '$' + Math.round(n); }
var HM_CHEV = '<svg class="c-chev" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function hmMonthShort(ym) { return new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleString('en-AU', { month: 'short' }); }
function hmDay(ds) { return new Date(ds + 'T00:00:00'); }

function hmPeriod() {
  var p = hmPref();
  if (p.sel) return kcPeriod(p.sel.mode, p.sel.year);
  return kcLastFullPeriod(kcPeriodMode());
}
function hmPick(mode, year) { var p = hmPref(); p.sel = { mode: mode, year: Number(year) }; hmSavePref(p); kdHomeRender(); }
function hmToggleHide() { var p = hmPref(); p.hide = !p.hide; hmSavePref(p); kdHomeRender(); }

// ── Budget figures shared by several tiles ─────────────────────
function hmBudget(period) {
  var tot = kcTotals(period);
  var rows = kcBudgetedCats(period).map(function(id) {
    var b = kcPeriodBudget(id, period);
    var target = period.complete || b.lumpy ? b.full : b.toDate;
    var c = (LCATS || []).find(function(x) { return x.id === id; });
    return { id: id, name: c ? c.name : id, spent: tot.byCat[id] || 0, full: b.full, toDate: b.toDate, lumpy: b.lumpy, target: target };
  }).filter(function(r) { return r.full > 0; });
  var spent = rows.reduce(function(s, r) { return s + r.spent; }, 0);
  var full = rows.reduce(function(s, r) { return s + r.full; }, 0);
  var target = rows.reduce(function(s, r) { return s + r.target; }, 0);
  return { tot: tot, rows: rows, spent: spent, full: full, target: target };
}

// The same period a year earlier, for fair comparisons
function hmPrior(period) { return kcPeriod(period.mode, period.year - 1); }

// ── Tiles ──────────────────────────────────────────────────────
function hmTileYear(p, B) {
  var prev = kcTotals(hmPrior(p));
  var label = (p.current ? 'Spending so far in ' : 'Spending in ') + p.label;
  var h = '<div class="hm-hero"><div><p class="c-label">' + hmEsc(label) + '</p><p class="c-big num">' + hmMoney(B.tot.spent) + '</p>';
  if (B.full) {
    var left = B.target - B.spent;
    h += '<p class="c-chg">' + (left >= 0 ? '<span class="c-ok">' + hmMoney(left) + ' under</span>' : '<span class="c-bad">' + hmMoney(-left) + ' over</span>')
      + ' the ' + (p.current ? 'budget so far' : hmEsc(p.label) + ' budget') + '</p>'
      + '<div class="c-meter" role="img" aria-label="' + Math.round(B.spent / B.full * 100) + '% of the year’s budget spent"><i style="width:' + Math.min(100, B.spent / B.full * 100).toFixed(1) + '%' + (left < 0 ? ';background:var(--danger)' : '') + '"></i>'
      + (p.current ? '<b style="left:' + Math.min(100, B.target / B.full * 100).toFixed(1) + '%"></b>' : '') + '</div>'
      + '<p class="c-note">Budgeted categories: ' + hmMoney(B.spent) + ' of ' + hmMoney(B.full) + '.</p>';
  } else {
    h += '<p class="c-chg"><button class="c-link" style="padding:0" onclick="go(\'bva\')">Set yearly budgets</button> to see how this compares.</p>';
  }
  if (prev.spent > 0 && p.complete) {
    var d = B.tot.spent - prev.spent, pct = Math.round(Math.abs(d) / prev.spent * 100);
    h += '<p class="c-note">' + (d >= 0 ? 'Up ' : 'Down ') + pct + '% on ' + hmEsc(hmPrior(p).label) + '.</p>';
  }
  h += '</div><div>' + hmPaceChart(p, B) + '</div></div>';
  return h;
}

// Running total through the period against the budget spread evenly
function hmPaceChart(p, B) {
  var W = 600, H = 180, pad = 8;
  var months = p.months, cum = [], run = 0, budCum = [], br = 0;
  var lastIdx = p.complete ? 11 : Math.max(0, Math.ceil(p.monthsElapsed) - 1);
  months.forEach(function(m, i) {
    run += (B.tot.byMonth[m] || {}).spent || 0;
    cum.push(i <= lastIdx ? run : null);
    B.rows.forEach(function(r) { br += kcMonthlyBudget(r.id, m); });
    budCum.push(br);
  });
  var max = Math.max.apply(null, cum.filter(function(v) { return v != null; }).concat(budCum, [1]));
  var X = function(i) { return pad + i / 11 * (W - pad * 2); }, Y = function(v) { return H - pad - v / max * (H - pad * 2); };
  var pts = cum.map(function(v, i) { return v == null ? null : X(i).toFixed(1) + ',' + Y(v).toFixed(1); }).filter(Boolean).join(' ');
  var bud = B.full ? budCum.map(function(v, i) { return X(i).toFixed(1) + ',' + Y(v).toFixed(1); }).join(' ') : '';
  var sumTxt;
  if (!B.full) sumTxt = 'Your spending built up through ' + p.label + '.';
  else {
    var end = cum[lastIdx] || 0, budAt = budCum[lastIdx] || 0;
    sumTxt = end <= budAt ? 'Spending stayed under the even budget line' + (p.complete ? ' by the end of the year.' : ' so far.') : 'Spending ran ahead of the even budget line' + (p.complete ? ' by the end of the year.' : ' so far.');
  }
  return '<p class="c-sum">' + hmEsc(sumTxt) + '</p>'
    + '<svg class="hm-chart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="' + hmEsc(sumTxt) + '">'
    + (bud ? '<polyline points="' + bud + '" fill="none" stroke="var(--muted)" stroke-width="2" stroke-dasharray="5 5" vector-effect="non-scaling-stroke"/>' : '')
    + '<polyline points="' + pts + '" fill="none" stroke="var(--primary)" stroke-width="3" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>'
    + '<div class="c-mlab"><span>' + hmMonthShort(months[0]) + '</span><span>' + hmMonthShort(months[11]) + '</span></div>';
}

// Insights for the dates picked. Those about a period (budgets, changes on last year,
// sorting) follow the dates; those about now (bills that may have ended, old balances)
// always show. Each can be dismissed.
function hmInsights(p, B) {
  var out = [], prev = kcTotals(hmPrior(p));
  B.rows.filter(function(r) { return r.spent > r.target && r.target > 0; }).sort(function(a, b) { return (b.spent - b.target) - (a.spent - a.target); }).slice(0, 2)
    .forEach(function(r) {
      out.push({ key: 'over:' + r.id + ':' + p.label, t: r.name + ' went ' + hmPlain(r.spent - r.target) + ' over budget', d: hmPlain(r.spent) + ' of ' + hmPlain(r.target) + ' in ' + p.label, act: 'bva' });
    });
  if (p.complete || p.monthsElapsed >= 3) {
    var rises = Object.keys(B.tot.byCat).map(function(id) {
      var now = B.tot.byCat[id] || 0, was = prev.byCat[id] || 0;
      return { id: id, now: now, was: was, d: now - was };
    }).filter(function(x) { return x.was > 0 && x.d >= 300 && x.d / x.was >= 0.2; }).sort(function(a, b) { return b.d - a.d; });
    if (rises[0]) {
      var c = (LCATS || []).find(function(x) { return x.id === rises[0].id; });
      out.push({ key: 'rise:' + rises[0].id + ':' + p.label, t: (c ? c.name : rises[0].id) + ' rose ' + Math.round(rises[0].d / rises[0].was * 100) + '% on ' + hmPrior(p).label,
        d: hmPlain(rises[0].now) + ', up from ' + hmPlain(rises[0].was), act: 'bva' });
    }
  }
  if (B.tot.uncategorisedCount > 0) {
    out.push({ key: 'sort:' + p.label + ':' + B.tot.uncategorisedCount, t: B.tot.uncategorisedCount + ' transaction' + (B.tot.uncategorisedCount === 1 ? '' : 's') + ' to sort',
      d: hmPlain(B.tot.uncategorised) + ' in ' + p.label + ' has no category', act: 'transactions' });
  }
  var ended = (typeof BILLS !== 'undefined' ? BILLS : []).filter(function(b) {
    return b.status === 'confirmed' && typeof blMayHaveEnded === 'function' && blMayHaveEnded(b) && !b.endedAt;
  });
  if (ended.length) out.push({ key: 'ended:' + ended.map(function(b) { return b.id; }).join(','), t: ended.length + ' bill' + (ended.length === 1 ? '' : 's') + ' may have ended', d: ended.slice(0, 2).map(function(b) { return b.displayName || 'Bill'; }).join(', '), act: 'bills' });
  var bk = hmBackupDue();
  if (bk) out.push(bk);
  var stale = hmAccounts().filter(function(a) { return a.asOf && a.asOf.stale; });
  if (stale.length) out.push({ key: 'stale:' + stale.map(function(a) { return a.id + a.asOf.date; }).join(','), t: stale[0].name + (stale.length > 1 ? ' and ' + (stale.length - 1) + ' more' : '') + ' not updated for ' + stale[0].asOf.daysOld + ' days', d: 'Import a statement to bring balances up to date', act: 'upload' });
  var dis = load(K.homeDismissed) || {};
  return out.filter(function(i) { return !dis[i.key]; });
}
// "Back up Kelda" once there's something to lose: never backed up, or not for over a week.
// It opens the same backup sheet as every other Back up button.
function hmBackupDue() {
  if (!((typeof TX !== 'undefined' && TX) || []).length) return null;
  var h = typeof getDataHealth === 'function' ? getDataHealth() : { backup: { days: null, iso: null } };
  var b = h.backup || {};
  if (b.days != null && b.days <= 7) return null;
  return { key: 'backup:' + (b.iso || 'never'), t: 'Back up Kelda',
    d: b.days == null ? 'Your data lives only on this device' : 'Last backup ' + b.days + ' days ago. Your data lives only on this device', fn: 'exportFullBackup' };
}
function hmDismiss(key) {
  var dis = load(K.homeDismissed) || {}; dis[key] = today(); save(K.homeDismissed, dis); kdHomeRender();
  if (typeof showUndoToast === 'function') showUndoToast('Dismissed', 5000, function() { var d = load(K.homeDismissed) || {}; delete d[key]; save(K.homeDismissed, d); kdHomeRender(); });
}

function hmTileLooks(p, B) {
  var list = hmInsights(p, B);
  if (!list.length) return '<h2>Worth a look</h2><div class="c-panel c-empty">Nothing needs a look for ' + hmEsc(p.label) + '.</div>';
  return '<h2>Worth a look <small>' + list.length + '</small></h2><div class="c-list">' + list.slice(0, 5).map(function(i) {
    return '<div class="hm-look"><button class="c-row" onclick="' + (i.fn ? i.fn + '()' : 'go(\'' + i.act + '\')') + '"><span><span class="t">' + hmEsc(i.t) + '</span><span class="d">' + hmEsc(i.d) + '</span></span><span></span>' + HM_CHEV + '</button>'
      + '<button class="hm-x" aria-label="Dismiss: ' + hmEsc(i.t) + '" onclick="hmDismiss(\'' + jsq(i.key) + '\')">Dismiss</button></div>';
  }).join('') + '</div>';
}

function hmTileBudget(p, B) {
  if (!B.rows.length) return '<h2>Budget</h2><div class="c-panel c-empty">No yearly budgets yet. <button class="c-link" onclick="go(\'bva\')">Set budgets</button></div>';
  var rows = B.rows.slice().sort(function(a, b) { return (b.spent - b.target) - (a.spent - a.target); }).slice(0, 6);
  return '<h2>Budget <small>' + hmEsc(p.label) + '</small></h2><div class="c-panel"><div class="c-bars">' + rows.map(function(r) {
    var over = r.spent > r.target && r.target > 0;
    var w = r.full ? Math.min(100, r.spent / r.full * 100) : 0;
    var mk = p.current && !r.lumpy ? Math.min(100, r.toDate / r.full * 100) : null;
    return '<button class="c-bar" onclick="go(\'bva\')"><span class="nm">' + hmEsc(r.name) + '</span><span class="amt num">' + (over ? '<span class="c-bad">' + hmMoney(r.spent - r.target) + ' over</span>' : hmMoney(r.target - r.spent) + ' left') + '</span>'
      + '<span class="tr"><i class="' + (over ? 'over' : '') + '" style="width:' + w.toFixed(1) + '%"></i>' + (mk != null ? '<b style="left:' + mk.toFixed(1) + '%"></b>' : '') + '</span></button>';
  }).join('') + '</div>' + (B.rows.length > 6 ? '<button class="c-link" onclick="go(\'bva\')">See all ' + B.rows.length + '</button>' : '') + '</div>';
}

function hmAccounts() {
  // Closed accounts stay on the Bank accounts page only (Home counts open ones)
  var all = typeof ACCOUNTS !== 'undefined' && ACCOUNTS ? ACCOUNTS : [];
  var accts = (typeof CT_ACCTS !== 'undefined' ? CT_ACCTS : []).filter(function(a) { var o = all.find(function(x) { return x.id === a.id; }); return !(o && o.closed); });
  var months = typeof ctAllMonths === 'function' ? ctAllMonths() : [];
  var lm = months[months.length - 1];
  return accts.map(function(a) {
    var b = lm && typeof ctAudBalanceAt === 'function' ? ctAudBalanceAt(a.id, lm) : { value: 0 };
    return { id: a.id, name: typeof ctLabel === 'function' ? ctLabel(a) : (a.name || a.id), value: b.value || 0, asOf: kcAccountAsOf(a.id) };
  }).filter(function(a) { return a.value || a.asOf; });
}
function hmTileBanks() {
  var list = hmAccounts();
  if (!list.length) return '<h2>Bank balances</h2><div class="c-panel c-empty">No balances yet. <button class="c-link" onclick="go(\'cash\')">Add balances</button></div>';
  var total = list.reduce(function(s, a) { return s + a.value; }, 0);
  return '<h2>Bank balances <small>' + hmMoney(total) + '</small></h2><div class="c-list">' + list.map(function(a) {
    var asOf = a.asOf ? 'As of ' + hmDay(a.asOf.date).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) + (a.asOf.stale ? ' · ' + a.asOf.daysOld + ' days old' : '') : 'No date';
    return '<button class="c-row" onclick="go(\'cash\')"><span><span class="t">' + hmEsc(a.name) + '</span><span class="d' + (a.asOf && a.asOf.stale ? ' c-warn' : '') + '">' + hmEsc(asOf) + '</span></span><span class="r num">' + hmMoney(a.value) + '</span>' + HM_CHEV + '</button>';
  }).join('') + '</div>';
}

function hmTileBills() {
  var t = today(), occ = [];
  (typeof BILLS !== 'undefined' ? BILLS : []).forEach(function(b) {
    if (b.status !== 'confirmed' || typeof blProjectOccurrences !== 'function') return;
    blProjectOccurrences(b, 30).forEach(function(d) { if (d >= t) occ.push({ b: b, d: d, a: typeof blOccurrenceAmount === 'function' ? blOccurrenceAmount(b, d) : Number(b.amount) || 0 }); });
  });
  occ.sort(function(a, c) { return a.d < c.d ? -1 : 1; });
  if (!occ.length) return '<h2>Coming up</h2><div class="c-panel c-empty">No bills in the next 30 days.</div>';
  var sum = occ.reduce(function(s, o) { return s + o.a; }, 0);
  return '<h2>Coming up <small>' + occ.length + ' in 30 days · ' + hmMoney(sum) + '</small></h2><div class="c-list">' + occ.slice(0, 5).map(function(o) {
    var d = hmDay(o.d);
    return '<button class="c-row hm-bill" onclick="go(\'bills\')"><span class="hm-date">' + d.toLocaleString('en-AU', { month: 'short' }) + '<b>' + d.getDate() + '</b></span><span><span class="t">' + hmEsc(o.b.displayName || 'Bill') + '</span></span><span class="r num">' + hmMoney(o.a) + '</span>' + HM_CHEV + '</button>';
  }).join('') + '</div>';
}

function hmTileGoals() {
  var goals = typeof GOALS !== 'undefined' ? GOALS : [];
  if (!goals.length || typeof goalCtx !== 'function') return '<h2>Savings goals</h2><div class="c-panel c-empty">No goals yet. <button class="c-link" onclick="go(\'goals\')">Add a goal</button></div>';
  var ctx = goalCtx();
  // The same rule as the Goals page: where the goal stands against its plan line today.
  var stOf = function(g) { return typeof goalPlanStatus === 'function' ? goalPlanStatus(g, ctx) : { state: goalStatus(g, ctx), gap: 0 }; };
  var WORD = { achieved: 'Reached', ahead: 'Ahead of plan', 'on-track': 'On track', behind: 'Behind plan', 'no-date': 'No target date' };
  var rows = goals.slice(0, 5).map(function(g) {
    var cur = goalCurrent(g, ctx), tgt = goalTarget(g), ps = stOf(g), st = ps.state;
    var pct = tgt ? Math.min(100, cur / tgt * 100) : 0;
    var sub = WORD[st] || '';
    if (st === 'behind' && ps.gap) sub = 'Behind by ' + hmPlain(-ps.gap);
    else if (st === 'ahead' && ps.gap) sub = 'Ahead by ' + hmPlain(ps.gap);
    return '<button class="c-row" onclick="go(\'goals\')"><span><span class="t">' + hmEsc(g.name) + '</span><span class="d' + (st === 'behind' ? ' c-warn' : '') + '">' + hmEsc(sub) + '</span>'
      + '<span class="c-bar" style="display:block;margin:6px 0 0;padding:0;cursor:inherit"><span class="tr" style="display:block"><i style="width:' + pct.toFixed(1) + '%"></i></span></span></span>'
      + '<span class="r num">' + hmMoney(cur) + '<small>of ' + hmMoney(tgt) + '</small></span>' + HM_CHEV + '</button>';
  });
  var onTrack = goals.filter(function(g) { var s = stOf(g).state; return s === 'achieved' || s === 'ahead' || s === 'on-track'; }).length;
  return '<h2>Savings goals <small>' + onTrack + ' of ' + goals.length + ' on track</small></h2><div class="c-list">' + rows.join('') + '</div>';
}

function hmTileForecast() {
  var months = typeof fc2GetMonths === 'function' ? (function() { try { return fc2GetMonths(); } catch(e) { return []; } })() : [];
  if (!months.length) return '<h2>Cashflow</h2><div class="c-panel c-empty">Not enough history yet.</div>';
  var next3 = months.slice(0, 3), net = next3.reduce(function(s, m) { return s + (m.net || 0); }, 0);
  var low = next3.slice().sort(function(a, b) { return a.net - b.net; })[0];
  return '<h2>Cashflow <small>next 3 months</small></h2><div class="c-panel"><p class="c-big num" style="font-size:34px">' + (net >= 0 ? '+' : '') + hmMoney(net) + '</p>'
    + '<p class="c-note">Money in less money out. The tightest month is ' + hmEsc(low.label || low.month) + ', at ' + hmMoney(low.net) + '.</p>'
    + '<button class="c-link" style="padding:0" onclick="go(\'forecast\')">See the forecast</button></div>';
}

function hmTileNetworth(p) {
  var nw = typeof computeCurrentNetWorth === 'function' ? (function() { try { return computeCurrentNetWorth(); } catch(e) { return null; } })() : null;
  if (!nw || nw.netWorth == null) return '<h2>Net worth</h2><div class="c-panel c-empty">Add accounts to see it.</div>';
  var ch = typeof kdNetWorthChange === 'function' ? kdNetWorthChange(p) : null;
  return '<h2>Net worth</h2><div class="c-panel"><p class="c-big num" style="font-size:34px">' + hmMoney(nw.netWorth) + '</p>'
    + '<p class="c-note">' + (ch == null ? 'No history for ' + hmEsc(p.label) + ' yet.' : (ch >= 0 ? 'Up ' : 'Down ') + hmMoney(Math.abs(ch)) + ' over ' + hmEsc(p.label) + '.') + '</p>'
    + '<button class="c-link" style="padding:0" onclick="go(\'assets\')">See net worth</button></div>';
}

function hmTileCats(p, B) {
  var ids = Object.keys(B.tot.byCat).sort(function(a, b) { return B.tot.byCat[b] - B.tot.byCat[a]; }).slice(0, 7);
  if (!ids.length) return '<h2>Spending by category</h2><div class="c-panel c-empty">No spending in ' + hmEsc(p.label) + '.</div>';
  var max = B.tot.byCat[ids[0]];
  return '<h2>Spending by category <small>' + hmEsc(p.label) + '</small></h2><div class="c-panel"><div class="c-bars">' + ids.map(function(id) {
    var c = (LCATS || []).find(function(x) { return x.id === id; });
    return '<div class="c-bar" style="cursor:default"><span class="nm">' + hmEsc(c ? c.name : id) + '</span><span class="amt num">' + hmMoney(B.tot.byCat[id]) + '</span><span class="tr"><i style="width:' + (B.tot.byCat[id] / max * 100).toFixed(1) + '%"></i></span></div>';
  }).join('') + '</div></div>';
}

// ── Setup card (first Home after onboarding) ──────────────────
// Three things that make Home useful. Shown only to people who came through the new
// onboarding (it sets K.homeSetup); it goes for good once all three are done, or when
// dismissed.
function hmSetupItems(p, B) {
  var txN = ((typeof TX !== 'undefined' && TX) || []).length;
  var unsorted = B.tot.uncategorisedCount || 0;
  var budgeted = kcBudgetedCats(p).length > 0;
  return [
    { id: 'import', done: txN > 0, t: 'Bring in a year of spending',
      d: txN > 0 ? 'Done · ' + txN.toLocaleString('en-AU') + ' transaction' + (txN === 1 ? '' : 's') : 'A CSV or PDF statement from your bank', r: 'Import', act: "go('upload')" },
    { id: 'sort', done: txN > 0 && unsorted === 0,
      t: txN > 0 && unsorted > 0 ? 'Sort ' + unsorted.toLocaleString('en-AU') + ' transaction' + (unsorted === 1 ? '' : 's') : 'Sort your transactions',
      d: !txN ? 'After the import' : unsorted ? 'So Budget and Home are complete' : 'Done · nothing to sort in ' + p.label, r: 'Sort',
      act: "go('transactions');if(typeof spFilter==='function')spFilter('cat','unsorted')" },
    { id: 'budget', done: budgeted, t: 'Set a yearly budget', d: budgeted ? 'Done' : 'About 2 minutes', r: 'Set', act: "go('bva')" }
  ];
}
function hmSetupCard(p, B) {
  var st = load(K.homeSetup);
  if (!st || !st.on || st.done || st.dismissed) return '';
  var items = hmSetupItems(p, B);
  var n = items.filter(function(i) { return i.done; }).length;
  if (n === items.length) { st.done = today(); save(K.homeSetup, st); return ''; }
  return '<section class="c-sec hm-setup" aria-labelledby="hm-setup-h" style="margin-top:0"><h2 id="hm-setup-h">Get set up <small>' + n + ' of ' + items.length + ' done</small></h2>'
    + '<div class="c-list">' + items.map(function(i) {
      return '<button class="c-row' + (i.done ? ' hm-done' : '') + '" onclick="' + i.act + '"><span><span class="t">' + hmEsc(i.t) + '</span>'
        + '<span class="d' + (i.done ? ' c-ok' : '') + '">' + hmEsc(i.d) + '</span></span>'
        + '<span class="r' + (i.done ? '' : ' hm-act') + '">' + (i.done ? '<span class="hm-tick" aria-label="Done">✓</span>' : hmEsc(i.r)) + '</span>' + HM_CHEV + '</button>';
    }).join('') + '</div>'
    + '<button class="c-link hm-setup-x" onclick="hmSetupDismiss()">Hide this</button></section>';
}
function hmSetupDismiss() {
  var st = load(K.homeSetup) || {};
  st.dismissed = today(); save(K.homeSetup, st); kdHomeRender();
  if (typeof showUndoToast === 'function') showUndoToast('Setup hidden', 5000, function() { var s2 = load(K.homeSetup) || {}; delete s2.dismissed; save(K.homeSetup, s2); kdHomeRender(); });
}

var HM_RENDER = { year: hmTileYear, looks: hmTileLooks, budget: hmTileBudget, goals: hmTileGoals, banks: hmTileBanks, bills: hmTileBills, forecast: hmTileForecast, networth: hmTileNetworth, cats: hmTileCats };

// ── Edit mode ──────────────────────────────────────────────────
function hmEdit(on) { hmEditing = !!on; kdHomeRender(); }
function hmMove(id, dir) {
  var p = hmPref(), i = p.layout.findIndex(function(t) { return t.id === id; }), j = i + dir;
  if (i < 0 || j < 0 || j >= p.layout.length) return;
  var t = p.layout[i]; p.layout[i] = p.layout[j]; p.layout[j] = t; hmSavePref(p); kdHomeRender();
}
function hmSize(id, size) { var p = hmPref(); p.layout.forEach(function(t) { if (t.id === id) t.size = size; }); hmSavePref(p); kdHomeRender(); }
function hmShow(id, show) { var p = hmPref(); p.layout.forEach(function(t) { if (t.id === id) t.show = !!show; }); hmSavePref(p); kdHomeRender(); }
function hmReset() { var p = hmPref(); p.layout = []; hmSavePref(p); kdHomeRender(); }
function hmClassic(on) { var p = hmPref(); p.classic = !!on; hmEditing = false; hmSavePref(p); if (typeof renderDashboard === 'function') renderDashboard(); }

function hmEditTools(t, idx, n) {
  var names = { s: 'Small', m: 'Medium', l: 'Large' };
  var name = (HM_TILES.find(function(d) { return d.id === t.id; }) || {}).name || t.id;
  return '<div class="hm-tools" role="group" aria-label="' + hmEsc(name) + '">'
    + '<button class="c-btn" ' + (idx === 0 ? 'disabled' : '') + ' aria-label="Move ' + hmEsc(name) + ' up" onclick="hmMove(\'' + jsq(t.id) + '\',-1)">↑</button>'
    + '<button class="c-btn" ' + (idx === n - 1 ? 'disabled' : '') + ' aria-label="Move ' + hmEsc(name) + ' down" onclick="hmMove(\'' + jsq(t.id) + '\',1)">↓</button>'
    + '<div class="c-seg" role="group" aria-label="Size">' + ['s', 'm', 'l'].map(function(s) { return '<button aria-pressed="' + (t.size === s) + '" onclick="hmSize(\'' + jsq(t.id) + '\',\'' + s + '\')">' + names[s] + '</button>'; }).join('') + '</div>'
    + '<button class="c-btn" onclick="hmShow(\'' + jsq(t.id) + '\',false)">Hide</button></div>';
}

// ── Render ─────────────────────────────────────────────────────
function kdHomeRender() {
  var host = document.getElementById('page-dashboard');
  if (!host || typeof kcPeriod !== 'function') return;
  var pref = hmPref();
  var p = hmPeriod();
  var mode = p.mode;
  var years = kcPeriodsWithData(mode, TX).slice(0, 3);
  if (!years.some(function(x) { return x.year === p.year; })) years.push(p);
  var B = hmBudget(p);
  var h = '<div class="calm hm' + (pref.hide ? ' kf-hide' : '') + '">';
  h += '<div class="c-head"><h1>Home</h1><div class="c-tools"><div class="c-seg" role="group" aria-label="Dates to show">'
    + years.map(function(x) { return '<button aria-pressed="' + (x.year === p.year) + '" onclick="hmPick(\'' + mode + '\',' + x.year + ')">' + hmEsc(x.current ? x.label + ' so far' : x.label) + '</button>'; }).join('')
    + '</div><button class="c-link" aria-pressed="' + pref.hide + '" onclick="hmToggleHide()">' + (pref.hide ? 'Show amounts' : 'Hide amounts') + '</button>'
    + '<button class="c-link" onclick="hmEdit(' + !hmEditing + ')">' + (hmEditing ? 'Done' : 'Edit') + '</button></div></div>';
  if (hmEditing) {
    h += '<div class="c-panel hm-banner"><span>Move tiles with the arrows, pick a size, and hide what you don’t need. Hidden tiles wait below.</span>'
      + '<button class="c-btn" onclick="hmReset()">Reset</button><button class="c-btn" onclick="hmClassic(true)">Use the classic dashboard</button></div>';
  }
  if (!hmEditing) h += hmSetupCard(p, B);
  var shown = pref.layout.filter(function(t) { return t.show; });
  h += '<div class="hm-board">' + shown.map(function(t, i) {
    var inner = '';
    try { inner = HM_RENDER[t.id](p, B); } catch(e) { console.warn('home tile', t.id, e); inner = '<div class="c-panel c-empty">This tile couldn’t load.</div>'; }
    return '<section class="hm-tile hm-' + t.size + '" aria-label="' + hmEsc((HM_TILES.find(function(d) { return d.id === t.id; }) || {}).name) + '">' + (hmEditing ? hmEditTools(t, i, shown.length) : '') + '<div class="c-sec" style="margin-top:0">' + inner + '</div></section>';
  }).join('') + '</div>';
  var hidden = pref.layout.filter(function(t) { return !t.show; });
  if (hmEditing && hidden.length) {
    h += '<section class="c-sec"><h2>Add a tile</h2><div class="c-list">' + hidden.map(function(t) {
      var name = (HM_TILES.find(function(d) { return d.id === t.id; }) || {}).name;
      return '<button class="c-row" onclick="hmShow(\'' + jsq(t.id) + '\',true)"><span class="t">' + hmEsc(name) + '</span><span class="r c-ok">Add</span><span></span></button>';
    }).join('') + '</div></section>';
  }
  h += '</div>';
  host.innerHTML = h;
}
