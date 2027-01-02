// ═══════════════════════════════════════════════════════════════
//  goals-calm.js — the calm Goals page
// ───────────────────────────────────────────────────────────────
//  Leads with each goal as one row: its name, a progress bar with a
//  marker where the plan says it should be by now, and a plain status
//  (On track, Behind by $X, Ahead by $X, Done, or for a goal with no
//  date, where its pace leads). Tapping a goal opens a sheet with the
//  plan, the pace, the monthly amount needed and the linked account's
//  balance with its date, plus edit and delete. All maths comes from
//  js/goals-calc.js (goalPlanStatus, goalPace, goalNeeded, goalEta) and
//  goals.js (goalCtx, addGoalFromPage, saveGoalEdit, delGoalItem). The
//  classic page stays one tap away, and renderGoalsPage() still draws it.
// ═══════════════════════════════════════════════════════════════

K.goalsPref = 'cff_goals_pref';   // { classic:bool }

// A short set of common icons for the Add and Edit sheets (the classic form has them all)
var GL_ICONS = ['target', 'shield-check', 'home', 'plane', 'car', 'school', 'gift', 'heart'];

function glPref() { var p = load(K.goalsPref) || {}; return { classic: !!p.classic }; }
function glSavePref(p) { save(K.goalsPref, p); }
function glUsesClassic() { return glPref().classic; }
function glClassic(on) {
  var p = glPref(); p.classic = !!on; glSavePref(p);
  if (typeof renderGoalsPage === 'function') renderGoalsPage();
}
function glEsc(s) { return typeof esc === 'function' ? esc(s) : String(s == null ? '' : s); }
function glJs(s) { return typeof jsq === 'function' ? jsq(s) : String(s == null ? '' : s); }
function glWhole(n) { return typeof fmtWhole === 'function' ? fmtWhole(n) : '$' + Math.round(n); }
function glMoney(n) { return '<span class="kf-amt">' + glWhole(n) + '</span>'; }
function glIcon(k) { return typeof iconTag === 'function' ? iconTag(k || 'target') : ''; }
function glHide() { return typeof hmPref === 'function' && !!hmPref().hide; }
function _glDate(ds) { ds = String(ds || ''); return new Date(Number(ds.slice(0, 4)), Number(ds.slice(5, 7)) - 1, Number(ds.slice(8, 10)) || 1); }
function glMonthYear(ds) { return _glDate(ds).toLocaleDateString('en-AU', { month: 'short', year: 'numeric' }); }
function glDayMonthYear(ds) { return _glDate(ds).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }); }
function glFind(id) { for (var i = 0; i < GOALS.length; i++) if (String(GOALS[i].id) === String(id)) return i; return -1; }

// The status for a goal: plain words, the same as HTML (amounts wrapped so Hide
// amounts can blur them), and a tone. Colour is for status only.
function glStatus(g, ctx) {
  var s = goalPlanStatus(g, ctx);
  var out = function(text, html, tone) { return { s: s, text: text, html: tone ? '<span class="' + tone + '">' + html + '</span>' : html, tone: tone }; };
  if (goalTarget(g) <= 0) return out('No target amount yet', 'No target amount yet', '');
  if (s.state === 'achieved') return out('Done', 'Done', 'c-ok');
  if (s.state === 'on-track') return out('On track', 'On track', 'c-ok');
  if (s.state === 'ahead') return out('Ahead by ' + glWhole(s.gap), 'Ahead by ' + glMoney(s.gap), 'c-ok');
  if (s.state === 'behind') return out('Behind by ' + glWhole(-s.gap), 'Behind by ' + glMoney(-s.gap), 'c-warn');
  // No target date: nothing to be on track for, just where this pace leads
  var p = (typeof _goalProjection === 'function' ? _goalProjection(g, ctx) : '') || '';
  return out(p, glEsc(p), '');
}
// Progress and plan marker, as whole percents of the target
function glBar(g, ctx, st) {
  var t = goalTarget(g);
  var pct = goalPct(g, ctx);
  var mark = st.s.plan != null && t > 0 ? Math.max(0, Math.min(100, st.s.plan / t * 100)) : null;
  var label = pct + '% saved' + (mark != null ? '; the plan is at ' + Math.round(mark) + '% by now' : '');
  return '<span class="tr" role="img" aria-label="' + glEsc(label) + '"><i class="' + (st.s.state === 'achieved' ? 'gl-c-done' : '') + '" style="width:' + pct.toFixed(1) + '%"></i>'
    + (mark != null ? '<b style="left:' + mark.toFixed(1) + '%"></b>' : '') + '</span>';
}

