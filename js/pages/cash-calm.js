// ═══════════════════════════════════════════════════════════════
//  cash-calm.js — the calm Bank accounts page (Cash Tracker, redesigned)
// ───────────────────────────────────────────────────────────────
//  Leads with the cash across your open accounts and how it has moved
//  since 1 January, then one list of accounts with how old each balance
//  is. Tapping an account opens a sheet with its last 12 months, its
//  monthly balances (editable through ctSaveEntry, which keeps a past
//  month's date) and the statements imported into it. "Update" records a
//  new balance. Figures come from cash.js (ctAudBalanceAt: A$, credit
//  cards as owed) and core.js (kcAccountAsOf, kcImportLog), the same ones
//  Home uses. The owner tiles and the savings goal bar stay in the classic
//  page (Goals owns goals), which renderCashTracker() still draws when it's
//  chosen.
// ═══════════════════════════════════════════════════════════════

K.cashPref = 'cff_cash_pref';   // { classic:bool }

function ctcPref() { var p = load(K.cashPref) || {}; return { classic: !!p.classic }; }
function ctcUsesClassic() { return ctcPref().classic; }
function ctcClassic(on) {
  var p = ctcPref(); p.classic = !!on; save(K.cashPref, p);
  if (typeof renderCashTracker === 'function') renderCashTracker();
}

function ctcEsc(s) { return typeof esc === 'function' ? esc(s) : String(s == null ? '' : s); }
function ctcJs(s) { return typeof jsq === 'function' ? jsq(s) : String(s == null ? '' : s); }
function ctcPlain(n) { return typeof fmtWhole === 'function' ? fmtWhole(n) : '$' + Math.round(n); }
function ctcMoney(n) { return '<span class="kf-amt">' + ctcPlain(n) + '</span>'; }
function ctcCents(n) { return '<span class="kf-amt">' + (typeof fmt === 'function' ? fmt(n) : '$' + Number(n).toFixed(2)) + '</span>'; }
var CTC_CHEV = '<svg class="c-chev" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function ctcDay(ds) { return new Date(String(ds).slice(0, 10) + 'T00:00:00'); }
function ctcMonthName(ym, style) { return new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleString('en-AU', { month: style || 'long' }); }
function ctcShortDate(ds) {
  var d = ctcDay(ds);
  if (isNaN(d)) return String(ds || '');
  var s = d.getDate() + ' ' + d.toLocaleString('en-AU', { month: 'short' });
  return d.getFullYear() === new Date().getFullYear() ? s : s + ' ' + d.getFullYear();
}

// ── The accounts ───────────────────────────────────────────────
function ctcAcctObj(id) {
  return (typeof ACCOUNTS !== 'undefined' && ACCOUNTS ? ACCOUNTS : []).find(function(a) { return a.id === id; }) || null;
}
function ctcIsClosed(id) { var a = ctcAcctObj(id); return !!(a && a.closed); }
function ctcIsCard(id) { var a = ctcAcctObj(id); return /credit/i.test((a && a.acctType) || ''); }
function ctcName(a) { return typeof ctLabel === 'function' ? ctLabel(a) : (a.def || a.name || a.id); }

// Open or close an account. Closed is a new, optional field on the account in ACCOUNTS
// (absent means open), so saved accounts keep working and backups include it. A closed
// account keeps its balances; it's listed under "Closed accounts" and left out of the total.
function ctcSetClosed(id, closed) {
  var a = ctcAcctObj(id);
  if (!a) return;
  if (closed) { a.closed = true; a.closedAt = typeof ctTodayYM === 'function' ? ctTodayYM() : new Date().toISOString().slice(0, 7); }
  else { delete a.closed; delete a.closedAt; }
  try { save(K.accounts, ACCOUNTS); } catch (e) {}
  if (typeof toast === 'function') toast(closed ? '✅ Moved to closed accounts' : '✅ Account reopened');
}

