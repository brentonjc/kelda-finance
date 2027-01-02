// ══════════════════════════════════════════════════════════════
// NET WORTH — the one calculation every page reads
// ══════════════════════════════════════════════════════════════
// History is worked out from dated balances each time it's needed; no totals are saved.
// A total saved on a day when something was missing stayed wrong for good, and pages
// that recalculated it disagreed with pages that didn't.
//
// How one asset or debt gets its value for a month:
//   the month we're in    its current balance
//   before its start      0 (a mortgage starts with its property, never earlier)
//   recorded that month   the recorded balance
//   after a record        the last recorded balance, carried forward
//   before any record     the earliest balance known (an estimate)
// A month is marked estimated when a balance was filled in from a later one, or carried
// forward for longer than NW_STALE allows. Cash moves too much to guess backwards, so
// months before the first cash balance have no total at all.

var NW_STALE = { bank: 3, super_: 6, property: 12, equities: 3, liabilities: 3 }; // months
var NW_MAX_MONTHS = 240;
var NW_LABELS = { bank: 'cash', super_: 'super', property: 'property', equities: 'equities', liabilities: 'debts' };

// ── Months ────────────────────────────────────────────────────
function _nwCurrentMonth() {
  var d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}
function _nwTodayISO() { return _nwCurrentMonth() + '-' + String(new Date().getDate()).padStart(2, '0'); }
function _nwIdx(mo) { return Number(mo.slice(0, 4)) * 12 + Number(mo.slice(5, 7)) - 1; }
function _nwFromIdx(i) { return Math.floor(i / 12) + '-' + String(i % 12 + 1).padStart(2, '0'); }
function _nwMonthEnd(mo) {
  return mo + '-' + String(new Date(Number(mo.slice(0, 4)), Number(mo.slice(5, 7)), 0).getDate()).padStart(2, '0');
}
function _nwIsMonth(mo) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(mo || ''); }
// Months of a { 'YYYY-MM': value } map that hold a value, oldest first
function _nwMonths(points) {
  return Object.keys(points || {}).filter(function(m) {
    return _nwIsMonth(m) && points[m] !== null && points[m] !== '' && !isNaN(Number(points[m]));
  }).sort();
}

// ── One asset or debt at one month ────────────────────────────
// item: { points: { 'YYYY-MM': value }, start: 'YYYY-MM' or null, current: value now }
// Returns { value, est }.
function nwItemAt(item, mo, curMo, stale) {
  if (mo === curMo) return { value: Number(item.current) || 0, est: false };
  if (item.start && mo < item.start) return { value: 0, est: false };
  var ms = _nwMonths(item.points), last = null, next = null;
  ms.forEach(function(m) {
    if (item.start && m < item.start) return;
    if (m <= mo) last = m; else if (next === null && m < curMo) next = m;
  });
  if (last) return { value: Number(item.points[last]), est: _nwIdx(mo) - _nwIdx(last) > stale };
  return { value: next ? Number(item.points[next]) : (Number(item.current) || 0), est: true };
}

// ── Property and debts ────────────────────────────────────────
function _nwProps() {
  if (typeof MORTGAGE === 'undefined' || !MORTGAGE) return [];
  if (Array.isArray(MORTGAGE.properties) && MORTGAGE.properties.length) return MORTGAGE.properties;
  return (MORTGAGE.homeValue || MORTGAGE.balance) ? [MORTGAGE] : [];
}
function _nwLinkedLiab(p) {
  if (!p.linkedLiabilityId || typeof LIABILITIES === 'undefined') return null;
  return LIABILITIES.find(function(l) { return l.id === p.linkedLiabilityId; }) || null;
}
// When a property, and so the mortgage on it, starts to count. One with no date waits for the
// earliest property that has one, or its own first recorded value or loan balance if that's
// sooner. Older data may only have the date outside the properties list.
function _nwPropStart(p) {
  var l = _nwLinkedLiab(p), own = p.acquiredDate || (l && l.openedDate);
  if (own) return own.slice(0, 7);
  var first = _nwProps().map(function(x) { return x.acquiredDate; }).filter(Boolean).sort()[0] || MORTGAGE.acquiredDate;
  if (!first) return null;
  var grid = (typeof LIAB_MONTHLY !== 'undefined' && LIAB_MONTHLY) || {}, starts = [first.slice(0, 7)];
  [(load(K.propMonthly) || {})[nwPropKey(p)], grid[liabMortgageId(p)], l && grid[l.id]].forEach(function(points) {
    starts = starts.concat(_nwMonths(points).filter(function(m) { return Number(points[m]) > 0; }));
  });
  return starts.sort()[0];
}
function nwPropKey(p) { return p.id !== undefined && p.id !== null ? String(p.id) : 'primary'; }

