// ═══════════════════════════════════════════════════════════════
//  bills-calm.js — the calm Bills page
// ───────────────────────────────────────────────────────────────
//  Leads with what's due in the next 30 days, then three lists:
//  Coming up (one row per bill, soonest first), May have ended, and
//  Subscriptions. Tapping a bill opens its sheet: what was actually
//  paid each year, paid or missed due dates, amount changes, and
//  mark as ended / keep it active. "What bills cost in <year>"
//  compares actual payments with the year before, never projections.
//  Detection, the ended rules and the add/edit modals all stay in
//  bills.js; this file only reads them. Bills that may have ended
//  (blMayHaveEnded) are left out of every total. The classic page
//  stays one tap away, and renderBills() still draws it when chosen.
// ═══════════════════════════════════════════════════════════════

K.billsCalmPref = 'cff_bills_calm_pref';   // { classic:bool }

var BLC_FIRST = 5;                 // Coming up rows before "Show N more"
var _blcAll = false;               // this visit: show every Coming up row
var _blcYear = null;               // this visit: year picked in the year-on-year sheet

function blcPref() { var p = load(K.billsCalmPref) || {}; return { classic: !!p.classic }; }
function blcUsesClassic() { return blcPref().classic; }
function blcClassic(on) {
  var p = blcPref(); p.classic = !!on; save(K.billsCalmPref, p);
  if (typeof renderBills === 'function') renderBills();
}
function blcEsc(s) { return typeof esc === 'function' ? esc(s) : String(s == null ? '' : s); }
function blcJs(s) { return typeof jsq === 'function' ? jsq(s) : String(s == null ? '' : s); }
function blcMoney(n) { return '<span class="kf-amt">' + (typeof fmtWhole === 'function' ? fmtWhole(n) : '$' + Math.round(n)) + '</span>'; }
function blcCents(n) { return '<span class="kf-amt">' + (typeof fmt === 'function' ? fmt(n) : '$' + Number(n).toFixed(2)) + '</span>'; }
function blcPlain(n) { return typeof fmtWhole === 'function' ? fmtWhole(n) : '$' + Math.round(n); }
var BLC_CHEV = '<svg class="c-chev" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
var BLC_FREQ = { weekly: 'Weekly', monthly: 'Monthly', quarterly: 'Every 3 months', annual: 'Yearly' };
function blcFreq(b) { return BLC_FREQ[b.frequency] || 'Monthly'; }
function blcName(b) { return b.displayName || 'Bill'; }
function blcDate(ds, withYear) {
  var d = new Date(String(ds).slice(0, 10) + 'T00:00:00');
  if (isNaN(d)) return String(ds || '');
  var s = d.getDate() + ' ' + d.toLocaleString('en-AU', { month: 'short' });
  if (withYear || String(ds).slice(0, 4) !== today().slice(0, 4)) s += ' ' + d.getFullYear();
  return s;
}

// ── Which bills count ──────────────────────────────────────────
function blcConfirmed() { return (BILLS || []).filter(function(b) { return b && b.status === 'confirmed'; }); }
function blcActive() { return blcConfirmed().filter(function(b) { return !blMayHaveEnded(b); }); }
function blcMaybeEnded() { return blcConfirmed().filter(function(b) { return blMayHaveEnded(b) && !b.endedAt; }); }
function blcEnded() { return blcConfirmed().filter(function(b) { return !!b.endedAt; }); }
function blcToReview() {
  return (BILLS || []).filter(function(b) { return b.status === 'pending_review' || (b.status === 'confirmed' && b.pendingAmountUpdate); }).length;
}

