// ══════════════════════════════════════════════════════════════
//  core.js — shared foundations for the redesigned pages
// ───────────────────────────────────────────────────────────────
//  One place for the things every page needs to agree on:
//    1. Periods: a calendar year or an Australian financial year (July to June)
//    2. One rule for what counts as spending and income
//    3. Annual budgets per category, with the month each one starts
//    4. How fresh each bank account's figures are, and an import history
//    5. Whether each bill was paid, and bills you've marked as ended
//  Pages read these helpers instead of working the figures out themselves,
//  so Home, Budget and the rest always show the same numbers.
// ══════════════════════════════════════════════════════════════

// Store keys (kept with the others' naming, so backup and erase cover them)
K.budgetsV2   = 'cff_budgets_v2';   // { catId: [{ from:'YYYY-MM', annual:number, lumpy:bool }] }, oldest first
K.periodPref  = 'cff_period_pref';  // { mode:'calendar'|'fy' }
K.importLog   = 'cff_import_log';   // [{ at, account, from, to, count, source }], newest first
var KC_IMPORT_LOG_CAP = 200;

function kcPad(n) { return String(n).padStart(2, '0'); }
function kcYM(d) { return d.getFullYear() + '-' + kcPad(d.getMonth() + 1); }
function kcYMD(d) { return kcYM(d) + '-' + kcPad(d.getDate()); }
function kcAddMonthsYM(ym, n) {
  var y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)) - 1 + n;
  return kcYM(new Date(y, m, 1));
}

// ── 1. Periods ────────────────────────────────────────────────
// A period is a calendar year (`year` = 2026 → Jan–Dec 2026) or a financial year
// (`year` = the year it ends in: 2026 → 1 Jul 2025 to 30 Jun 2026, "FY 2025–26").
var KC_FY_START_MONTH = 7;

function kcPeriod(mode, year, now) {
  now = now || new Date();
  mode = mode === 'fy' ? 'fy' : 'calendar';
  year = Number(year);
  var startYM = mode === 'fy' ? (year - 1) + '-' + kcPad(KC_FY_START_MONTH) : year + '-01';
  var months = [];
  for (var i = 0; i < 12; i++) months.push(kcAddMonthsYM(startYM, i));
  var endYM = months[11];
  var endDay = new Date(Number(endYM.slice(0, 4)), Number(endYM.slice(5, 7)), 0).getDate();
  var nowYM = kcYM(now);
  // How many months of the period have passed, with the current month pro-rated by day.
  var elapsed;
  if (nowYM > endYM) elapsed = 12;
  else if (nowYM < startYM) elapsed = 0;
  else {
    var idx = months.indexOf(nowYM);
    var dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    elapsed = idx + now.getDate() / dim;
  }
  return {
    mode: mode, year: year, months: months,
    start: startYM + '-01', end: endYM + '-' + kcPad(endDay),
    label: mode === 'fy' ? 'FY ' + (year - 1) + '–' + String(year).slice(2) : String(year),
    shortLabel: mode === 'fy' ? 'FY' + String(year).slice(2) : String(year),
    complete: elapsed >= 12, current: elapsed > 0 && elapsed < 12, monthsElapsed: elapsed
  };
}

// The period that holds a date, by mode
function kcPeriodYearFor(mode, d) {
  if (mode === 'fy') return d.getMonth() + 1 >= KC_FY_START_MONTH ? d.getFullYear() + 1 : d.getFullYear();
  return d.getFullYear();
}

// The last period that has fully ended: on 2 Jan 2027 that's 2026, or FY 2025–26.
function kcLastFullPeriod(mode, now) {
  now = now || new Date();
  return kcPeriod(mode, kcPeriodYearFor(mode, now) - 1, now);
}
function kcCurrentPeriod(mode, now) {
  now = now || new Date();
  return kcPeriod(mode, kcPeriodYearFor(mode, now), now);
}