function _nwPropertyItems() {
  var saved = load(K.propMonthly) || {};
  return _nwProps().map(function(p) {
    return { current: Number(p.homeValue) || 0, start: _nwPropStart(p), points: saved[nwPropKey(p)] || {} };
  });
}

function _nwDebtItems() {
  var out = [], grid = (typeof LIAB_MONTHLY !== 'undefined' && LIAB_MONTHLY) || {};
  liabAllMortgages().forEach(function(m) {
    out.push({ current: m.balance, start: _nwPropStart(m.prop), points: grid[m.id] || {} });
  });
  (typeof LIABILITIES !== 'undefined' ? LIABILITIES : []).forEach(function(l) {
    var prop = _nwProps().find(function(p) { return p.linkedLiabilityId === l.id; });
    // A linked loan may have balances from before it was linked, under the property's own id
    var points = prop ? Object.assign({}, grid[liabMortgageId(prop)], grid[l.id]) : (grid[l.id] || {});
    // With no opening date, a debt starts when it was added or first had a balance recorded
    var start = prop ? _nwPropStart(prop)
      : ((l.openedDate || l.startDate || '').slice(0, 7) ||
         [_nwMonths(points)[0], (l.createdAt || '').slice(0, 7)].filter(Boolean).sort()[0] || null);
    out.push({ current: Number(l.balance) || 0, start: start, points: points });
  });
  return out;
}

function _nwSum(items, mo, curMo, stale) {
  var t = { value: 0, est: false };
  items.forEach(function(it) {
    var v = nwItemAt(it, mo, curMo, stale);
    t.value += v.value;
    if (v.est && v.value) t.est = true;
  });
  return t;
}

// ── Super ─────────────────────────────────────────────────────
function _nwSuperAccts(person) { return (typeof SUPER_ACCTS !== 'undefined' && SUPER_ACCTS && SUPER_ACCTS[person]) || []; }
// A person's super now: their accounts, or the single balance field if they've added none
function nwSuperPerson(person) {
  var accts = _nwSuperAccts(person);
  if (accts.length) return accts.reduce(function(s, a) { return s + (Number(a.balance) || 0); }, 0);
  var d = (typeof SUPER !== 'undefined' && SUPER) ? SUPER[person === 'brenton' ? 'b' : 's'] : null;
  return (d && Number(d.balance)) || 0;
}
// Where a person's single balance field is recorded in SUPER_MONTHLY
function nwSuperSingleId(person) { return 'single_' + person; }
// A person's super is recorded per account, or as one figure: their single balance field, or
// the household totals older versions kept (where 0 meant "no accounts"). A month uses whichever
// was recorded that month, accounts first; other months use the nearest month that has either.
function _nwSuperHist(person, superHist) {
  var accts = _nwSuperAccts(person), grid = {}, single = {};
  accts.forEach(function(a) { _nwMonths(SUPER_MONTHLY[a.id]).forEach(function(m) { grid[m] = true; }); });
  Object.keys(superHist).forEach(function(m) {
    var v = superHist[m] && Number(superHist[m][person]);
    if (_nwIsMonth(m) && v > 0) single[m] = v;
  });
  var own = SUPER_MONTHLY[nwSuperSingleId(person)];
  _nwMonths(own).forEach(function(m) { single[m] = Number(own[m]); });
  return { person: person, accts: accts, grid: grid, single: single, months: Object.keys(Object.assign({}, grid, single)).sort() };
}
function _nwSuperAt(mo, curMo, ctx) {
  var t = { value: 0, est: false };
  ctx.superPeople.forEach(function(h) {
    var now = nwSuperPerson(h.person), last = null, next = null;
    if (mo === curMo) { t.value += now; return; }
    h.months.forEach(function(m) { if (m <= mo) last = m; else if (next === null && m < curMo) next = m; });
    var use = last || next, value = now, est = !last || _nwIdx(mo) - _nwIdx(last) > NW_STALE.super_;
    if (use && !h.grid[use]) value = h.single[use];
    else if (use) {
      value = 0;
      h.accts.forEach(function(a) {
        var v = nwItemAt({ current: a.balance, start: null, points: SUPER_MONTHLY[a.id] || {} }, use, curMo, NW_STALE.super_);
        value += v.value;
        if (v.est && v.value) est = true;
      });
    }
    t.value += value;
    if (est && value) t.est = true;
  });
  return t;
}