// What's due in the next 30 days, from today. blProjectOccurrences already leaves out
// bills that may have ended, as Home's "Coming up" does.
function blcDue30() {
  var t = today(), occ = [], bills = {};
  blcActive().forEach(function(b) {
    blProjectOccurrences(b, 30).forEach(function(d) {
      if (d < t) return;
      occ.push({ b: b, d: d, a: blOccurrenceAmount(b, d) });
      bills[b.id] = true;
    });
  });
  occ.sort(function(x, y) { return x.d < y.d ? -1 : x.d > y.d ? 1 : 0; });
  return { total: occ.reduce(function(s, o) { return s + o.a; }, 0), count: Object.keys(bills).length, occ: occ };
}
// What the active bills cost in a year (each at its usual amount and frequency)
function blcYearly(list) { return (list || blcActive()).reduce(function(s, b) { return s + blAnnualizedAmount(b); }, 0); }
function blcNextDate(b) {
  var t = today();
  return blProjectOccurrences(b, 400).filter(function(d) { return d >= t; })[0] || b.nextDueDate || '';
}

// ── Actual payments (from transactions) ───────────────────────
function blcCharges(b) {
  return kcBillCharges(b, TX).slice().sort(function(x, y) { return String(x.date).localeCompare(String(y.date)); });
}
function blcAmt(t) { return Math.abs(Number(t.amount) || 0); }
function blcPaidByYear(charges) {
  var by = {};
  charges.forEach(function(t) {
    var y = String(t.date).slice(0, 4);
    by[y] = by[y] || { year: y, n: 0, total: 0 };
    by[y].n++; by[y].total += blcAmt(t);
  });
  return Object.keys(by).sort().reverse().map(function(y) { return by[y]; });
}
// Each time the charged amount moved by more than 2% (and more than $1)
function blcAmountChanges(charges) {
  var out = [];
  for (var i = 1; i < charges.length; i++) {
    var was = blcAmt(charges[i - 1]), now = blcAmt(charges[i]);
    if (was > 0 && Math.abs(now - was) > 1 && Math.abs(now - was) / was > 0.02) out.push({ date: charges[i].date, was: was, now: now, pct: Math.round((now - was) / was * 100) });
  }
  return out;
}
// The average charge over the last 12 months against the 12 months before
function blcYoyChange(charges) {
  var t = today(), y1 = blAddMonths(t, -12), y2 = blAddMonths(t, -24);
  var now = charges.filter(function(c) { return c.date > y1 && c.date <= t; }).map(blcAmt);
  var was = charges.filter(function(c) { return c.date > y2 && c.date <= y1; }).map(blcAmt);
  if (!now.length || !was.length) return null;
  var a = now.reduce(function(s, v) { return s + v; }, 0) / now.length;
  var b = was.reduce(function(s, v) { return s + v; }, 0) / was.length;
  if (!(b > 0)) return null;
  return Math.round((a - b) / b * 100);
}
// Past due dates, each paid or missed (kcOccurrenceStatus). Only dates after the first
// charge Kelda can see are judged, and only for bills it has seen paid at least once:
// a bill paid from an account that isn't imported would otherwise look missed every time.
function blcDueHistory(b, charges, max) {
  if (!charges.length || !b.nextDueDate || !b.frequency) return [];
  var t = today(), first = String(charges[0].date).slice(0, 10);
  var from = blAddDays(first, -KC_PAID_WINDOW_DAYS);
  var start = blAddMonths(t, -25);
  if (start < from) start = from;
  return blOccurrencesInRange(b, start, blAddDays(t, -1)).slice(-(max || 6)).reverse().map(function(d) {
    return { date: d, status: kcOccurrenceStatus(b, d, charges, t) };
  });
}
// Which account pays the bill: the one saved on the bill, else the latest charge's
function blcAccount(b, charges) {
  if (b.account) return typeof txAcctLabelFor === 'function' ? txAcctLabelFor(b.account) : b.account;
  for (var i = charges.length - 1; i >= 0; i--) {
    var key = typeof txAcctKey === 'function' ? txAcctKey(charges[i]) : (charges[i].account || '');
    if (key) return typeof txAcctLabelFor === 'function' ? txAcctLabelFor(key) : key;
  }
  return '';
}
// The one short detail under a bill's name on the list
function blcDetail(b, charges) {
  var hist = blcDueHistory(b, charges, 1);
  if (hist[0] && hist[0].status === 'missed') return { text: 'No payment seen for ' + blcDate(hist[0].date), cls: 'c-warn' };
  if (b.pendingAmountUpdate && b.pendingAmountUpdate.newAmount != null) return { text: 'New amount ' + (typeof fmt === 'function' ? fmt(b.pendingAmountUpdate.newAmount) : b.pendingAmountUpdate.newAmount) + ' to check', cls: 'c-warn' };
  var pct = blcYoyChange(charges);
  if (pct != null && Math.abs(pct) >= 5) return { text: (pct > 0 ? 'Up ' : 'Down ') + Math.abs(pct) + '% on last year', cls: '' };
  return { text: blcFreq(b), cls: '' };
}