// Periods that have any transactions, newest first, plus the current one
function kcPeriodsWithData(mode, txList, now) {
  now = now || new Date();
  var years = {};
  (txList || []).forEach(function(t) {
    if (!t || !t.date) return;
    var d = new Date(Number(t.date.slice(0, 4)), Number(t.date.slice(5, 7)) - 1, 1);
    years[kcPeriodYearFor(mode, d)] = true;
  });
  years[kcPeriodYearFor(mode, now)] = true;
  return Object.keys(years).map(Number).sort(function(a, b) { return b - a; })
    .map(function(y) { return kcPeriod(mode, y, now); });
}

function kcPeriodMode() {
  var p = load(K.periodPref);
  return p && p.mode === 'fy' ? 'fy' : 'calendar';
}
function kcSetPeriodMode(mode) { save(K.periodPref, { mode: mode === 'fy' ? 'fy' : 'calendar' }); }

// ── 2. What counts as spending ────────────────────────────────
// A transaction is a transfer if it's in a confirmed transfer pair, or you've put it in
// the Transfers category. Before, a transfer that was never paired counted as spending.
function kcIsTransferTx(t) {
  if (!t) return false;
  if (t.catId === 'transfers' || String(t.category || '').toLowerCase() === 'transfers') return true;
  return kcPairedIds().has(String(t.id));
}

// Transfer pairs, as a set of transaction ids, rebuilt when the pair list changes.
// Before, each check scanned every pair, so a few thousand transactions meant
// millions of checks per page.
// The cache is also cleared whenever the pair list is saved (storage.js).
var _kcPairCache = { ref: null, len: -1, set: null };
function kcInvalidatePairs() { _kcPairCache = { ref: null, len: -1, set: null }; }
function kcPairedIds() {
  var list = (typeof TRANSFERS !== 'undefined' && TRANSFERS) || [];
  if (_kcPairCache.ref === list && _kcPairCache.len === list.length && _kcPairCache.set) return _kcPairCache.set;
  var s = new Set();
  list.forEach(function(p) {
    ['txIdA', 'txIdB', 'debitTxId', 'creditTxId'].forEach(function(f) { if (p && p[f] != null) s.add(String(p[f])); });
  });
  _kcPairCache = { ref: list, len: list.length, set: s };
  return s;
}

// The profile filter Home has always used: joint shows both, a person shows theirs and joint.
function kcProfileFilter(t) {
  var p = typeof activeProfile !== 'undefined' ? activeProfile : 'joint';
  if (p === 'joint') return true;
  return !t.person || t.person === p || t.person === 'joint';
}

// Every page's transactions for totals: the active profile's, without transfers.
function kcCountedTx(txList) {
  return (txList || (typeof TX !== 'undefined' ? TX : [])).filter(function(t) {
    return t && kcProfileFilter(t) && !kcIsTransferTx(t);
  });
}

// Spending and income in a period: totals and by category. Uncategorised spending
// (no category, or 'other') is kept in the total and reported on its own, so no
// spending drops out because its category was deleted.
function kcTotals(period, txList) {
  var months = {}; period.months.forEach(function(m) { months[m] = true; });
  var known = {};
  (typeof LCATS !== 'undefined' ? LCATS : []).forEach(function(c) { known[c.id] = true; });
  var out = { spent: 0, income: 0, byCat: {}, incomeByCat: {}, uncategorised: 0, uncategorisedCount: 0, byMonth: {} };
  period.months.forEach(function(m) { out.byMonth[m] = { spent: 0, income: 0 }; });
  kcCountedTx(txList).forEach(function(t) {
    var ym = String(t.date || '').slice(0, 7);
    if (!months[ym]) return;
    var amt = Math.abs(Number(t.amount) || 0);
    var cat = t.catId || (typeof catIdFor === 'function' && t.category ? catIdFor(t.category) : '') || '';
    var uncat = !cat || cat === 'other' || !known[cat];
    if (t.type === 'expense') {
      out.spent += amt; out.byMonth[ym].spent += amt;
      if (uncat) { out.uncategorised += amt; out.uncategorisedCount++; }
      else out.byCat[cat] = (out.byCat[cat] || 0) + amt;
    } else if (t.type === 'income') {
      out.income += amt; out.byMonth[ym].income += amt;
      var ic = uncat ? 'other' : cat;
      out.incomeByCat[ic] = (out.incomeByCat[ic] || 0) + amt;
    }
  });
  return out;
}