// ── Equities ──────────────────────────────────────────────────
// Cost of what was held at the end of a month, for months with no recorded portfolio value.
// Null if nothing was held yet.
function _eqCostBasisForMonth(mo) {
  if (typeof EQUITIES === 'undefined' || !EQUITIES.length) return null;
  var moEnd = new Date(_nwMonthEnd(mo) + 'T00:00:00');
  var anyHolding = false, total = 0;
  EQUITIES.forEach(function(h) {
    var type = h.type || 'stock', startStr = h.purchaseDate || h.grantDate || '';
    var startDate = new Date(startStr + 'T00:00:00');
    if (!startStr || isNaN(startDate.getTime()) || startDate > moEnd) return;
    anyHolding = true;
    var sales = (h.sales || []).filter(function(s) { return s.date && new Date(s.date + 'T00:00:00') <= moEnd; });
    var sold = sales.reduce(function(a, s) { return a + (parseFloat(s.qty) || 0); }, 0);
    var price = parseFloat(h.currentPrice) || 0;
    if (type === 'bond') {
      var saleVal = sales.reduce(function(a, s) { return a + (parseFloat(s.qty) || 0) * (parseFloat(s.price) || 0); }, 0);
      total += Math.max(0, (parseFloat(h.purchasePrice) || 0) - saleVal);
    } else if (type === 'rsu' || type === 'option') {
      var strike = type === 'option' ? (parseFloat(h.strikePrice) || 0) : 0;
      total += Math.max(0, _eqVestCalcAt(h, moEnd) - sold) * Math.max(0, price - strike);
    } else {
      total += Math.max(0, (parseFloat(h.qty) || 0) - sold) * (parseFloat(h.cost) || price);
    }
  });
  return anyHolding ? total : null;
}

// Units of an RSU or option grant vested by a date
function _eqVestCalcAt(h, asOfDate) {
  return eqVestCalc(h).schedule.reduce(function(s, v) { return s + (v.date <= asOfDate ? v.units : 0); }, 0);
}

function _nwEquityNow(ctx) {
  if (typeof EQUITIES !== 'undefined' && EQUITIES.length) return eqTotalEquitiesValue();
  // Only monthly portfolio values are recorded, no holdings
  var ms = _nwMonths(ctx.eqGrid);
  return ms.length ? Number(ctx.eqGrid[ms[ms.length - 1]]) : 0;
}
function _nwEquityAt(mo, curMo, ctx) {
  if (mo === curMo) return { value: _nwEquityNow(ctx), est: false };
  var ms = _nwMonths(ctx.eqPoints).filter(function(m) { return m <= mo; });
  var last = ms[ms.length - 1];
  if (last) return { value: Number(ctx.eqPoints[last]), est: _nwIdx(mo) - _nwIdx(last) > NW_STALE.equities };
  // Nothing recorded by then: cost of what was held, 0 before the first purchase
  if (ctx.eqStart) { var cost = mo < ctx.eqStart ? 0 : _eqCostBasisForMonth(mo) || 0; return { value: cost, est: !!cost }; }
  // No purchase dates to go by
  var next = _nwMonths(ctx.eqPoints).filter(function(m) { return m < curMo; })[0];
  var v = next ? Number(ctx.eqPoints[next]) : _nwEquityNow(ctx);
  return { value: v, est: !!v };
}

// ── Cash ──────────────────────────────────────────────────────
// tx.account as saved by the add-transaction form → Cash Tracker account
var NW_TX_ACCT = { brenton: 'sav1', shelley: 'sav2' };
function _nwIsSavings(a) {
  return /saving|term deposit|investment/i.test(a.acctType || '') || (!a.acctType && /^sav\d$/.test(a.id));
}