// ── The page ───────────────────────────────────────────────────
function blcRender() {
  var host = document.getElementById('bills-calm');
  var classic = document.getElementById('bills-classic');
  if (!host || typeof blMayHaveEnded !== 'function' || typeof kcBillCharges !== 'function') return false;
  if (blcUsesClassic()) { host.hidden = true; if (classic) classic.hidden = false; return false; }
  host.hidden = false; if (classic) classic.hidden = true;
  var hide = typeof hmPref === 'function' && hmPref().hide;
  var active = blcActive(), maybe = blcMaybeEnded(), ended = blcEnded(), review = blcToReview();
  var h = '<div class="c-head"><h1>Bills</h1><div class="c-tools"><button class="c-link" onclick="blOpenAddModal()">Add</button></div></div>';

  if (review) {
    h += '<div class="c-list bl-c-review"><button class="c-row" onclick="blOpenReviewModal()"><span><span class="t">' + review + ' bill' + (review === 1 ? '' : 's') + ' to check</span>'
      + '<span class="d">New bills Kelda found in your transactions, or a new amount</span></span><span class="r">Check</span>' + BLC_CHEV + '</button></div>';
  }

  if (!active.length && !maybe.length && !ended.length) {
    h += '<div class="c-panel c-empty"><p>No bills yet. Kelda finds bills and subscriptions in your transactions once you import some, or you can add one yourself.</p>'
      + '<div class="c-actions" style="justify-content:center"><button class="btn btn-primary" onclick="blOpenAddModal()">Add a bill</button><button class="btn btn-ghost" onclick="go(\'upload\')">Import a bank file</button></div></div>';
    h += blcFoot();
    host.className = 'calm bl-c' + (hide ? ' kf-hide' : '');
    host.innerHTML = h;
    return true;
  }

  // Hero: due in the next 30 days
  var D = blcDue30();
  h += '<section aria-label="Due in the next 30 days"><p class="c-label">Due in the next 30 days</p>'
    + '<p class="c-big num">' + blcMoney(D.total) + '</p>'
    + '<p class="c-chg">' + (D.count ? D.count + ' bill' + (D.count === 1 ? '' : 's') : 'Nothing due') + ' · ' + blcMoney(blcYearly(active)) + ' a year in total</p></section>';

  // Coming up: every active bill, soonest first
  var rows = active.map(function(b) { return { b: b, d: blcNextDate(b) }; })
    .sort(function(x, y) { return (x.d || '9999') < (y.d || '9999') ? -1 : (x.d || '9999') > (y.d || '9999') ? 1 : 0; });
  if (rows.length) {
    var shown = _blcAll ? rows : rows.slice(0, BLC_FIRST);
    h += '<section class="c-sec" aria-label="Coming up"><h2>Coming up</h2><div class="c-list">' + shown.map(function(r) {
      var b = r.b, det = blcDetail(b, blcCharges(b)), dd = new Date(String(r.d) + 'T00:00:00');
      var badge = isNaN(dd) ? '<span class="bl-c-date"></span>' : '<span class="bl-c-date" aria-hidden="true">' + dd.toLocaleString('en-AU', { month: 'short' }) + '<b>' + dd.getDate() + '</b></span>';
      return '<button class="c-row bl-c-bill" onclick="blcOpenBill(\'' + blcJs(b.id) + '\')" aria-label="' + blcEsc(blcName(b) + (r.d ? ', due ' + blcDate(r.d) : '')) + '">' + badge
        + '<span><span class="t">' + blcEsc(blcName(b)) + '</span><span class="d' + (det.cls ? ' ' + det.cls : '') + '">' + blcEsc(det.text) + '</span></span>'
        + '<span class="r num">' + (b.amountType === 'variable' ? '~' : '') + blcCents(blOccurrenceAmount(b, r.d)) + '</span>' + BLC_CHEV + '</button>';
    }).join('') + '</div>';
    if (rows.length > BLC_FIRST) h += '<button class="c-link bl-c-more" onclick="blcShowAll(' + !_blcAll + ')">' + (_blcAll ? 'Show fewer' : 'Show ' + (rows.length - BLC_FIRST) + ' more') + '</button>';
    h += '</section>';
  }

  // May have ended: not counted anywhere until you say
  if (maybe.length) {
    h += '<section class="c-sec" aria-label="May have ended"><h2>May have ended <small>not counted in the totals</small></h2><div class="c-list">' + maybe.map(function(b) {
      return '<button class="c-row" onclick="blcOpenBill(\'' + blcJs(b.id) + '\')"><span><span class="t">' + blcEsc(blcName(b)) + '</span>'
        + '<span class="d">' + (b.lastSeenDate ? 'Last charged ' + blcEsc(blcDate(b.lastSeenDate)) : 'No recent charge') + '</span></span><span class="r bl-c-act">Review</span>' + BLC_CHEV + '</button>';
    }).join('') + '</div></section>';
  }

  // Subscriptions, the year on year sheet and ended bills
  var subs = active.filter(function(b) { return b.billType === 'subscription'; });
  var P = blcYoyPeriod();
  h += '<div class="c-list bl-c-more-list">'
    + '<button class="c-row" onclick="blcOpenSubs()"><span><span class="t">Subscriptions</span><span class="d">' + (subs.length ? subs.length + ' · ' + blcMoney(blcYearly(subs)) + ' a year' : 'None yet') + '</span></span><span></span>' + BLC_CHEV + '</button>'
    + '<button class="c-row" onclick="blcOpenYoy()"><span><span class="t">What bills cost in ' + blcEsc(P.label) + '</span><span class="d">Against ' + blcEsc(kcPeriod(P.mode, P.year - 1).label) + ', from what you actually paid</span></span><span></span>' + BLC_CHEV + '</button>'
    + (ended.length ? '<button class="c-row" onclick="blcOpenEnded()"><span><span class="t">Ended</span><span class="d">' + ended.length + ' bill' + (ended.length === 1 ? '' : 's') + ' you marked as ended</span></span><span></span>' + BLC_CHEV + '</button>' : '')
    + '</div>';

  h += blcFoot();
  host.className = 'calm bl-c' + (hide ? ' kf-hide' : '');
  host.innerHTML = h;
  return true;
}
function blcFoot() {
  return '<p class="c-note bl-c-foot"><button class="c-link" onclick="blcClassic(true)">Use the classic Bills page</button> for the charts, the calendar, reminders and the full table.</p>';
}
function blcShowAll(on) { _blcAll = !!on; blcRender(); }