// ── 3. Annual budgets ─────────────────────────────────────────
// Each category holds versions, each with the month it starts. A period is judged by
// the budget in force in each of its months, so 2025 keeps 2025's budget after you
// change it. A "lumpy" category (insurance, travel, school fees) is paid in large
// amounts, so it isn't expected to track evenly through the year.
var KC_BUDGETS = null;
function kcBudgets() {
  if (KC_BUDGETS) return KC_BUDGETS;
  var v2 = load(K.budgetsV2);
  if (!v2 || typeof v2 !== 'object') {
    // First run: the monthly limits you had become yearly budgets from the start of
    // your data, since there was no history of them before.
    v2 = {};
    // Read the saved limits, not the in-memory copy, which is emptied while Kelda is locked
    var lb = load(K.lbudgets) || {};
    Object.keys(lb).forEach(function(id) {
      var mo = Number(lb[id]) || 0;
      if (mo > 0) v2[id] = [{ from: '0000-01', annual: Math.round(mo * 12 * 100) / 100, lumpy: false }];
    });
    save(K.budgetsV2, v2);
  }
  KC_BUDGETS = v2;
  return KC_BUDGETS;
}
function kcResetBudgetCache() { KC_BUDGETS = null; }

// The version in force in a month
function kcBudgetVersion(catId, ym) {
  var list = kcBudgets()[catId] || [];
  var hit = null;
  for (var i = 0; i < list.length; i++) { if (list[i].from <= ym) hit = list[i]; }
  return hit;
}
function kcMonthlyBudget(catId, ym) {
  var v = kcBudgetVersion(catId, ym);
  return v ? (Number(v.annual) || 0) / 12 : 0;
}

// A category's budget for a period: the whole period, and the share expected by now.
// Lumpy categories expect the whole budget at any point, so they're never "behind pace".
function kcPeriodBudget(catId, period) {
  var full = 0;
  period.months.forEach(function(m) { full += kcMonthlyBudget(catId, m); });
  var toDate = 0, whole = Math.floor(period.monthsElapsed), part = period.monthsElapsed - whole;
  period.months.forEach(function(m, i) {
    if (i < whole) toDate += kcMonthlyBudget(catId, m);
    else if (i === whole && part > 0) toDate += kcMonthlyBudget(catId, m) * part;
  });
  var latest = kcBudgetVersion(catId, period.months[11]);
  var lumpy = !!(latest && latest.lumpy);
  return { full: full, toDate: period.complete ? full : toDate, lumpy: lumpy };
}

// Categories that have a budget in any month of the period
function kcBudgetedCats(period) {
  var b = kcBudgets();
  return Object.keys(b).filter(function(id) {
    return period.months.some(function(m) { return kcMonthlyBudget(id, m) > 0; });
  });
}

// Set a category's yearly budget from a month on. A version starting that month is
// replaced; later versions stay. 0 or less ends the budget from that month.
function kcSetAnnualBudget(catId, annual, fromYM, lumpy) {
  var b = kcBudgets();
  var list = (b[catId] || []).filter(function(v) { return v.from !== fromYM; });
  var prev = null;
  list.forEach(function(v) { if (v.from < fromYM) prev = v; });
  var entry = { from: fromYM, annual: Math.max(0, Math.round((Number(annual) || 0) * 100) / 100),
    lumpy: lumpy === undefined ? !!(prev && prev.lumpy) : !!lumpy };
  list.push(entry);
  list.sort(function(a, c) { return a.from < c.from ? -1 : a.from > c.from ? 1 : 0; });
  b[catId] = list;
  save(K.budgetsV2, b);
  kcSyncMonthlyLimits();
  return entry;
}

// Keep the old monthly limits in step, for the pages and exports that still read them
function kcSyncMonthlyLimits(ym) {
  ym = ym || (typeof thisMonth === 'function' ? thisMonth() : kcYM(new Date()));
  var b = kcBudgets(), out = {};
  Object.keys(b).forEach(function(id) {
    var mo = kcMonthlyBudget(id, ym);
    if (mo > 0) out[id] = Math.round(mo * 100) / 100;
  });
  if (typeof LBUDGETS !== 'undefined') {
    Object.keys(LBUDGETS).forEach(function(k) { delete LBUDGETS[k]; });
    Object.assign(LBUDGETS, out);
  }
  save(K.lbudgets, out);
  return out;
}

