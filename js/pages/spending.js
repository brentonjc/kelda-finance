// ═══════════════════════════════════════════════════════════════
//  spending.js — the calm Spending page (Transactions, redesigned)
// ───────────────────────────────────────────────────────────────
//  Leads with the year's everyday spending against its budget, then
//  how many transactions still need a category, a month-by-month
//  chart, and the list grouped by month. Tapping a transaction opens
//  the existing editor (openTxModal). "Year in review" folds in the
//  Graphs page's story: categories against budget and last year.
//  Figures come from js/core.js (kcPeriod, kcTotals, kcPeriodBudget),
//  the same ones Home and Budget use. The classic list stays one tap
//  away, and renderTx() still draws it when it's chosen.
// ═══════════════════════════════════════════════════════════════

K.spendPref = 'cff_spend_pref';   // { sel:{mode,year}|null, classic:bool }

var SP_PAGE = 60;                          // rows drawn before "Show more"
var _spF = { q: '', cat: '', acct: '', month: '' };   // this visit's filters
var _spShown = SP_PAGE;

function spPref() {
  var p = load(K.spendPref) || {};
  return { sel: p.sel || null, classic: !!p.classic };
}
function spSavePref(p) { save(K.spendPref, p); }
function spUsesClassic() { return spPref().classic; }
function spEsc(s) { return typeof esc === 'function' ? esc(s) : String(s == null ? '' : s); }
function spJs(s) { return typeof jsq === 'function' ? jsq(s) : String(s == null ? '' : s); }
function spMoney(n) { return '<span class="kf-amt">' + (typeof fmtWhole === 'function' ? fmtWhole(n) : '$' + Math.round(n)) + '</span>'; }
function spCents(n) { return '<span class="kf-amt">' + (typeof fmt === 'function' ? fmt(n) : '$' + Number(n).toFixed(2)) + '</span>'; }
var SP_CHEV = '<svg class="c-chev" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function spMonthName(ym, style) { return new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleString('en-AU', { month: style || 'long' }); }
function spDayLabel(ds) { var d = new Date(String(ds) + 'T00:00:00'); return isNaN(d) ? String(ds || '') : d.getDate() + ' ' + d.toLocaleString('en-AU', { month: 'short' }); }

function spPeriod() {
  var p = spPref();
  if (p.sel) return kcPeriod(p.sel.mode, p.sel.year);
  return kcLastFullPeriod(kcPeriodMode());
}
function spPick(mode, year) {
  var p = spPref(); p.sel = { mode: mode, year: Number(year) }; spSavePref(p);
  _spF.month = ''; _spShown = SP_PAGE; spRender();
}
function spSetMode(mode) { if (typeof kcSetPeriodMode === 'function') kcSetPeriodMode(mode); var p = spPref(); p.sel = null; spSavePref(p); _spF.month = ''; spRender(); }
function spClassic(on) {
  var p = spPref(); p.classic = !!on; spSavePref(p);
  if (typeof renderTx === 'function') renderTx();
}

function spCatOf(t) {
  var c = t.catId || (typeof catIdFor === 'function' && t.category ? catIdFor(t.category) : '') || '';
  var known = (LCATS || []).some(function(x) { return x.id === c; });
  return known ? c : '';
}
function spIsUnsorted(t) {
  if (t.type !== 'expense' || (typeof kcIsTransferTx === 'function' && kcIsTransferTx(t))) return false;
  var c = spCatOf(t);
  return !c || c === 'other';
}
function spCatName(t) {
  if (typeof kcIsTransferTx === 'function' && kcIsTransferTx(t)) return 'Transfer';
  var c = spCatOf(t);
  if (!c || c === 'other') return t.type === 'income' ? 'Income' : 'Not sorted';
  var o = (LCATS || []).find(function(x) { return x.id === c; });
  return o ? o.name : c;
}

// The period's transactions for the active profile, newest first, with this visit's
// filters applied. Transfers are listed (labelled) but never counted as spending.
function spList(period) {
  var months = {}; period.months.forEach(function(m) { months[m] = true; });
  var q = _spF.q.toLowerCase();
  return (TX || []).filter(function(t) {
    if (!t || !months[String(t.date || '').slice(0, 7)]) return false;
    if (typeof kcProfileFilter === 'function' && !kcProfileFilter(t)) return false;
    if (_spF.month && String(t.date).slice(0, 7) !== _spF.month) return false;
    if (_spF.cat === 'unsorted') { if (!spIsUnsorted(t)) return false; }
    else if (_spF.cat && spCatOf(t) !== _spF.cat) return false;
    if (_spF.acct && typeof txAcctKey === 'function' && txAcctKey(t) !== _spF.acct) return false;
    if (q && ((t.name || '') + ' ' + (t.description || '') + ' ' + (t.category || '')).toLowerCase().indexOf(q) === -1) return false;
    return true;
  }).sort(function(a, b) { return String(b.date).localeCompare(String(a.date)) || (b.id || 0) - (a.id || 0); });
}
function spFiltered() { return !!(_spF.q || _spF.cat || _spF.acct || _spF.month); }