// ── Sheets ─────────────────────────────────────────────────────
function blcSheet(html) {
  var old = document.getElementById('blc-sheet');
  if (old) { try { old.close(); } catch (e) {} old.remove(); }
  var d = document.createElement('dialog');
  d.id = 'blc-sheet'; d.className = 'c-sheet calm bl-c' + (typeof hmPref === 'function' && hmPref().hide ? ' kf-hide' : '');
  d.setAttribute('aria-labelledby', 'blc-sheet-title');
  d.innerHTML = '<div class="c-sheet-in">' + html + '</div>';
  d.addEventListener('close', function() { setTimeout(function() { d.remove(); }, 0); });
  document.body.appendChild(d);
  if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  return d;
}
function blcCloseSheet() { var d = document.getElementById('blc-sheet'); if (d) { try { d.close(); } catch (e) { d.remove(); } } }
function blcHd(title, btn) {
  return '<div class="c-sheet-hd"><h2 id="blc-sheet-title">' + blcEsc(title) + '</h2><button class="c-link" type="button" onclick="blcCloseSheet()">' + (btn || 'Done') + '</button></div>';
}
function blcBillRow(b, right, sub) {
  return '<button class="c-row" onclick="blcOpenBill(\'' + blcJs(b.id) + '\')"><span><span class="t">' + blcEsc(blcName(b)) + '</span><span class="d">' + sub + '</span></span>'
    + '<span class="r num">' + right + '</span>' + BLC_CHEV + '</button>';
}