function glRender() {
  var host = document.getElementById('goals-calm');
  var classic = document.getElementById('goals-classic');
  if (!host || typeof goalCtx !== 'function' || typeof goalPlanStatus !== 'function') return false;
  if (glUsesClassic()) { host.hidden = true; if (classic) classic.hidden = false; return false; }
  host.hidden = false; if (classic) classic.hidden = true;
  // The classic form uses the same field ids as the Add sheet, so it isn't kept drawn
  var old = document.getElementById('goals-content'); if (old) old.innerHTML = '';
  var ctx = goalCtx();
  var goals = typeof GOALS !== 'undefined' && GOALS ? GOALS : [];
  var h = '<div class="c-head"><h1>Goals</h1><div class="c-tools"><button class="c-link" onclick="glOpenAdd()">Add</button></div></div>';

  if (!goals.length) {
    h += '<div class="c-panel c-empty"><p>No goals yet. Add one and Kelda will show whether you’re on track.</p>'
      + '<button class="c-btn pri" onclick="glOpenAdd()">Add a goal</button></div>';
  } else {
    h += '<div class="c-panel"><div class="c-bars gl-c-list">' + goals.map(function(g) {
      var st = glStatus(g, ctx);
      var when = g.targetDate && st.s.state !== 'achieved' ? ' · by ' + glEsc(glMonthYear(g.targetDate)) : '';
      return '<button class="c-bar gl-c-goal" onclick="glOpen(\'' + glJs(g.id) + '\')">'
        + '<span class="nm">' + glIcon(g.icon) + ' ' + glEsc(g.name) + '</span>'
        + '<span class="amt num">' + glMoney(goalCurrent(g, ctx)) + ' of ' + glMoney(goalTarget(g)) + '</span>'
        + glBar(g, ctx, st)
        + '<span class="sub">' + st.html + when + '</span></button>';
    }).join('') + '</div>'
      + (goals.some(function(g) { return g.targetDate; }) ? '<p class="c-note">The mark on each bar is where the goal should be by now.</p>' : '')
      + '</div>';
  }

  h += '<p class="c-note gl-c-foot"><button class="c-link" onclick="glClassic(true)">Use the classic view</button></p>';
  host.className = 'calm gl-c' + (glHide() ? ' kf-hide' : '');
  host.innerHTML = h;
  return true;
}

// ── Sheets ─────────────────────────────────────────────────────
function glSheet(html) {
  var old = document.getElementById('gl-sheet');
  if (old) { try { old.close(); } catch (e) {} old.remove(); }
  var d = document.createElement('dialog');
  d.id = 'gl-sheet'; d.className = 'c-sheet calm gl-c' + (glHide() ? ' kf-hide' : '');
  d.setAttribute('aria-labelledby', 'gl-sheet-title');
  d.innerHTML = '<div class="c-sheet-in">' + html + '</div>';
  d.addEventListener('close', function() { setTimeout(function() { d.remove(); }, 0); });
  document.body.appendChild(d);
  if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  return d;
}
function glCloseSheet() { var d = document.getElementById('gl-sheet'); if (d) { try { d.close(); } catch (e) { d.remove(); } } }
function _glFact(t, d, r) {
  return '<div class="c-row gl-c-fact"><span><span class="t">' + t + '</span>' + (d ? '<span class="d">' + d + '</span>' : '') + '</span><span class="r num">' + r + '</span><span></span></div>';
}