function spBudget(period, tot) {
  var full = 0, target = 0, spent = 0;
  kcBudgetedCats(period).forEach(function(id) {
    var b = kcPeriodBudget(id, period);
    if (!(b.full > 0)) return;
    full += b.full;
    target += (period.complete || b.lumpy) ? b.full : b.toDate;
    spent += tot.byCat[id] || 0;
  });
  return { full: full, target: target, spent: spent };
}

// One plain sentence about the year, for the chart and Year in review.
function spYearSentence(period, tot) {
  var ms = period.months.filter(function(m) { return tot.byMonth[m] && tot.byMonth[m].spent > 0; });
  if (!ms.length) return 'No spending recorded in ' + period.label + ' yet.';
  var top = ms.slice().sort(function(a, b) { return tot.byMonth[b].spent - tot.byMonth[a].spent; })[0];
  var avg = tot.spent / ms.length;
  var s = spMonthName(top) + ' was the highest month, at ' + (typeof fmtWhole === 'function' ? fmtWhole(tot.byMonth[top].spent) : Math.round(tot.byMonth[top].spent));
  if (ms.length > 1) s += ', against an average of ' + (typeof fmtWhole === 'function' ? fmtWhole(avg) : Math.round(avg)) + ' a month';
  return s + '.';
}

