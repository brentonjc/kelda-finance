// ══════════════════════════════════════════════════════════════
// BUDGET — the calm redesign
// One headline (spent of the year's budget), one bar per category with a marker for
// where even spending would be, and everything else in a sheet. Figures come from
// core.js, the same ones Home uses: annual budgets with history, and one rule for
// what counts as spending.
// ══════════════════════════════════════════════════════════════

var bvaPeriodSel = null;   // { mode, year } picked on the page; null = the default

// How many months of budget a year view should count (kept for older callers and tests).
// A past year gets all 12; the current year the months so far, this month pro-rated by day.
function bvaBudgetMonths(year, now) {
  now = now || new Date();
  var y = now.getFullYear();
  if (year !== y) return 12;
  var dim = new Date(y, now.getMonth() + 1, 0).getDate();
  return now.getMonth() + now.getDate() / dim;
}

function bvaEsc(s) { return typeof esc === 'function' ? esc(s) : String(s == null ? '' : s); }
function bvaMoney(n) { return typeof fmtWhole === 'function' ? fmtWhole(n) : '$' + Math.round(n); }
function bvaTxCat(t) { return t.catId || (typeof catIdFor === 'function' && t.category ? catIdFor(t.category) : '') || ''; }
function bvaCatName(id) { var c = (LCATS || []).find(function(x) { return x.id === id; }); return c ? c.name : id; }
var BVA_CHEV = '<svg class="c-chev" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function bvaCurrentPeriod() {
  var mode = bvaPeriodSel ? bvaPeriodSel.mode : kcPeriodMode();
  if (bvaPeriodSel) return kcPeriod(mode, bvaPeriodSel.year);
  return kcLastFullPeriod(mode);
}
function bvaPick(mode, year) { bvaPeriodSel = { mode: mode, year: Number(year) }; renderBVA(); }
function bvaSetMode(mode) { kcSetPeriodMode(mode); bvaPeriodSel = null; renderBVA(); }

// Rows for a period: each budgeted category with spending, budget and pace, plus
// categories that had spending but no budget
function bvaRows(period) {
  var tot = kcTotals(period);
  var ids = kcBudgetedCats(period);
  var rows = ids.map(function(id) {
    var b = kcPeriodBudget(id, period);
    var spent = tot.byCat[id] || 0;
    var target = period.complete || b.lumpy ? b.full : b.toDate;
    return { id: id, name: bvaCatName(id), spent: spent, full: b.full, toDate: b.toDate, lumpy: b.lumpy,
      target: target, left: target - spent, over: spent > target && target > 0 };
  }).filter(function(r) { return r.full > 0; });
  rows.sort(function(a, b) { return (b.spent - b.target) - (a.spent - a.target); });
  var unbudgeted = Object.keys(tot.byCat).filter(function(id) { return ids.indexOf(id) === -1; })
    .map(function(id) { return { id: id, name: bvaCatName(id), spent: tot.byCat[id] }; })
    .sort(function(a, b) { return b.spent - a.spent; });
  return { tot: tot, rows: rows, unbudgeted: unbudgeted };
}