// Transactions that move cash, with the account each belongs to (null = not known)
function _nwCashTx(accts) {
  var ids = {}, legs = {}, byId = {};
  accts.forEach(function(a) { ids[a.id] = true; });
  (typeof TRANSFERS !== 'undefined' ? TRANSFERS : []).forEach(function(tr) {
    var a = tr.debitTxId !== undefined ? tr.debitTxId : tr.txIdA, b = tr.creditTxId !== undefined ? tr.creditTxId : tr.txIdB;
    legs[a] = b; legs[b] = a;
  });
  function acctOf(t) { var id = NW_TX_ACCT[t.account] || t.account; return ids[id] ? id : null; }
  (TX || []).forEach(function(t) { byId[t.id] = t; });
  var out = [];
  (TX || []).forEach(function(t) {
    if (!t.date || (t.type !== 'income' && t.type !== 'expense')) return;
    // A purchase on a card or loan changes that debt, not cash
    if (String(t.account || '').indexOf('liab:') === 0) return;
    var acct = acctOf(t);
    var isLeg = legs[t.id] !== undefined;
    if (isLeg || t.catId === 'transfers' || (t.category || '').toLowerCase() === 'transfers') {
      // Moving money between accounts only matters when both are known: one may have a
      // newer balance that already includes it
      var other = isLeg ? byId[legs[t.id]] : null;
      if (!acct || !other || !acctOf(other)) return;
    }
    out.push({ date: t.date, acct: acct, amount: (t.type === 'income' ? 1 : -1) * (Number(t.amount) || 0) });
  });
  return out;
}

// Cash at the end of a month, or today for the current month. Accounts without a balance for
// the month carry their last one forward, plus the transactions since. Each transaction is
// only added if its own account's balance is older than it. Transactions with no account count
// from the newest balance among the everyday accounts, so updating savings doesn't drop them.
function _nwCashAt(mo, curMo, ctx) {
  var out = { value: 0, recorded: 0, moved: 0, est: false, known: false, rows: [], noRate: [] };
  var upTo = mo === curMo ? ctx.today : _nwMonthEnd(mo);
  var asOf = {}, rate = {}, all = [], everyday = [];
  ctx.accts.forEach(function(a) {
    var b = ctAudBalanceAt(a.id, mo);
    out.rows.push({ id: a.id, value: b.value, month: b.month, carried: b.carried, noRate: b.noRate, currency: b.currency });
    if (!b.month) return;
    out.known = true;
    if (b.noRate) { out.noRate.push(a.id); return; }
    out.recorded += b.value;
    if (b.value && _nwIdx(mo) - _nwIdx(b.month) > NW_STALE.bank) out.est = true;
    var end = _nwMonthEnd(b.month), d = (ctx.dates[a.id] || {})[b.month];
    // A past month's balance is its closing one. The latest balance counts from the day it was taken.
    if (mo !== curMo && !b.carried) d = end;
    if (!d || d.slice(0, 7) !== b.month) d = end;
    asOf[a.id] = d; rate[a.id] = b.rate;
    all.push(d);
    if (!_nwIsSavings(ctx.acctInfo[a.id] || a)) everyday.push(d);
  });
  if (all.length) {
    var from = (everyday.length ? everyday : all).sort().pop();
    ctx.tx.forEach(function(t) {
      if (t.date > upTo) return;
      if (t.acct) { if (asOf[t.acct] && t.date > asOf[t.acct]) out.moved += t.amount * rate[t.acct]; }
      else if (t.date > from) out.moved += t.amount;
    });
  }
  out.value = out.recorded + out.moved;
  return out;
}