// Every account with its latest balance (A$, a card as owed), how fresh it is and
// whether it's closed. mo is the newest month any open account has a balance for.
function ctcRows() {
  CT_ACCTS = _buildCTAccts();
  var open = CT_ACCTS.filter(function(a) { return !ctcIsClosed(a.id); });
  var months = ctcMonths(open.map(function(a) { return a.id; }));
  var lm = months[months.length - 1] || null;
  return CT_ACCTS.map(function(a) {
    var closed = ctcIsClosed(a.id);
    var own = Object.keys((CT || {})[a.id] || {}).sort();
    var mo = closed ? own[own.length - 1] || null : lm;
    var b = mo ? ctAudBalanceAt(a.id, mo) : { value: 0, noRate: false, currency: (ctcAcctObj(a.id) || {}).currency || 'AUD', rate: 1 };
    var raw = mo ? ctBalanceAt(a.id, mo).value : 0;
    if (ctcIsCard(a.id)) raw = -Math.abs(raw);
    return { a: a, id: a.id, name: ctcName(a), closed: closed, value: b.value, noRate: !!b.noRate,
      currency: b.currency || 'AUD', raw: raw, asOf: typeof kcAccountAsOf === 'function' ? kcAccountAsOf(a.id) : null };
  });
}
function ctcMonths(ids) {
  var s = {};
  ids.forEach(function(id) { Object.keys((CT || {})[id] || {}).forEach(function(m) { if ((CT[id] || {})[m] !== null) s[m] = true; }); });
  return Object.keys(s).sort();
}

// The total across open accounts, and how it has moved since the start of this calendar
// year (December's closing balance), or since the earliest balance when that's later.
function ctcTotals(rows) {
  var open = rows.filter(function(r) { return !r.closed; });
  var ids = open.map(function(r) { return r.id; });
  var months = ctcMonths(ids);
  var total = open.reduce(function(s, r) { return s + r.value; }, 0);
  var out = { total: total, count: open.length, change: null, since: '', noRate: open.filter(function(r) { return r.noRate; }) };
  if (!months.length) return out;
  var y = new Date().getFullYear();
  var dec = (y - 1) + '-12';
  var latest = months[months.length - 1];
  var base;
  if (months[0] <= dec) { base = dec; out.since = 'since 1 January ' + y; }
  else if (months[0] < latest) { base = months[0]; out.since = 'since ' + ctcMonthName(base) + ' ' + base.slice(0, 4); }
  else return out;
  out.change = total - ctBankTotal(base, ids);
  return out;
}

function ctcAsOfText(asOf) {
  if (!asOf) return 'No balance yet';
  var age = asOf.daysOld === 0 ? 'today' : asOf.daysOld === 1 ? '1 day old' : asOf.daysOld + ' days old';
  return 'As of ' + ctcShortDate(asOf.date) + ' · ' + age;
}
function ctcStaleLine(rows) {
  var st = rows.filter(function(r) { return !r.closed && r.asOf && r.asOf.stale; })
    .sort(function(a, b) { return b.asOf.daysOld - a.asOf.daysOld; });
  if (!st.length) return '';
  if (st.length === 1) return st[0].name + ' hasn’t been updated for ' + st[0].asOf.daysOld + ' days';
  var names = st.map(function(r) { return r.name; });
  var list = names.length === 2 ? names.join(' and ') : names.length === 3 ? names[0] + ', ' + names[1] + ' and ' + names[2]
    : names[0] + ', ' + names[1] + ' and ' + (names.length - 2) + ' others';
  return list + ' haven’t been updated for over a week';
}