function spRender() {
  var host = document.getElementById('spend-calm');
  var classic = document.getElementById('tx-classic');
  if (!host || typeof kcPeriod !== 'function') return false;
  if (spUsesClassic()) { host.hidden = true; if (classic) classic.hidden = false; return false; }
  host.hidden = false; if (classic) classic.hidden = true;
  try { if (typeof migrateTxCategories === 'function') migrateTxCategories(); } catch (e) {}
  var hide = typeof hmPref === 'function' && hmPref().hide;
  var p = spPeriod(), mode = p.mode;
  var periods = kcPeriodsWithData(mode, TX).slice(0, 4);
  if (!periods.some(function(x) { return x.year === p.year; })) periods.push(p);
  var tot = kcTotals(p);
  var B = spBudget(p, tot);
  var unsorted = (TX || []).filter(function(t) {
    return p.months.indexOf(String(t.date || '').slice(0, 7)) !== -1 && (typeof kcProfileFilter !== 'function' || kcProfileFilter(t)) && spIsUnsorted(t);
  }).length;
  var h = '';

  h += '<div class="c-head"><h1>Spending</h1><div class="c-tools">'
    + '<div class="c-seg" role="group" aria-label="Year to show">'
    + periods.map(function(x) { return '<button aria-pressed="' + (x.year === p.year) + '" onclick="spPick(\'' + mode + '\',' + Number(x.year) + ')">' + spEsc(x.label) + '</button>'; }).join('')
    + '</div>'
    + '<button class="c-link" onclick="spSetMode(\'' + (mode === 'fy' ? 'calendar' : 'fy') + '\')">' + (mode === 'fy' ? 'Show calendar years' : 'Show financial years') + '</button>'
    + '<button class="c-link" onclick="openTxModal()">Add</button>'
    + '<button class="c-link" onclick="go(\'upload\')">Import</button>'
    + '</div></div>';

  // Hero: everyday spending against the budget
  h += '<section aria-label="Spending this year"><p class="c-label">' + spEsc((p.current ? 'Everyday spending so far in ' : 'Everyday spending in ') + p.label) + '</p>'
    + '<p class="c-big num">' + spMoney(tot.spent) + '</p>';
  if (B.full > 0) {
    var left = B.target - B.spent;
    h += '<p class="c-chg">' + (left >= 0 ? '<span class="c-ok">' + spMoney(left) + ' under</span>' : '<span class="c-bad">' + spMoney(-left) + ' over</span>')
      + ' your ' + (p.complete ? spEsc(p.label) + ' budget' : 'budget to date') + '</p>';
  } else {
    h += '<p class="c-chg"><button class="c-link" onclick="go(\'bva\')">Set a yearly budget</button></p>';
  }
  h += '</section>';

  // Sorting prompt
  if (unsorted) {
    h += '<div class="c-list sp-sort"><button class="c-row" onclick="spFilter(\'cat\',\'unsorted\')"><span><span class="t">' + unsorted + ' transaction' + (unsorted === 1 ? '' : 's') + ' to sort</span>'
      + '<span class="d">Give them a category so the budget and Home are complete</span></span><span class="r">Sort</span>' + SP_CHEV + '</button></div>';
  }

  // Month chart: tap a month to see only that month
  var max = Math.max.apply(null, p.months.map(function(m) { return tot.byMonth[m].spent; }).concat([1]));
  h += '<section class="c-sec" aria-label="Spending by month"><h2>By month <small>tap a month to see it</small></h2><div class="c-panel">'
    + '<div class="c-mbars sp-bars">'
    + p.months.map(function(m) {
        var v = tot.byMonth[m].spent;
        return '<button type="button" aria-pressed="' + (_spF.month === m) + '" aria-label="' + spEsc(spMonthName(m) + ' ' + m.slice(0, 4)) + ': ' + spEsc(typeof fmtWhole === 'function' ? fmtWhole(v) : v) + '" onclick="spFilter(\'month\',\'' + m + '\')"><i style="height:' + (v / max * 100).toFixed(1) + '%"></i></button>';
      }).join('')
    + '</div><div class="c-mlab"><span>' + spMonthName(p.months[0], 'short') + '</span><span>' + spMonthName(p.months[11], 'short') + '</span></div>'
    + '<p class="c-note">' + spEsc(spYearSentence(p, tot)) + '</p></div></section>';

  // Year in review (the Graphs page's story, a tap away)
  h += '<div class="c-list"><button class="c-row" onclick="spOpenReview()"><span><span class="t">Year in review</span><span class="d">Categories against budget and ' + 'last year' + '</span></span><span></span>' + SP_CHEV + '</button>'
    + '<button class="c-row" onclick="spOpenFilters()"><span><span class="t">Search and filter</span><span class="d">' + spEsc(spFilterSummary() || 'Find a payment, or narrow by category or account') + '</span></span><span></span>' + SP_CHEV + '</button></div>';

  // The list, grouped by month
  var list = spList(p);
  h += '<section class="c-sec" aria-label="Transactions">';
  if (spFiltered()) {
    var out = 0, inc = 0;
    list.forEach(function(t) { if (typeof kcIsTransferTx === 'function' && kcIsTransferTx(t)) return; var a = Math.abs(Number(t.amount) || 0); if (t.type === 'expense') out += a; else if (t.type === 'income') inc += a; });
    h += '<div class="sp-filter"><p>' + spEsc(spFilterSummary()) + ': ' + list.length + ' transaction' + (list.length === 1 ? '' : 's') + ', ' + spMoney(out) + ' out' + (inc ? ', ' + spMoney(inc) + ' in' : '') + '</p>'
      + '<button class="c-link" onclick="spClearFilters()">Show all</button></div>';
  }
  if (!list.length) {
    h += '<div class="c-panel c-empty"><p>' + (spFiltered() ? 'Nothing matches.' : 'No transactions in ' + spEsc(p.label) + ' yet.') + '</p>'
      + (spFiltered() ? '' : '<button class="btn btn-primary" onclick="go(\'upload\')">Import a bank file</button>') + '</div>';
  } else {
    var shown = list.slice(0, _spShown), cur = '';
    shown.forEach(function(t) {
      var ym = String(t.date).slice(0, 7);
      if (ym !== cur) {
        if (cur) h += '</div>';
        cur = ym;
        var mt = tot.byMonth[ym] ? tot.byMonth[ym].spent : 0;
        h += '<h2 class="sp-month">' + spEsc(spMonthName(ym) + ' ' + ym.slice(0, 4)) + (spFiltered() ? '' : ' <small>' + spMoney(mt) + '</small>') + '</h2><div class="c-list">';
      }
      var tr = typeof kcIsTransferTx === 'function' && kcIsTransferTx(t);
      var amt = Math.abs(Number(t.amount) || 0);
      var sign = t.type === 'income' ? '+' : '−';
      h += '<button class="c-row sp-tx' + (spIsUnsorted(t) ? ' sp-unsorted' : '') + (tr ? ' sp-transfer' : '') + '" onclick="openTxModal(' + Number(t.id) + ')">'
        + '<span><span class="t">' + spEsc(t.name || t.description || 'Transaction') + '</span><span class="d">' + spEsc(spCatName(t) + ' · ' + spDayLabel(t.date)) + '</span></span>'
        + '<span class="r num' + (t.type === 'income' && !tr ? ' c-ok' : '') + '">' + sign + spCents(amt) + '</span>' + SP_CHEV + '</button>';
    });
    h += '</div>';
    if (list.length > _spShown) h += '<div class="c-actions"><button class="btn btn-ghost" onclick="spMore()">Show ' + Math.min(SP_PAGE, list.length - _spShown) + ' more of ' + (list.length - _spShown) + '</button></div>';
  }
  h += '</section>';

  h += '<p class="c-note sp-foot"><button class="c-link" onclick="spClassic(true)">Use the classic list</button> for bulk edits, selecting several transactions or re-categorising.</p>';

  host.className = 'calm sp' + (hide ? ' kf-hide' : '');
  host.innerHTML = h;
  return true;
}