// One bill: what it costs, what was actually paid, and whether it's still going
function blcBillHtml(b) {
  var charges = blcCharges(b), maybe = blMayHaveEnded(b) && !b.endedAt, ended = !!b.endedAt;
  var acct = blcAccount(b, charges), next = ended || maybe ? '' : blcNextDate(b);
  var h = blcHd(blcName(b));
  h += '<p class="c-big num bl-c-sheet-big">' + (b.amountType === 'variable' ? '~' : '') + blcCents(b.amount) + '</p>'
    + '<p class="c-chg">' + blcEsc(blcFreq(b)) + (next ? ' · next due ' + blcEsc(blcDate(next)) : '') + ' · ' + blcMoney(blAnnualizedAmount(b)) + ' a year</p>'
    + (acct ? '<p class="c-note">Paid from ' + blcEsc(acct) + '</p>' : '');

  if (ended) h += '<div class="c-panel bl-c-note">You marked this as ended on ' + blcEsc(blcDate(b.endedAt, true)) + '. It isn’t counted in the totals.</div>';
  else if (maybe) h += '<div class="c-panel bl-c-note">No charge since ' + blcEsc(b.lastSeenDate ? blcDate(b.lastSeenDate, true) : 'a while') + ', more than twice the usual gap, so Kelda has stopped counting it. Has it ended?'
    + '<div class="c-actions"><button class="btn btn-primary" type="button" onclick="blcSetEnded(\'' + blcJs(b.id) + '\',true)">Mark as ended</button>'
    + '<button class="btn btn-ghost" type="button" onclick="blcSetEnded(\'' + blcJs(b.id) + '\',false)">Keep it active</button></div></div>';
  if (b.pendingAmountUpdate && b.pendingAmountUpdate.newAmount != null) {
    h += '<div class="c-panel bl-c-note">Recent charges were ' + blcCents(b.pendingAmountUpdate.newAmount) + ', not ' + blcCents(b.amount) + '.'
      + '<div class="c-actions"><button class="btn btn-ghost" type="button" onclick="blcCloseSheet();blOpenReviewModal()">Check the new amount</button></div></div>';
  }

  var years = blcPaidByYear(charges);
  h += '<section class="c-sec bl-c-ssec"><h2>Paid each year <small>from your transactions</small></h2>';
  if (years.length) {
    h += '<div class="c-list">' + years.map(function(y) {
      return '<div class="c-row bl-c-static"><span><span class="t">' + blcEsc(y.year) + '</span><span class="d">' + y.n + ' payment' + (y.n === 1 ? '' : 's') + '</span></span><span class="r num">' + blcCents(y.total) + '</span><span></span></div>';
    }).join('') + '</div>';
  } else {
    h += '<div class="c-panel c-empty">No payments for this bill in your transactions yet.</div>';
  }
  h += '</section>';

  var hist = blcDueHistory(b, charges, 6).filter(function(o) { return o.status !== 'upcoming'; });
  if (hist.length) {
    h += '<section class="c-sec bl-c-ssec"><h2>Recent due dates</h2><div class="c-list">' + hist.map(function(o) {
      return '<div class="c-row bl-c-static"><span><span class="t">' + blcEsc(blcDate(o.date, true)) + '</span></span>'
        + (o.status === 'paid' ? '<span class="r c-ok">Paid</span>' : '<span class="r c-bad">No payment seen</span>') + '<span></span></div>';
    }).join('') + '</div><p class="c-note">Paid means a charge landed within a week of the due date.</p></section>';
  }

  var ch = blcAmountChanges(charges);
  if (ch.length) {
    h += '<section class="c-sec bl-c-ssec"><h2>Amount changes</h2><div class="c-list">' + ch.slice(-5).reverse().map(function(c) {
      return '<div class="c-row bl-c-static"><span><span class="t">' + blcEsc(blcDate(c.date, true)) + '</span><span class="d">' + blcCents(c.was) + ' to ' + blcCents(c.now) + '</span></span>'
        + '<span class="r">' + (c.pct > 0 ? 'Up ' : 'Down ') + Math.abs(c.pct) + '%</span><span></span></div>';
    }).join('') + '</div></section>';
  } else if (charges.length >= 2) {
    h += '<p class="c-note">The amount hasn’t changed across ' + charges.length + ' payments.</p>';
  }

  h += '<div class="c-actions"><button class="btn btn-primary" type="button" onclick="blcCloseSheet();blOpenEditModal(\'' + blcJs(b.id) + '\')">Edit</button>'
    + (ended || maybe ? (ended ? '<button class="btn btn-ghost" type="button" onclick="blcSetEnded(\'' + blcJs(b.id) + '\',false)">It’s still going</button>' : '')
      : '<button class="btn btn-ghost" type="button" onclick="blcSetEnded(\'' + blcJs(b.id) + '\',true)">Mark as ended</button>')
    + '<button class="btn btn-ghost" type="button" onclick="blcCloseSheet();blOpenDetail(\'' + blcJs(b.id) + '\')">One-off amount</button></div>';
  return h;
}
function blcOpenBill(id) {
  var b = (BILLS || []).find(function(x) { return x.id === id; });
  if (!b) return;
  blcSheet(blcBillHtml(b));
}
// Mark as ended, or keep it going (kcMarkBillEnded saves endedAt / keepActive). A bill
// that's going again moves its due date on, the way bills.js does on every visit.
function blcSetEnded(id, ended) {
  if (!kcMarkBillEnded(id, !!ended)) return;
  if (!ended && typeof blRollDueDatesForward === 'function' && blRollDueDatesForward()) save(K.bills, BILLS);
  var b = (BILLS || []).find(function(x) { return x.id === id; });
  if (typeof toast === 'function') toast(blcName(b) + (ended ? ' marked as ended' : ' is counted again'));
  if (typeof renderBills === 'function') renderBills(); else blcRender();
  blcOpenBill(id);
}