// What a row shows on the right: A$ as it counts, the account's own currency underneath,
// or only the own-currency amount when there's no exchange rate (it isn't counted).
function ctcRowAmount(r) {
  if (r.noRate) return '<span class="kf-amt">' + ctcEsc(r.currency) + ' ' + ctcPlain(r.raw).replace('$', '') + '</span><small>Not counted</small>';
  var own = r.currency !== 'AUD' && r.raw ? '<small>' + '<span class="kf-amt">' + ctcEsc(r.currency) + ' ' + ctcPlain(r.raw).replace('$', '') + '</span></small>' : '';
  return ctcMoney(r.value) + own;
}
function ctcRowHtml(r) {
  var d = r.closed ? 'Closed' + (r.asOf ? ' · last balance ' + ctcShortDate(r.asOf.date) : '') : ctcAsOfText(r.asOf);
  var warn = !r.closed && r.asOf && r.asOf.stale;
  return '<button class="c-row ct-c-acct' + (r.closed ? ' ct-c-closed-row' : '') + '" onclick="ctcOpenAcct(\'' + ctcJs(r.id) + '\')">'
    + '<span><span class="t">' + ctcEsc(r.name) + '</span><span class="d' + (warn ? ' c-warn' : '') + '">' + ctcEsc(d) + '</span></span>'
    + '<span class="r num">' + ctcRowAmount(r) + '</span>' + CTC_CHEV + '</button>';
}

function ctcRender() {
  var host = document.getElementById('cash-calm');
  var classic = document.getElementById('cash-classic');
  if (!host || typeof ctAudBalanceAt !== 'function') return false;
  if (ctcUsesClassic()) { host.hidden = true; if (classic) classic.hidden = false; return false; }
  host.hidden = false; if (classic) classic.hidden = true;
  var hide = typeof hmPref === 'function' && hmPref().hide;
  var rows = ctcRows();
  var open = rows.filter(function(r) { return !r.closed; });
  var closed = rows.filter(function(r) { return r.closed; });
  var T = ctcTotals(rows);
  var h = '';

  h += '<div class="c-head"><h1>Bank accounts</h1><div class="c-tools">'
    + (open.length ? '<button class="c-link" onclick="ctcOpenUpdate()">Update</button>' : '')
    + '</div></div>';

  // Hero: cash across the open accounts
  h += '<section aria-label="Cash across your accounts"><p class="c-label">Cash across ' + T.count + ' account' + (T.count === 1 ? '' : 's') + '</p>'
    + '<p class="c-big num">' + ctcMoney(T.total) + '</p>';
  if (T.change !== null) {
    h += '<p class="c-chg">' + (T.change >= 0 ? '↑ ' : '↓ ') + ctcMoney(Math.abs(T.change)) + ' ' + ctcEsc(T.since) + '</p>';
  }
  if (T.noRate.length) {
    h += '<p class="c-note">' + ctcEsc(T.noRate.map(function(r) { return r.name; }).join(', ')) + ' isn’t counted: add '
      + (T.noRate.length === 1 ? 'its' : 'their') + ' exchange rate in <button class="c-link ct-c-inline" onclick="go(\'settings\')">Settings</button></p>';
  }
  h += '</section>';

  // Stale prompt
  var stale = ctcStaleLine(rows);
  if (stale) {
    h += '<div class="c-list ct-c-stale"><button class="c-row" onclick="go(\'upload\')"><span><span class="t">' + ctcEsc(stale) + '</span>'
      + '<span class="d">Import a bank file, or tap Update to type the balance</span></span><span class="r">Import</span>' + CTC_CHEV + '</button></div>';
  }

  // The accounts
  h += '<section class="c-sec" aria-label="Accounts">';
  if (!open.length) {
    h += '<div class="c-panel c-empty"><p>' + (closed.length ? 'All your accounts are closed.' : 'No accounts yet.') + '</p>'
      + '<button class="btn btn-primary" onclick="ctcClassic(true);ctShowAddAccountForm()">Add an account</button></div>';
  } else {
    h += '<div class="c-list">' + open.map(ctcRowHtml).join('') + '</div>';
    if (!open.some(function(r) { return r.asOf; })) {
      h += '<div class="c-actions"><button class="btn btn-primary" onclick="ctcOpenUpdate()">Add a balance</button><button class="btn btn-ghost" onclick="go(\'upload\')">Import a bank file</button></div>';
    }
  }
  if (closed.length) {
    h += '<details class="ct-c-closed"><summary>Closed accounts <small>' + closed.length + '</small></summary>'
      + '<div class="c-list">' + closed.map(ctcRowHtml).join('') + '</div>'
      + '<p class="c-note">Closed accounts keep their history and aren’t counted in the total.</p></details>';
  }
  h += '</section>';

  h += '<p class="c-note ct-c-foot">Tap an account for its 12-month chart, its monthly balances and the statements imported into it.</p>'
    + '<p class="c-note"><button class="c-link ct-c-inline" onclick="ctcClassic(true)">Use the classic view</button> to add or delete accounts, see owner totals, set a savings goal line or export a CSV.</p>';

  host.className = 'calm ct-c' + (hide ? ' kf-hide' : '');
  host.innerHTML = h;
  return true;
}