// The facts behind a goal, for its sheet
function glFacts(g, ctx) {
  var out = [];
  var st = goalPlanStatus(g, ctx);
  var t = goalTarget(g);
  var done = st.state === 'achieved';
  // Plan by now
  if (st.plan != null) {
    var s = goalPlanStart(g);
    var d = 'A straight line from ' + glMoney(Math.min(s.amount, t)) + ' on ' + glEsc(glDayMonthYear(s.date || ctx.today)) + ' to ' + glMoney(t) + ' by ' + glEsc(glMonthYear(g.targetDate))
      + (s.saved ? '' : '. No starting amount is saved, so it starts from $0 on the day the goal was added');
    if (String(g.targetDate) < String(ctx.today)) d += '. The target date has passed';
    out.push(_glFact('Plan by now', d, glMoney(st.plan)));
  }
  // Where the pace leads
  if (!done && t > 0) {
    var pace = goalPace(g, ctx), months = goalEta(g, ctx);
    var age = goalMonthDiff(String(g.createdAt || ctx.today).slice(0, 7), String(ctx.today).slice(0, 7));
    var span = Math.min(GOAL_PACE_MONTHS, age);
    var how = goalPaceIsEstimate(g, ctx)
      ? (pace > 0 ? 'About ' + glMoney(pace) + ' a month, your household’s savings shared across your goals, until this goal has money of its own' : 'Nothing saved toward it yet')
      : 'About ' + glMoney(pace) + ' a month' + (span >= 1 ? ' over the last ' + (span === 1 ? 'month' : span + ' months') : ' so far this month');
    var r = '—';
    if (months !== null) {
      var now = _glDate(ctx.today);
      var end = new Date(now.getFullYear(), now.getMonth() + months, 1);
      var endYm = end.getFullYear() + '-' + String(end.getMonth() + 1).padStart(2, '0');
      r = glEsc(end.toLocaleDateString('en-AU', { month: 'short', year: 'numeric' }));
      if (g.targetDate) {
        var diff = goalMonthDiff(String(g.targetDate).slice(0, 7), endYm);
        how += diff > 0 ? '. That’s ' + diff + ' month' + (diff === 1 ? '' : 's') + ' after your target date'
          : diff < 0 ? '. That’s ' + (-diff) + ' month' + (diff === -1 ? '' : 's') + ' before your target date' : '. That’s your target month';
      }
    } else how += '. Add a contribution to see a finish date';
    out.push(_glFact('At this pace', how, r));
  }
  // Needed to hit the date
  var need = !done && t > 0 ? goalNeeded(g, ctx) : null;
  if (need) {
    out.push(_glFact('Needed', 'A month to reach ' + glMoney(t) + ' by ' + glEsc(glMonthYear(g.targetDate)) + ' (' + need.monthsLeft + ' month' + (need.monthsLeft === 1 ? '' : 's') + ' left)', glMoney(need.perMonth)));
  }
  // Linked account, with the date its balance is from
  var acct = goalAccountId(g);
  if (acct) {
    var name = typeof getAccountName === 'function' ? getAccountName(acct) : acct;
    var bal = ctx.balanceOf(acct);
    var asOf = typeof _goalAsOfHtml === 'function' ? _goalAsOfHtml(acct) : '';
    var dd = glEsc(name) + (bal !== null && asOf ? ' ·' + asOf : '')
      + (g.source.kind === 'bucket' ? ' · shared with other goals' : '')
      + (bal === null ? ' · no Cash Tracker balance yet, so the amounts you’ve entered are used' : '');
    out.push(_glFact('Linked account', dd, bal !== null ? glMoney(bal) : '—'));
  }
  return out;
}