function spMore() { _spShown += SP_PAGE; spRender(); }
function spFilter(key, val) {
  if (key === 'month' && _spF.month === val) val = '';   // a second tap shows the whole year again
  _spF[key] = val; _spShown = SP_PAGE; spRender();
  var s = document.querySelector && document.querySelector('#spend-calm .sp-filter, #spend-calm .sp-month');
  if (s && s.scrollIntoView) s.scrollIntoView({ block: 'start', behavior: 'smooth' });
}
function spClearFilters() { _spF = { q: '', cat: '', acct: '', month: '' }; _spShown = SP_PAGE; spRender(); }
function spFilterSummary() {
  var parts = [];
  if (_spF.month) parts.push(spMonthName(_spF.month) + ' ' + _spF.month.slice(0, 4));
  if (_spF.cat === 'unsorted') parts.push('Not sorted');
  else if (_spF.cat) { var c = (LCATS || []).find(function(x) { return x.id === _spF.cat; }); parts.push(c ? c.name : _spF.cat); }
  if (_spF.acct && typeof txAcctLabelFor === 'function') parts.push(txAcctLabelFor(_spF.acct));
  if (_spF.q) parts.push('“' + _spF.q + '”');
  return parts.join(' · ');
}

// ── Sheets ─────────────────────────────────────────────────────
function spSheet(html) {
  var old = document.getElementById('sp-sheet');
  if (old) { try { old.close(); } catch (e) {} old.remove(); }
  var d = document.createElement('dialog');
  d.id = 'sp-sheet'; d.className = 'c-sheet calm';
  d.setAttribute('aria-labelledby', 'sp-sheet-title');
  d.innerHTML = '<div class="c-sheet-in">' + html + '</div>';
  d.addEventListener('close', function() { setTimeout(function() { d.remove(); }, 0); });
  document.body.appendChild(d);
  if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  return d;
}
function spCloseSheet() { var d = document.getElementById('sp-sheet'); if (d) { try { d.close(); } catch (e) { d.remove(); } } }

function spOpenFilters() {
  var cats = (LCATS || []).filter(function(c) { return c.id !== 'other' && c.id !== 'transfers'; })
    .map(function(c) { return '<option value="' + spEsc(c.id) + '"' + (_spF.cat === c.id ? ' selected' : '') + '>' + spEsc(c.name) + '</option>'; }).join('');
  var accts = typeof txAcctOptions === 'function' ? txAcctOptions([], _spF.acct, 'Any account') : '<option value="">Any account</option>';
  spSheet('<div class="c-sheet-hd"><h2 id="sp-sheet-title">Search and filter</h2><button class="c-link" type="button" onclick="spCloseSheet()">Cancel</button></div>'
    + '<div class="c-field"><label for="sp-q">Search names and descriptions</label><input id="sp-q" type="search" value="' + spEsc(_spF.q) + '" autocomplete="off"></div>'
    + '<div class="c-field"><label for="sp-cat">Category</label><select id="sp-cat"><option value="">Any category</option><option value="unsorted"' + (_spF.cat === 'unsorted' ? ' selected' : '') + '>Not sorted</option>' + cats + '</select></div>'
    + '<div class="c-field"><label for="sp-acct">Account</label><select id="sp-acct">' + accts + '</select></div>'
    + '<div class="c-actions"><button class="btn btn-primary" type="button" onclick="spApplyFilters()">Show results</button><button class="btn btn-ghost" type="button" onclick="spCloseSheet();spClearFilters()">Clear</button></div>');
  var q = document.getElementById('sp-q');
  if (q) { q.focus(); q.addEventListener('keydown', function(e) { if (e.key === 'Enter') spApplyFilters(); }); }
}
function spApplyFilters() {
  _spF.q = ((document.getElementById('sp-q') || {}).value || '').trim();
  _spF.cat = (document.getElementById('sp-cat') || {}).value || '';
  _spF.acct = (document.getElementById('sp-acct') || {}).value || '';
  _spShown = SP_PAGE; spCloseSheet(); spRender();
}