function renderBVA() {
  var host = document.getElementById('bva-calm');
  if (!host || typeof kcPeriod !== 'function') return;
  try { if (typeof migrateTxCategories === 'function') migrateTxCategories(); } catch(e) {}
  var p = bvaCurrentPeriod();
  var mode = p.mode;
  var periods = kcPeriodsWithData(mode, TX).slice(0, 4);
  if (!periods.some(function(x) { return x.year === p.year; })) periods.push(p);
  var d = bvaRows(p);
  var budSpent = d.rows.reduce(function(s, r) { return s + r.spent; }, 0);
  var budFull = d.rows.reduce(function(s, r) { return s + r.full; }, 0);
  var budTarget = d.rows.reduce(function(s, r) { return s + r.target; }, 0);
  var unbSpent = d.unbudgeted.reduce(function(s, r) { return s + r.spent; }, 0);
  var h = '';

  h += '<div class="c-head"><h1>Budget</h1><div class="c-tools">'
    + '<div class="c-seg" role="group" aria-label="Year to show">'
    + periods.map(function(x) { return '<button aria-pressed="' + (x.year === p.year) + '" onclick="bvaPick(\'' + mode + '\',' + x.year + ')">' + bvaEsc(x.label) + '</button>'; }).join('')
    + '</div>'
    + '<button class="c-link" onclick="bvaSetMode(\'' + (mode === 'fy' ? 'calendar' : 'fy') + '\')">' + (mode === 'fy' ? 'Show calendar years' : 'Show financial years') + '</button>'
    + '<button class="c-link" onclick="bvaOpenEditAll()">Edit budgets</button>'
    + '</div></div>';

  if (!budFull) {
    h += '<div class="c-panel c-empty"><p>You haven’t set a budget for ' + bvaEsc(p.label) + ' yet.</p>'
      + '<button class="c-btn pri" onclick="bvaOpenEditAll()">Set yearly budgets</button></div>';
  } else {
    var left = budTarget - budSpent;
    var share = budFull ? Math.min(100, budSpent / budFull * 100) : 0;
    var mark = p.current ? Math.min(100, budTarget / budFull * 100) : null;
    h += '<section aria-label="Spending against budget"><p class="c-label">' + (p.current ? 'Spent so far in ' : 'Spent in ') + bvaEsc(p.label) + '</p>'
      + '<p class="c-big num kf-amt">' + bvaMoney(budSpent) + '</p>'
      + '<p class="c-chg">of ' + (p.current ? '<span class="kf-amt">' + bvaMoney(budTarget) + '</span> budgeted so far, ' : '') + '<span class="kf-amt">' + bvaMoney(budFull) + '</span>' + (p.current ? ' for the year' : ' budget') + ' · '
      + '<span class="' + (left >= 0 ? 'c-ok' : 'c-bad') + ' kf-amt">' + bvaMoney(Math.abs(left)) + (left >= 0 ? ' under' : ' over') + '</span></p>'
      + '<div class="c-meter" role="img" aria-label="' + Math.round(share) + '% of the budget spent"><i style="width:' + share.toFixed(1) + '%' + (left < 0 ? ';background:var(--danger)' : '') + '"></i>' + (mark != null ? '<b style="left:' + mark.toFixed(1) + '%"></b>' : '') + '</div>'
      + '<p class="c-note">' + bvaSummary(d.rows, p) + (unbSpent > 0 ? ' Another <span class="kf-amt">' + bvaMoney(unbSpent) + '</span> went on categories with no budget.' : '') + '</p></section>';

    h += '<section class="c-sec" aria-label="Categories"><h2>Categories <small>' + (p.current ? 'marker shows even spending to today' : bvaEsc(p.label)) + '</small></h2><div class="c-panel"><div class="c-bars">'
      + d.rows.map(function(r) {
        var w = r.full ? Math.min(100, r.spent / r.full * 100) : 0;
        var mk = p.current && !r.lumpy && r.full ? Math.min(100, r.toDate / r.full * 100) : null;
        var amt = r.over ? '<span class="c-bad kf-amt">' + bvaMoney(r.spent - r.target) + ' over</span>' : '<span class="kf-amt">' + bvaMoney(r.left) + ' left</span>';
        return '<button class="c-bar" onclick="bvaOpenCat(\'' + bvaEsc(r.id) + '\')" aria-label="' + bvaEsc(r.name) + ': ' + bvaMoney(r.spent) + ' of ' + bvaMoney(r.full) + '">'
          + '<span class="nm">' + bvaEsc(r.name) + '</span><span class="amt num">' + amt + '</span>'
          + '<span class="tr"><i class="' + (r.over ? 'over' : '') + '" style="width:' + w.toFixed(1) + '%"></i>' + (mk != null ? '<b style="left:' + mk.toFixed(1) + '%"></b>' : '') + '</span>'
          + '<span class="sub num"><span class="kf-amt">' + bvaMoney(r.spent) + '</span> of <span class="kf-amt">' + bvaMoney(r.full) + '</span>' + (r.lumpy ? ' · comes in lumps' : '') + '</span></button>';
      }).join('') + '</div></div></section>';
  }

  if (d.unbudgeted.length || d.tot.uncategorised > 0) {
    h += '<section class="c-sec" aria-label="Without a budget"><h2>No budget <small>' + bvaEsc(p.label) + '</small></h2><div class="c-list">';
    if (d.tot.uncategorised > 0) {
      h += '<button class="c-row" onclick="go(\'transactions\')"><span><span class="t">Not sorted</span><span class="d">' + d.tot.uncategorisedCount + ' transaction' + (d.tot.uncategorisedCount === 1 ? '' : 's') + ' with no category</span></span><span class="r num kf-amt">' + bvaMoney(d.tot.uncategorised) + '</span>' + BVA_CHEV + '</button>';
    }
    h += d.unbudgeted.map(function(r) {
      return '<button class="c-row" onclick="bvaOpenCat(\'' + bvaEsc(r.id) + '\')"><span><span class="t">' + bvaEsc(r.name) + '</span><span class="d">Set a budget</span></span><span class="r num kf-amt">' + bvaMoney(r.spent) + '</span>' + BVA_CHEV + '</button>';
    }).join('') + '</div></section>';
  }
  host.innerHTML = h;
  // The Hide amounts switch on Home applies here too
  try { host.classList.toggle('kf-hide', typeof hmPref === 'function' && hmPref().hide); } catch(e) {}
}