function glOpen(id) {
  var i = glFind(id); if (i < 0) return;
  var g = GOALS[i], ctx = goalCtx(), st = glStatus(g, ctx);
  var facts = glFacts(g, ctx);
  glSheet('<div class="c-sheet-hd"><h2 id="gl-sheet-title">' + glIcon(g.icon) + ' ' + glEsc(g.name) + '</h2><button class="c-link" type="button" onclick="glCloseSheet()">Done</button></div>'
    + '<p class="c-label">Saved of ' + glMoney(goalTarget(g)) + '</p>'
    + '<p class="c-big num gl-c-big">' + glMoney(goalCurrent(g, ctx)) + '</p>'
    + (st.text ? '<p class="c-chg">' + st.html + '</p>' : '')
    + '<div class="c-bar gl-c-sheetbar">' + glBar(g, ctx, st) + '</div>'
    + (facts.length ? '<div class="c-list gl-c-facts">' + facts.join('') + '</div>' : '')
    + '<div class="c-actions"><button class="btn btn-primary" type="button" onclick="glOpenEdit(\'' + glJs(g.id) + '\')">Edit</button>'
    + '<button class="btn btn-ghost" type="button" onclick="glDelete(\'' + glJs(g.id) + '\')">Delete</button></div>');
}

function _glIconPicker(current, onpick) {
  var keys = GL_ICONS.slice();
  if (current && keys.indexOf(current) === -1) keys.unshift(current);   // keep a goal's own icon choosable
  return '<div class="gl-c-icons" role="group" aria-label="Icon">' + keys.map(function(k) {
    return '<button type="button" aria-label="' + glEsc(k.replace(/-/g, ' ')) + '" aria-pressed="' + (k === current) + '" onclick="' + onpick(k) + ';glMarkIcon(this)">' + glIcon(k) + '</button>';
  }).join('') + '</div>';
}
function glMarkIcon(btn) {
  var all = btn && btn.parentNode ? btn.parentNode.querySelectorAll('button') : [];
  for (var i = 0; i < all.length; i++) all[i].setAttribute('aria-pressed', String(all[i] === btn));
}

// Add: the same fields (and the same save, addGoalFromPage) as the classic form,
// plus an optional starting amount, with a short icon set
function glOpenAdd() {
  var acct = typeof _goalAccountSelect === 'function' ? _goalAccountSelect('') : '<select id="g-account"><option value="">— None —</option></select>';
  glSheet('<div class="c-sheet-hd"><h2 id="gl-sheet-title">New goal</h2><button class="c-link" type="button" onclick="glCloseSheet()">Cancel</button></div>'
    + '<div class="c-field"><label for="g-name">Name</label><input id="g-name" type="text" placeholder="e.g. Emergency fund" autocomplete="off"></div>'
    + '<div class="c-field"><label for="g-target">Target amount</label><input id="g-target" type="number" min="0" step="100" inputmode="decimal" placeholder="10000"></div>'
    + '<div class="c-field"><label for="g-date">Target date (optional)</label><input id="g-date" type="date"></div>'
    + '<div class="c-field"><label for="g-account">Linked account (optional)</label>' + acct + '</div>'
    + '<div class="c-field"><label for="g-start">Starting amount (optional)</label><input id="g-start" type="number" min="0" step="100" inputmode="decimal" placeholder="0">'
    + '<p class="c-note">What you’ve already put aside for it. With a linked account, leave it blank to start from the account’s balance today.</p></div>'
    + '<div class="c-field"><span class="gl-c-lbl">Icon</span><input type="hidden" id="g-icon" value="target">'
    + _glIconPicker('target', function(k) { return '_glNewIcon(\'' + glJs(k) + '\')'; }) + '</div>'
    + '<div class="c-actions"><button class="btn btn-primary" type="button" onclick="glSaveNew()">Add goal</button></div>');
  var n = document.getElementById('g-name'); if (n && n.focus) n.focus();
}
function _glNewIcon(k) { var el = document.getElementById('g-icon'); if (el) el.value = k; }
function glSaveNew() {
  var n = GOALS.length;
  addGoalFromPage();                         // validates, saves, toasts and redraws the page
  if (GOALS.length > n) glCloseSheet();
}