// Year in review: the year in one sentence, then each category against its budget and
// the same period a year before (like for like: a year to date is compared with the
// same months of the year before).
function spReviewRows(p) {
  var tot = kcTotals(p);
  var prevP = kcPeriod(p.mode, p.year - 1);
  var prev = kcTotals(prevP);
  var elapsed = p.complete ? 12 : Math.max(1, p.monthsElapsed || 1);
  var prevLike = {};
  prevP.months.slice(0, elapsed).forEach(function(m, i) { prevLike[m] = true; });
  var prevByCat = {};
  (typeof kcCountedTx === 'function' ? kcCountedTx() : []).forEach(function(t) {
    if (t.type !== 'expense' || !prevLike[String(t.date || '').slice(0, 7)]) return;
    var c = spCatOf(t) || 'other';
    prevByCat[c] = (prevByCat[c] || 0) + Math.abs(Number(t.amount) || 0);
  });
  var ids = {};
  Object.keys(tot.byCat).forEach(function(k) { ids[k] = true; });
  kcBudgetedCats(p).forEach(function(k) { ids[k] = true; });
  var rows = Object.keys(ids).map(function(id) {
    var c = (LCATS || []).find(function(x) { return x.id === id; });
    var b = kcPeriodBudget(id, p);
    var target = (p.complete || b.lumpy) ? b.full : b.toDate;
    return { id: id, name: c ? c.name : id, spent: tot.byCat[id] || 0, target: target, prev: prevByCat[id] || 0 };
  }).filter(function(r) { return r.spent > 0 || r.target > 0; })
    .sort(function(a, b) { return b.spent - a.spent; });
  if (tot.uncategorised > 0) rows.push({ id: 'unsorted', name: 'Not sorted', spent: tot.uncategorised, target: 0, prev: prevByCat.other || 0 });
  return { tot: tot, rows: rows, prevLabel: p.complete ? String(prevP.label) : prevP.label + ' to the same month', prevTotal: prev.spent };
}
function spOpenReview() {
  var p = spPeriod(), R = spReviewRows(p);
  var rows = R.rows.map(function(r) {
    var budget = r.target > 0 ? (r.spent <= r.target ? '<span class="c-ok">' + spMoney(r.target - r.spent) + ' under budget</span>' : '<span class="c-bad">' + spMoney(r.spent - r.target) + ' over budget</span>') : 'No budget';
    var vs = r.prev > 0 ? ' · ' + (r.spent >= r.prev ? 'up ' : 'down ') + Math.round(Math.abs(r.spent - r.prev) / r.prev * 100) + '% on ' + spEsc(R.prevLabel) : '';
    return '<button class="c-row" onclick="spCloseSheet();spFilter(\'cat\',\'' + spJs(r.id) + '\')"><span><span class="t">' + spEsc(r.name) + '</span><span class="d">' + budget + vs + '</span></span>'
      + '<span class="r num">' + spMoney(r.spent) + '</span>' + SP_CHEV + '</button>';
  }).join('');
  spSheet('<div class="c-sheet-hd"><h2 id="sp-sheet-title">' + spEsc(p.label) + ' in review</h2><button class="c-link" type="button" onclick="spCloseSheet()">Done</button></div>'
    + '<p>' + spEsc(spYearSentence(p, R.tot)) + ' You spent ' + spMoney(R.tot.spent) + (R.tot.income ? ' and received ' + spMoney(R.tot.income) : '') + '.</p>'
    + (rows ? '<div class="c-list">' + rows + '</div>' : '<div class="c-panel c-empty">No spending in ' + spEsc(p.label) + '.</div>')
    + '<div class="c-actions"><button class="btn btn-ghost" type="button" onclick="spCloseSheet();go(\'bva\')">Open Budget</button>'
    + '<button class="btn btn-ghost" type="button" onclick="spCloseSheet();go(\'insights\')">More charts</button></div>');
}