function bvaSummary(rows, p) {
  var over = rows.filter(function(r) { return r.over; }).length, under = rows.length - over;
  if (!rows.length) return '';
  if (p.current) return over ? over + ' of ' + rows.length + ' categories are ahead of budget so far.' : 'Every category is within its budget so far.';
  return under + ' categor' + (under === 1 ? 'y' : 'ies') + ' finished under budget' + (over ? ', ' + over + ' went over.' : '.');
}

// ── Sheets ──────────────────────────────────────────────────────
function bvaSheet(html) {
  var dlg = document.getElementById('bva-sheet');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'bva-sheet'; dlg.className = 'c-sheet calm';
    dlg.addEventListener('click', function(e) { if (e.target === dlg) dlg.close(); });
    document.body.appendChild(dlg);
  }
  dlg.innerHTML = '<div class="c-sheet-in">' + html + '</div>';
  if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
  return dlg;
}
function bvaCloseSheet() { var d = document.getElementById('bva-sheet'); if (d && d.open) d.close(); }

// A category's year: months against the monthly budget, the biggest payments, and its budget
function bvaOpenCat(id) {
  var p = bvaCurrentPeriod();
  var name = bvaCatName(id);
  var b = kcPeriodBudget(id, p);
  var tot = kcTotals(p);
  var months = p.months.map(function(m) {
    var spent = kcCountedTx().filter(function(t) { return t.type === 'expense' && String(t.date).slice(0, 7) === m && bvaTxCat(t) === id; })
      .reduce(function(s, t) { return s + Math.abs(Number(t.amount) || 0); }, 0);
    return { m: m, spent: spent, budget: kcMonthlyBudget(id, m) };
  });
  var max = Math.max.apply(null, months.map(function(x) { return Math.max(x.spent, x.budget); }).concat([1]));
  var avgBud = months.reduce(function(s, x) { return s + x.budget; }, 0) / 12;
  var top = kcCountedTx().filter(function(t) {
    var ym = String(t.date).slice(0, 7);
    return t.type === 'expense' && bvaTxCat(t) === id && p.months.indexOf(ym) !== -1;
  }).sort(function(a, c) { return Math.abs(c.amount) - Math.abs(a.amount); }).slice(0, 5);
  var spent = tot.byCat[id] || 0;
  var v = kcBudgetVersion(id, p.months[11]);
  var h = '<div class="c-sheet-hd"><h2>' + bvaEsc(name) + '</h2><button class="c-link" onclick="bvaCloseSheet()">Done</button></div>'
    + '<p class="c-sum"><span class="kf-amt">' + bvaMoney(spent) + '</span> spent in ' + bvaEsc(p.label) + (b.full ? ' of <span class="kf-amt">' + bvaMoney(b.full) + '</span> budgeted.' : ', with no budget.') + '</p>'
    + '<div class="c-mbars" role="img" aria-label="Spending by month in ' + bvaEsc(p.label) + '">'
    + months.map(function(x) { return '<i class="' + (x.budget && x.spent > x.budget && !b.lumpy ? 'over' : '') + '" style="height:' + (x.spent / max * 100).toFixed(1) + '%" title="' + x.m + ': ' + bvaMoney(x.spent) + '"></i>'; }).join('')
    + (avgBud ? '<u style="bottom:' + (avgBud / max * 100).toFixed(1) + '%"></u>' : '') + '</div>'
    + '<div class="c-mlab"><span>' + bvaMonthLabel(p.months[0]) + '</span><span>' + bvaMonthLabel(p.months[11]) + '</span></div>'
    + (avgBud ? '<p class="c-note">The dashed line is the monthly share of the budget' + (b.lumpy ? '. This category comes in lumps, so months over it are expected.' : '.') + '</p>' : '');
  if (top.length) {
    h += '<h3 class="c-label" style="margin-top:18px">Largest payments</h3><div class="c-list">'
      + top.map(function(t) { return '<div class="c-row" style="cursor:default"><span><span class="t">' + bvaEsc(t.name || t.description || 'Payment') + '</span><span class="d">' + bvaEsc(t.date) + '</span></span><span class="r num kf-amt">' + bvaMoney(Math.abs(t.amount)) + '</span><span></span></div>'; }).join('') + '</div>';
  }
  h += bvaBudgetForm(id, v, p);
  bvaSheet(h);
}