// Edit: the classic edit fields by the same ids, saved by saveGoalEdit
function glOpenEdit(id) {
  var i = glFind(id); if (i < 0) return;
  var g = GOALS[i], ctx = goalCtx();
  var live = typeof _goalLiveAccount === 'function' && !!_goalLiveAccount(g);
  var acct = (typeof _goalAccountSelect === 'function' ? _goalAccountSelect(goalAccountId(g)) : '<select id="g-account"><option value="">— None —</option></select>')
    .replace('id="g-account"', 'id="ge-account-' + i + '"');
  var hasStart = g.startAmount !== undefined && g.startAmount !== null && g.startAmount !== '';
  glSheet('<div class="c-sheet-hd"><h2 id="gl-sheet-title">Edit goal</h2><button class="c-link" type="button" onclick="glOpen(\'' + glJs(g.id) + '\')">Cancel</button></div>'
    + '<div class="c-field"><label for="ge-name-' + i + '">Name</label><input id="ge-name-' + i + '" type="text" value="' + glEsc(g.name || '') + '" autocomplete="off"></div>'
    + '<div class="c-field"><label for="ge-target-' + i + '">Target amount</label><input id="ge-target-' + i + '" type="number" min="0" step="100" inputmode="decimal" value="' + (goalTarget(g) || '') + '"></div>'
    + '<div class="c-field"><label for="ge-current-' + i + '">Saved so far' + (live ? ' (from Cash Tracker)' : '') + '</label><input id="ge-current-' + i + '" type="number" min="0" step="100" inputmode="decimal" value="' + Math.round(goalCurrent(g, ctx) * 100) / 100 + '"' + (live ? ' disabled' : '') + '></div>'
    + '<div class="c-field"><label for="ge-date-' + i + '">Target date (optional)</label><input id="ge-date-' + i + '" type="date" value="' + glEsc(g.targetDate || '') + '"></div>'
    + '<div class="c-field"><label for="ge-account-' + i + '">Linked account</label>' + acct + '</div>'
    + '<div class="c-field"><label for="ge-start-' + i + '">Plan starts from (optional)</label><input id="ge-start-' + i + '" type="number" min="0" step="100" inputmode="decimal" placeholder="0" value="' + (hasStart ? glEsc(g.startAmount) : '') + '">'
    + '<input id="ge-startdate-' + i + '" type="date" aria-label="Plan start date" value="' + glEsc(String(g.startDate || g.createdAt || '').slice(0, 10)) + '">'
    + '<p class="c-note">The amount and date the “by now” mark counts from. Blank means $0 on the day the goal was added.</p></div>'
    + '<div class="c-field"><span class="gl-c-lbl">Icon</span><input type="hidden" id="ge-icon-' + i + '" value="' + glEsc(g.icon || 'target') + '"><span id="ge-icon-preview-' + i + '" hidden></span>'
    + _glIconPicker(g.icon || 'target', function(k) { return '_goalPickIcon(' + i + ',\'' + glJs(k) + '\')'; }) + '</div>'
    + '<div class="c-actions"><button class="btn btn-primary" type="button" onclick="glSaveEdit(\'' + glJs(g.id) + '\')">Save</button></div>');
}
function glSaveEdit(id) {
  var i = glFind(id); if (i < 0) return;
  saveGoalEdit(i);                           // saves and toasts; the classic list isn't drawn here
  glRender();
  glOpen(id);
}
function glDelete(id) {
  delGoalItem(id);                           // asks first, then offers undo
  if (glFind(id) < 0) glCloseSheet();
}