function blcOpenSubs() {
  var subs = blcActive().filter(function(b) { return b.billType === 'subscription'; })
    .sort(function(x, y) { return blAnnualizedAmount(y) - blAnnualizedAmount(x); });
  var h = blcHd('Subscriptions');
  if (!subs.length) {
    h += '<div class="c-panel c-empty">No subscriptions yet. Open a bill’s Edit and set its type to Subscription.</div>';
  } else {
    h += '<p class="c-sum">' + subs.length + ' subscription' + (subs.length === 1 ? '' : 's') + ' · ' + blcMoney(blcYearly(subs)) + ' a year</p>'
      + '<div class="c-list">' + subs.map(function(b) {
        return blcBillRow(b, blcMoney(blAnnualizedAmount(b)) + '<small>a year</small>', blcEsc(blcFreq(b)) + ' · ' + blcCents(b.amount));
      }).join('') + '</div>';
  }
  blcSheet(h);
}
function blcOpenEnded() {
  var list = blcEnded();
  blcSheet(blcHd('Ended') + '<p class="c-sum">Bills you marked as ended. They aren’t counted in the totals.</p>'
    + (list.length ? '<div class="c-list">' + list.map(function(b) { return blcBillRow(b, '', 'Ended ' + blcEsc(blcDate(b.endedAt, true))); }).join('') + '</div>' : '<div class="c-panel c-empty">None.</div>'));
}