function bvaMonthLabel(ym) { return new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleString('en-AU', { month: 'short', year: 'numeric' }); }

// When a budget change starts: from the start of the year on screen, or from this month
function bvaFromOptions(p) {
  var opts = [{ v: p.months[0], l: 'From ' + bvaMonthLabel(p.months[0]) + ', the start of ' + p.label }];
  var tm = thisMonth();
  if (tm !== p.months[0]) opts.push({ v: tm, l: 'From this month, ' + bvaMonthLabel(tm) });
  return opts;
}

function bvaBudgetForm(id, v, p) {
  var annual = v ? Math.round(v.annual) : '';
  return '<h3 class="c-label" style="margin-top:22px">Budget</h3>'
    + '<div class="c-field"><label for="bva-f-annual">Yearly amount</label><input id="bva-f-annual" type="number" inputmode="decimal" min="0" step="100" value="' + annual + '" placeholder="0"/></div>'
    + '<div class="c-field"><label for="bva-f-from">Applies</label><select id="bva-f-from">' + bvaFromOptions(p).map(function(o) { return '<option value="' + o.v + '">' + bvaEsc(o.l) + '</option>'; }).join('') + '</select></div>'
    + '<label class="c-check"><input type="checkbox" id="bva-f-lumpy"' + (v && v.lumpy ? ' checked' : '') + '/><span>Comes in lumps, such as insurance, travel or school fees. Kelda won’t expect it to track evenly through the year.</span></label>'
    + '<div class="c-actions"><button class="c-btn pri" onclick="bvaSaveCat(\'' + bvaEsc(id) + '\')">Save budget</button>'
    + (v && v.annual ? '<button class="c-btn" onclick="bvaRemoveCat(\'' + bvaEsc(id) + '\')">Remove budget</button>' : '') + '</div>';
}