// ── Putting it together ───────────────────────────────────────
function _nwContext() {
  var ctx = { today: _nwTodayISO(), accts: (typeof CT_ACCTS !== 'undefined' && CT_ACCTS) || [], acctInfo: {},
    dates: (typeof CT_DATES !== 'undefined' && CT_DATES) || {} };
  (typeof ACCOUNTS !== 'undefined' && ACCOUNTS ? ACCOUNTS : []).forEach(function(a) { ctx.acctInfo[a.id] = a; });
  ctx.tx = _nwCashTx(ctx.accts);
  ctx.property = _nwPropertyItems();
  ctx.debts = _nwDebtItems();

  var superHist = load(K.superHist) || {};
  ctx.superPeople = ['brenton', 'shelley'].map(function(p) { return _nwSuperHist(p, superHist); });
  ctx.superMonths = ctx.superPeople[0].months.concat(ctx.superPeople[1].months);

  ctx.eqGrid = {};
  Object.keys((typeof EQ_MONTHLY !== 'undefined' && EQ_MONTHLY) || {}).forEach(function(m) {
    if (EQ_MONTHLY[m] && EQ_MONTHLY[m].closing !== undefined) ctx.eqGrid[m] = EQ_MONTHLY[m].closing;
  });
  ctx.eqPoints = Object.assign({}, load(K.eqHist) || {}, ctx.eqGrid);
  ctx.eqStart = null;
  var undated = false;
  (typeof EQUITIES !== 'undefined' ? EQUITIES : []).forEach(function(h) {
    var d = (h.purchaseDate || h.grantDate || '').slice(0, 7);
    if (!d) undated = true;
    else if (!ctx.eqStart || d < ctx.eqStart) ctx.eqStart = d;
  });
  // A portfolio value recorded before the first purchase doesn't count, then or carried forward.
  // With an undated holding the first purchase isn't known, so recorded values stand.
  if (ctx.eqStart && !undated) Object.keys(ctx.eqPoints).forEach(function(m) { if (m < ctx.eqStart) delete ctx.eqPoints[m]; });
  return ctx;
}

// Estimated tax owed (Tax (Beta)) at a date; 0 when the beta or its net worth switch is off
function _nwTaxAt(date) {
  try { return (typeof taxNetWorthDeduction === 'function') ? taxNetWorthDeduction(date) : 0; } catch (e) { return 0; }
}

function _nwMonthEntry(mo, curMo, ctx) {
  var cash = _nwCashAt(mo, curMo, ctx);
  var parts = {
    bank: cash,
    super_: _nwSuperAt(mo, curMo, ctx),
    property: _nwSum(ctx.property, mo, curMo, NW_STALE.property),
    equities: _nwEquityAt(mo, curMo, ctx),
    liabilities: _nwSum(ctx.debts, mo, curMo, NW_STALE.liabilities)
  };
  var tax = _nwTaxAt(mo === curMo ? ctx.today : _nwMonthEnd(mo));
  var total = cash.value + parts.super_.value + parts.property.value + parts.equities.value - parts.liabilities.value - tax;
  // No cash recorded yet this early on, though it is later: the total can't be known
  var known = cash.known || !ctx.hasCash || mo === curMo;
  var estParts = Object.keys(parts).filter(function(k) { return parts[k].est; });
  return {
    month: mo, netWorth: known ? Math.round(total * 100) / 100 : null,
    bank: known ? Math.round(cash.value) : null, super_: Math.round(parts.super_.value),
    property: Math.round(parts.property.value), equities: Math.round(parts.equities.value),
    liabilities: Math.round(parts.liabilities.value), tax: Math.round(tax),
    estimated: estParts.length > 0, estParts: estParts, cash: cash,
    cents: { equities: parts.equities.value, liabilities: parts.liabilities.value, tax: tax } // unrounded, for totals that add up
  };
}

// Every month from the first recorded balance to now, oldest first, with no months skipped.
// [] until something is recorded. netWorth and bank are null where cash isn't known.
function nwMonthly() {
  var ctx = _nwContext(), curMo = _nwCurrentMonth();
  var cashMonths = (typeof ctAllMonths === 'function') ? ctAllMonths().filter(_nwIsMonth) : [];
  ctx.hasCash = cashMonths.length > 0;
  var first = cashMonths.concat(ctx.superMonths, _nwMonths(ctx.eqPoints));
  ctx.property.concat(ctx.debts).forEach(function(it) {
    first = first.concat(_nwMonths(it.points).filter(function(m) { return !it.start || m >= it.start; }));
  });
  first = first.filter(function(m) { return m <= curMo; }).sort()[0];
  var now = _nwMonthEntry(curMo, curMo, ctx);
  if (!first) {
    return (now.bank || now.super_ || now.property || now.equities || now.liabilities) ? [now] : [];
  }
  var out = [];
  for (var i = Math.max(_nwIdx(first), _nwIdx(curMo) - NW_MAX_MONTHS); i < _nwIdx(curMo); i++) {
    out.push(_nwMonthEntry(_nwFromIdx(i), curMo, ctx));
  }
  out.push(now);
  return out;
}