// ── What bills cost in a year against the year before ──────────
// Actual payments only (kcBillCharges), for every bill you've confirmed, ended ones
// included, because they were paid. A year still under way is compared with the same
// months of the year before.
function blcYoyPeriod() {
  var mode = typeof kcPeriodMode === 'function' ? kcPeriodMode() : 'calendar';
  return _blcYear ? kcPeriod(mode, _blcYear) : kcLastFullPeriod(mode);
}
function blcYoyRows(p) {
  var prevP = kcPeriod(p.mode, p.year - 1);
  var n = p.complete ? 12 : Math.max(1, p.monthsElapsed || 1);
  var cur = {}, prev = {};
  p.months.forEach(function(m) { cur[m] = true; });
  prevP.months.slice(0, n).forEach(function(m) { prev[m] = true; });
  var seen = {}, rows = [];
  blcConfirmed().forEach(function(b) {
    if (!b.merchantKey || seen[b.merchantKey]) return;
    seen[b.merchantKey] = true;
    var r = { b: b, now: 0, was: 0 };
    kcBillCharges(b, TX).forEach(function(t) {
      var ym = String(t.date).slice(0, 7);
      if (cur[ym]) r.now += blcAmt(t); else if (prev[ym]) r.was += blcAmt(t);
    });
    if (r.now || r.was) rows.push(r);
  });
  rows.sort(function(x, y) { return y.now - x.now || y.was - x.was; });
  return {
    rows: rows, prevLabel: p.complete ? String(prevP.label) : prevP.label + ' to the same month',
    now: rows.reduce(function(s, r) { return s + r.now; }, 0), was: rows.reduce(function(s, r) { return s + r.was; }, 0)
  };
}
function blcOpenYoy(year) {
  if (year) _blcYear = Number(year);
  var p = blcYoyPeriod(), R = blcYoyRows(p);
  var periods = kcPeriodsWithData(p.mode, TX).slice(0, 4);
  if (!periods.some(function(x) { return x.year === p.year; })) periods.push(p);
  var h = blcHd('What bills cost in ' + p.label + ' against ' + kcPeriod(p.mode, p.year - 1).label);
  if (periods.length > 1) {
    h += '<div class="c-seg" role="group" aria-label="Year to show">' + periods.map(function(x) {
      return '<button type="button" aria-pressed="' + (x.year === p.year) + '" onclick="blcOpenYoy(' + Number(x.year) + ')">' + blcEsc(x.label) + '</button>';
    }).join('') + '</div>';
  }
  h += '<p class="c-label bl-c-yoy-lbl">' + blcEsc((p.complete ? 'Paid for bills in ' : 'Paid for bills so far in ') + p.label) + '</p><p class="c-big num bl-c-sheet-big">' + blcMoney(R.now) + '</p>';
  if (R.was > 0) {
    var d = R.now - R.was;
    h += '<p class="c-chg">' + (d >= 0 ? 'Up ' : 'Down ') + blcMoney(Math.abs(d)) + ' (' + Math.round(Math.abs(d) / R.was * 100) + '%) on ' + blcEsc(R.prevLabel) + '</p>';
  }
  if (!R.rows.length) {
    h += '<div class="c-panel c-empty">No bill payments in your transactions for ' + blcEsc(p.label) + ' or the year before.</div>';
  } else {
    h += '<div class="c-list bl-c-yoy">' + R.rows.map(function(r) {
      var sub = r.was > 0 ? blcMoney(r.was) + ' in ' + blcEsc(R.prevLabel) + (r.now ? ' · ' + (r.now >= r.was ? 'up ' : 'down ') + Math.round(Math.abs(r.now - r.was) / r.was * 100) + '%' : ' · none this year')
        : 'Nothing in ' + blcEsc(R.prevLabel);
      return blcBillRow(r.b, blcCents(r.now), sub);
    }).join('') + '</div>';
  }
  h += '<p class="c-note">From the payments in your transactions, not from projected bills.</p>';
  blcSheet(h);
}