// ── Sheets ─────────────────────────────────────────────────────
function ctcSheet(html) {
  var old = document.getElementById('ct-c-sheet');
  if (old) { try { old.close(); } catch (e) {} if (old.remove) old.remove(); }
  var d = document.createElement('dialog');
  d.id = 'ct-c-sheet';
  d.className = 'c-sheet calm ct-c' + (typeof hmPref === 'function' && hmPref().hide ? ' kf-hide' : '');
  d.setAttribute('aria-labelledby', 'ct-c-sheet-title');
  d.innerHTML = '<div class="c-sheet-in">' + html + '</div>';
  d.addEventListener('close', function() { setTimeout(function() { if (d.remove) d.remove(); }, 0); });
  document.body.appendChild(d);
  if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  return d;
}
function ctcCloseSheet() { var d = document.getElementById('ct-c-sheet'); if (d) { try { d.close(); } catch (e) { if (d.remove) d.remove(); } } }

// Update a balance: pick the account, the amount and the day it was (today unless you
// say otherwise). It's saved against that day's month through ctSaveEntry, with that date.
function ctcOpenUpdate(acctId) {
  var open = ctcRows().filter(function(r) { return !r.closed; });
  if (!open.length) return;
  var sel = acctId && open.some(function(r) { return r.id === acctId; }) ? acctId : open[0].id;
  var opts = open.map(function(r) { return '<option value="' + ctcEsc(r.id) + '"' + (r.id === sel ? ' selected' : '') + '>' + ctcEsc(r.name) + '</option>'; }).join('');
  ctcSheet('<div class="c-sheet-hd"><h2 id="ct-c-sheet-title">Update a balance</h2><button class="c-link" type="button" onclick="ctcCloseSheet()">Cancel</button></div>'
    + '<div class="c-field"><label for="ct-c-acct">Account</label><select id="ct-c-acct" onchange="ctcUpdLabel()">' + opts + '</select></div>'
    + '<div class="c-field"><label for="ct-c-amt" id="ct-c-amt-lbl">' + ctcEsc(ctcAmountLabel(sel)) + '</label><input id="ct-c-amt" type="number" step="0.01" inputmode="decimal" autocomplete="off"></div>'
    + '<div class="c-field"><label for="ct-c-date">Date</label><input id="ct-c-date" type="date" value="' + ctTodayISO() + '" max="' + ctTodayISO() + '"></div>'
    + '<div class="c-actions"><button class="btn btn-primary" type="button" onclick="ctcSaveUpdate()">Save</button></div>');
  var a = document.getElementById('ct-c-amt');
  if (a) { if (a.focus) a.focus(); if (a.addEventListener) a.addEventListener('keydown', function(e) { if (e.key === 'Enter') ctcSaveUpdate(); }); }
}
function ctcAmountLabel(id) {
  var cur = (ctcAcctObj(id) || {}).currency || 'AUD';
  return (ctcIsCard(id) ? 'Amount owed' : 'Balance') + (cur !== 'AUD' ? ' in ' + cur : '');
}
function ctcUpdLabel() {
  var s = document.getElementById('ct-c-acct'), l = document.getElementById('ct-c-amt-lbl');
  if (s && l) l.textContent = ctcAmountLabel(s.value);
}
function ctcSaveUpdate() {
  var id = (document.getElementById('ct-c-acct') || {}).value;
  var amt = parseFloat((document.getElementById('ct-c-amt') || {}).value);
  var date = String((document.getElementById('ct-c-date') || {}).value || '') || ctTodayISO();
  if (!id || isNaN(amt)) { toast('⚠️ Enter the balance'); return false; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > ctTodayISO()) { toast('⚠️ Pick a date up to today'); return false; }
  ctSaveEntry(id, date.slice(0, 7), amt, date);
  ctcCloseSheet();
  ctcRender();
  toast('✅ Saved');
  return true;
}