// Today's figure and its parts. The last month of nwMonthly() is the same calculation.
function computeCurrentNetWorth() {
  var mo = _nwCurrentMonth();
  return _nwMonthEntry(mo, mo, _nwContext());
}

// "Estimated: super, property" for a month's tooltip or cell, '' if nothing was
function nwEstText(e) {
  return e && e.estimated ? 'Estimated: ' + e.estParts.map(function(k) { return NW_LABELS[k]; }).join(', ') : '';
}

// Chart.js line segments: dashed where either end is an estimate
function nwSegmentDash(monthly, c) {
  return monthly[c.p0DataIndex].estimated || monthly[c.p1DataIndex].estimated ? [5, 4] : undefined;
}

// ── Recording balances ────────────────────────────────────────
// Keeps a balance for a month in a { id: { 'YYYY-MM': value } } store. When this month's
// balance first changes and nothing older is recorded, the old balance is kept for last month,
// so the change doesn't rewrite the past.
function nwRecordPoint(store, id, mo, value, oldValue, start) {
  if (!store[id]) store[id] = {};
  var pts = store[id], prev = _nwFromIdx(_nwIdx(mo) - 1);
  if (mo === _nwCurrentMonth() && !_nwMonths(pts).some(function(m) { return m === mo; }) && Number(oldValue) > 0 && Number(oldValue) !== Number(value) &&
      !_nwMonths(pts).some(function(m) { return m < mo; }) && !(start && start > prev)) {
    pts[prev] = Number(oldValue);
  }
  pts[mo] = Number(value) || 0;
}

function nwRecordEqMonth(mo, totalValue) {
  var h = load(K.eqHist) || {};
  h[mo] = Math.round(totalValue || 0);
  save(K.eqHist, h);
}

// ── Old saved history ─────────────────────────────────────────
// Older versions saved a total per day. Keep one untouched copy, then stop using it.
function nwRetireSavedHistory() {
  var old = null;
  try { old = localStorage.getItem(K.nwHistOld); } catch (e) {}
  if (!old) return;
  if (!load(K.nwHistBackup) && !saveChecked(K.nwHistBackup, { retired: _nwTodayISO(), entries: load(K.nwHistOld) })) return;
  localStorage.removeItem(K.nwHistOld);
}

// Older versions also kept one household property value and mortgage balance per month
// ({ homeValue, balance }, 0 meaning "not entered"). That only says something about a single
// property, so give it to that property once, keep a copy, then stop using it.
function nwAdoptOldPropertyTotals() {
  var old = load(K.mortgageHist);
  if (!old) return;
  if (_nwProps().length === 1) {
    var p = _mortgageEnsureProps()[0], liab = _nwLinkedLiab(p), loanId = liab ? liab.id : liabMortgageId(p);
    var values = {}, loans = {}, saved = load(K.propMonthly) || {};
    Object.keys(old).filter(_nwIsMonth).forEach(function(mo) {
      if (Number((old[mo] || {}).homeValue) > 0) values[mo] = Number(old[mo].homeValue);
      if (Number((old[mo] || {}).balance) > 0) loans[mo] = Number(old[mo].balance);
    });
    saved[nwPropKey(p)] = Object.assign(values, saved[nwPropKey(p)]);
    LIAB_MONTHLY[loanId] = Object.assign(loans, LIAB_MONTHLY[loanId]);
    if (!saveChecked(K.propMonthly, saved) || !saveChecked(K.liabMonthly, LIAB_MONTHLY)) return;
  }
  if (!load(K.mortgageHistBackup) && !saveChecked(K.mortgageHistBackup, old)) return;
  localStorage.removeItem(K.mortgageHist);
}

// Drops every property's recorded values and loan balances, when mortgage details are cleared
function nwForgetProperties() {
  _nwProps().forEach(function(p) { delete LIAB_MONTHLY[liabMortgageId(p)]; });
  save(K.liabMonthly, LIAB_MONTHLY);
  localStorage.removeItem(K.propMonthly);
}