// ── 4. How fresh each account is ──────────────────────────────
// The newest date Kelda has for an account: a bank file's closing balance, a balance
// you entered, or the last transaction imported into it.
function kcRecordImport(entry) {
  var log = load(K.importLog) || [];
  log.unshift(Object.assign({ at: new Date().toISOString() }, entry));
  if (log.length > KC_IMPORT_LOG_CAP) log = log.slice(0, KC_IMPORT_LOG_CAP);
  save(K.importLog, log);
  return log;
}
function kcImportLog() { return load(K.importLog) || []; }

function kcAccountAsOf(acctId, now) {
  now = now || new Date();
  var best = null;
  function consider(date, source) {
    if (!date) return;
    date = String(date).slice(0, 10);
    if (!best || date > best.date) best = { date: date, source: source };
  }
  try {
    var bs = load(K.balanceSync);
    ((bs && bs.anchors && bs.anchors[acctId]) || []).forEach(function(a) { consider(a.date, 'bank file'); });
  } catch(e) {}
  var dates = (typeof CT_DATES !== 'undefined' && CT_DATES && CT_DATES[acctId]) || {};
  var ct = (typeof CT !== 'undefined' && CT && CT[acctId]) || {};
  var todayStr = kcYMD(now);
  Object.keys(ct).forEach(function(m) {
    // A balance for a month counts from that month's end, or the day you entered it if
    // sooner, and never from a day that hasn't come yet
    var end = kcYMD(new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0));
    if (end > todayStr) end = todayStr;
    var entered = dates[m] ? String(dates[m]).slice(0, 10) : end;
    consider(entered < end ? entered : end, 'balance');
  });
  (typeof TX !== 'undefined' ? TX : []).forEach(function(t) { if (t && t.account === acctId) consider(t.date, 'transactions'); });
  kcImportLog().forEach(function(l) { if (l.account === acctId) consider(l.to, 'import'); });
  if (!best) return null;
  var then = new Date(Number(best.date.slice(0, 4)), Number(best.date.slice(5, 7)) - 1, Number(best.date.slice(8, 10)));
  var today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  best.daysOld = Math.max(0, Math.round((today0 - then) / 86400000));
  best.stale = best.daysOld > 7;
  return best;
}

// ── 5. Bills: paid, missed, ended ─────────────────────────────
// A due date counts as paid when a charge for the bill lands within a week either side.
// Kelda still doesn't record payments; this is worked out from your transactions.
var KC_PAID_WINDOW_DAYS = 7;
function kcBillCharges(bill, txList) {
  if (!bill || !bill.merchantKey || typeof blMatchesBillKey !== 'function') return [];
  return (txList || (typeof TX !== 'undefined' ? TX : [])).filter(function(t) {
    return t && t.date && blMatchesBillKey(t, bill.merchantKey);
  });
}
function kcOccurrenceStatus(bill, dateStr, charges, todayStr) {
  todayStr = todayStr || (typeof today === 'function' ? today() : kcYMD(new Date()));
  var d0 = new Date(dateStr + 'T00:00:00');
  var hit = (charges || []).some(function(t) {
    var dt = new Date(String(t.date).slice(0, 10) + 'T00:00:00');
    return Math.abs((dt - d0) / 86400000) <= KC_PAID_WINDOW_DAYS;
  });
  if (hit) return 'paid';
  var grace = new Date(d0.getTime() + KC_PAID_WINDOW_DAYS * 86400000);
  return kcYMD(grace) < todayStr ? 'missed' : 'upcoming';
}

// Mark a bill as ended, or as still going after Kelda suggested it may have ended
function kcMarkBillEnded(billId, ended) {
  var b = (typeof BILLS !== 'undefined' ? BILLS : []).find(function(x) { return x.id === billId; });
  if (!b) return false;
  if (ended) { b.endedAt = typeof today === 'function' ? today() : kcYMD(new Date()); delete b.keepActive; }
  else { delete b.endedAt; b.keepActive = true; }
  save(K.bills, BILLS);
  return true;
}