// An account's last 12 months, ending this month. A month with no balance of its own
// carries the one before it (shown lighter), as the totals do.
function ctcYearBars(id) {
  var now = ctTodayYM(), out = [];
  for (var i = 11; i >= 0; i--) {
    var m = kcAddMonthsYM(now, -i);
    var b = ctAudBalanceAt(id, m);
    var v = b.noRate ? (ctcIsCard(id) ? -Math.abs(ctBalanceAt(id, m).value) : ctBalanceAt(id, m).value) : b.value;
    out.push({ month: m, value: b.month ? v : null, carried: b.carried });
  }
  return out;
}
function ctcChartHtml(id) {
  var bars = ctcYearBars(id);
  var have = bars.filter(function(b) { return b.value !== null; });
  if (!have.length) return '<div class="c-panel c-empty">No balances in the last 12 months.</div>';
  var max = Math.max.apply(null, have.map(function(b) { return Math.abs(b.value); }).concat([1]));
  var first = have[0], last = have[have.length - 1];
  var diff = last.value - first.value;
  var sentence = have.length < 2 ? 'One balance in the last 12 months.'
    : (diff === 0 ? 'No change' : (diff > 0 ? 'Up ' : 'Down ') + ctcPlain(Math.abs(diff))) + ' since ' + ctcMonthName(first.month) + ' ' + first.month.slice(0, 4) + '.';
  return '<div class="c-panel"><div class="c-mbars ct-c-bars" role="img" aria-label="' + ctcEsc('Balance each month. ' + sentence) + '">'
    + bars.map(function(b) {
        if (b.value === null) return '<i class="ct-c-none"></i>';
        return '<i class="' + (b.carried ? 'ct-c-carried' : '') + (b.value < 0 ? ' ct-c-owed' : '') + '" style="height:' + (Math.abs(b.value) / max * 100).toFixed(1) + '%" title="'
          + ctcEsc(ctcMonthName(b.month, 'short') + ' ' + b.month.slice(0, 4) + ': ' + ctcPlain(b.value) + (b.carried ? ' (carried forward)' : '')) + '"></i>';
      }).join('')
    + '</div><div class="c-mlab"><span>' + ctcMonthName(bars[0].month, 'short') + '</span><span>' + ctcMonthName(bars[11].month, 'short') + '</span></div>'
    + '<p class="c-note">' + ctcEsc(sentence) + (bars.some(function(b) { return b.carried; }) ? ' Lighter bars carry the month before forward.' : '') + '</p></div>';
}

// The statements imported into an account (kcImportLog), newest first.
function ctcStatements(id) {
  return (typeof kcImportLog === 'function' ? kcImportLog() : []).filter(function(l) { return l && l.account === id; });
}