function bvaSaveCat(id) {
  var a = parseFloat((document.getElementById('bva-f-annual') || {}).value) || 0;
  var from = (document.getElementById('bva-f-from') || {}).value || thisMonth();
  var lumpy = !!(document.getElementById('bva-f-lumpy') || {}).checked;
  kcSetAnnualBudget(id, a, from, lumpy);
  bvaCloseSheet(); renderBVA();
  if (typeof qsCheckAndAutoComplete === 'function') qsCheckAndAutoComplete();
  if (typeof toast === 'function') toast(a > 0 ? 'Budget saved' : 'Budget removed');
}
function bvaRemoveCat(id) {
  var from = (document.getElementById('bva-f-from') || {}).value || thisMonth();
  kcSetAnnualBudget(id, 0, from);
  bvaCloseSheet(); renderBVA();
  if (typeof toast === 'function') toast('Budget removed from ' + bvaMonthLabel(from));
}

// All categories at once, as yearly amounts
function bvaOpenEditAll() {
  var p = bvaCurrentPeriod();
  var cats = (LCATS || []).filter(function(c) { return c.type === 'expense' || c.type === 'both'; })
    .filter(function(c) { return c.id !== 'transfers' && c.id !== 'other'; });
  var h = '<div class="c-sheet-hd"><h2>Yearly budgets</h2><button class="c-link" onclick="bvaCloseSheet()">Cancel</button></div>'
    + '<p class="c-sum">Enter a yearly amount for each category, or leave it empty for no budget.</p>'
    + '<div class="c-field"><label for="bva-f-from">Applies</label><select id="bva-f-from">' + bvaFromOptions(p).map(function(o) { return '<option value="' + o.v + '">' + bvaEsc(o.l) + '</option>'; }).join('') + '</select></div>'
    + '<div>' + cats.map(function(c) {
      var v = kcBudgetVersion(c.id, p.months[11]);
      return '<div class="c-edit-row"><label for="bva-e-' + bvaEsc(c.id) + '">' + bvaEsc(c.name) + '</label><input id="bva-e-' + bvaEsc(c.id) + '" data-cat="' + bvaEsc(c.id) + '" type="number" inputmode="decimal" min="0" step="100" value="' + (v && v.annual ? Math.round(v.annual) : '') + '" placeholder="None"/></div>';
    }).join('') + '</div>'
    + '<div class="c-actions"><button class="c-btn pri" onclick="bvaSaveAll()">Save budgets</button></div>';
  bvaSheet(h);
}
function bvaSaveAll() {
  var p = bvaCurrentPeriod();
  var from = (document.getElementById('bva-f-from') || {}).value || thisMonth();
  var n = 0;
  document.querySelectorAll('#bva-sheet input[data-cat]').forEach(function(el) {
    var id = el.getAttribute('data-cat');
    var now = kcBudgetVersion(id, p.months[11]);
    var val = parseFloat(el.value) || 0;
    var had = now ? Math.round(now.annual) : 0;
    if (Math.round(val) !== had) { kcSetAnnualBudget(id, val, from); n++; }
  });
  bvaCloseSheet(); renderBVA();
  if (typeof qsCheckAndAutoComplete === 'function') qsCheckAndAutoComplete();
  if (typeof toast === 'function') toast(n ? n + ' budget' + (n === 1 ? '' : 's') + ' saved' : 'No changes');
}

// Older callers set a monthly limit. It becomes a yearly budget from this month on.
function saveLBudget(catId, value) {
  const v = parseFloat(value);
  if (!v || v <= 0) { delete LBUDGETS[catId]; }
  else { LBUDGETS[catId] = v; }
  save(K.lbudgets, LBUDGETS);
  if (typeof kcSetAnnualBudget === 'function') kcSetAnnualBudget(catId, (!v || v <= 0) ? 0 : v * 12, thisMonth());
  renderBVA();
  if(typeof qsCheckAndAutoComplete==='function')qsCheckAndAutoComplete();
}


// ══════════════════════════════════════════════════════════════
// FORECAST — RECURRING PATTERN DETECTION & CASH FLOW PROJECTION