function ctcOpenAcct(id) {
  CT_ACCTS = _buildCTAccts();
  var a = CT_ACCTS.find(function(x) { return x.id === id; });
  if (!a) return;
  var acct = ctcAcctObj(id) || {};
  var r = ctcRows().find(function(x) { return x.id === id; });
  var card = ctcIsCard(id), closed = ctcIsClosed(id);
  var sub = [acct.bank, acct.acctType, acct.currency && acct.currency !== 'AUD' ? acct.currency : ''].filter(Boolean).join(' · ');
  var data = (CT || {})[id] || {}, dates = (CT_DATES || {})[id] || {};
  var months = Object.keys(data).filter(function(m) { return data[m] !== null; }).sort().reverse();

  var h = '<div class="c-sheet-hd"><h2 id="ct-c-sheet-title">' + ctcEsc(ctcName(a)) + '</h2><button class="c-link" type="button" onclick="ctcCloseSheet()">Done</button></div>';
  h += '<p class="c-label">' + ctcEsc([sub, closed ? 'Closed' : ctcAsOfText(r && r.asOf)].filter(Boolean).join(' · ')) + '</p>'
    + '<p class="c-big num ct-c-sbig">' + (r ? ctcRowAmount(r) : ctcMoney(0)) + '</p>'
    + (card ? '<p class="c-note">A credit card counts as money owed.</p>' : '');

  h += '<h3 class="ct-c-h">Last 12 months</h3><div id="ct-c-chart">' + ctcChartHtml(id) + '</div>';

  h += '<h3 class="ct-c-h">Monthly balances</h3>';
  if (!months.length) {
    h += '<div class="c-panel c-empty">No balances yet.</div>';
  } else {
    h += '<div class="c-panel ct-c-months">' + months.map(function(m) {
      var upd = dates[m] ? 'Updated ' + ctcShortDate(dates[m]) : '';
      var lbl = ctcMonthName(m) + ' ' + m.slice(0, 4);
      return '<div class="c-edit-row"><label for="ct-c-m-' + ctcEsc(m) + '"><span class="ct-c-ml">' + ctcEsc(lbl) + '</span>' + (upd ? '<span class="ct-c-md">' + ctcEsc(upd) + '</span>' : '') + '</label>'
        + '<input id="ct-c-m-' + ctcEsc(m) + '" class="kf-amt" type="number" step="0.01" inputmode="decimal" value="' + ctcEsc(data[m]) + '" aria-label="' + ctcEsc(lbl + (card ? ' amount owed' : ' balance')) + '"'
        + ' onchange="ctcSaveMonth(\'' + ctcJs(id) + '\',\'' + ctcJs(m) + '\',this.value)"></div>';
    }).join('') + '<p class="c-note">Change a month to correct it; a past month keeps its date. Clear it to remove it.</p></div>';
  }

  var stm = ctcStatements(id);
  h += '<h3 class="ct-c-h">Statements imported</h3>';
  if (!stm.length) {
    h += '<div class="c-panel c-empty">None imported into this account yet.</div>';
  } else {
    h += '<div class="c-list">' + stm.map(function(l) {
      var span = l.from && l.to ? ctcShortDate(l.from) + ' – ' + ctcShortDate(l.to) : (l.to ? 'To ' + ctcShortDate(l.to) : 'Statement');
      var meta = [l.at ? 'Imported ' + ctcShortDate(l.at) : '', l.source || ''].filter(Boolean).join(' · ');
      return '<div class="c-row ct-c-static"><span><span class="t">' + ctcEsc(span) + '</span><span class="d">' + ctcEsc(meta) + '</span></span>'
        + '<span class="r num">' + (Number(l.count) || 0) + ' <small>transaction' + (Number(l.count) === 1 ? '' : 's') + '</small></span><span></span></div>';
    }).join('') + '</div>';
  }
  if (typeof bsHistoryHtml === 'function') { var bs = bsHistoryHtml(id, false); if (bs) h += '<div class="ct-c-bs">' + bs + '</div>'; }

  h += '<div class="c-actions">'
    + (closed ? '' : '<button class="btn btn-primary" type="button" onclick="ctcOpenUpdate(\'' + ctcJs(id) + '\')">Update balance</button>')
    + '<button class="btn btn-ghost" type="button" onclick="ctcToggleClosed(\'' + ctcJs(id) + '\')">' + (closed ? 'Reopen account' : 'Mark as closed') + '</button>'
    + '<button class="btn btn-ghost" type="button" onclick="ctcCloseSheet();go(\'settings\')">Rename or change currency</button>'
    + '</div>';
  ctcSheet(h);
}
function ctcToggleClosed(id) {
  ctcSetClosed(id, !ctcIsClosed(id));
  ctcRender();
  ctcOpenAcct(id);
}
// Editing a month goes through ctSaveEntry, which keeps a past month's date (ctEditDate)
// and clears a month that's left empty. The chart and the page underneath redraw.
function ctcSaveMonth(id, m, value) {
  ctSaveEntry(id, m, value);
  ctcRender();
  var c = document.getElementById('ct-c-chart');
  if (c) c.innerHTML = ctcChartHtml(id);
}
