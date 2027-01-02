// Dashboard always shows the current month — no period navigation needed here.
// Analytical/trend views live in js/pages/insights.js

function _dbDaysDiff(dateStr) {
  if (!dateStr) return 9999;
  var a = new Date(today() + 'T00:00:00');
  var b = new Date(dateStr + 'T00:00:00');
  return Math.round((b - a) / 86400000);
}

// ══════════════════════════════════════════════════════════════
// GAMIFICATION — Health Score · Streaks · Nudges
// ══════════════════════════════════════════════════════════════

// ── Action Cards (static 3-item priority list) ────────────────
function generateActionCards() {
  var now = new Date();
  var yr  = now.getFullYear();
  var mo  = now.getMonth() + 1;
  var pfx = yr + '-' + String(mo).padStart(2,'0');
  var txns = activeTX();
  var cards = [];

  // ── Card 1: Top Goal ─────────────────────────────────────────
  var gctx = goalCtx();
  var activeGoals = (GOALS || []).filter(function(g) {
    var tgt = goalTarget(g);
    return tgt > 0 && goalCurrent(g, gctx) < tgt;
  });
  activeGoals.sort(function(a, b) {
    return goalCurrent(b, gctx) / goalTarget(b) - goalCurrent(a, gctx) / goalTarget(a);
  });
  if (activeGoals.length) {
    var g1   = activeGoals[0];
    var tgt1 = goalTarget(g1);
    var cur1 = goalCurrent(g1, gctx);
    var pct1 = goalPct(g1, gctx);
    var need1 = tgt1 - cur1;
    cards.push({
      num: 1, icon: g1.icon || 'target', label: 'SAVINGS GOAL',
      title: g1.name,
      body: pct1 + '% complete · ' + fmt(need1) + ' to go',
      status: pct1 >= 80 ? 'green' : pct1 >= 40 ? 'amber' : 'pink',
      statusTxt: pct1 + '%',
      link: "go('goals')", linkTxt: 'View Goal →'
    });
  } else {
    cards.push({ num:1, icon:'target', label:'SAVINGS GOAL', title:'No active goals',
      body:'Set a target to track your savings progress.',
      status:'muted', statusTxt:'Set up', link:"go('goals')", linkTxt:'Add Goal →' });
  }

  // ── Card 2: Budget status ─────────────────────────────────────
  var budgKeys = Object.keys(LBUDGETS || {});
  var topAlert = null;
  for (var bi = 0; bi < budgKeys.length; bi++) {
    var catId  = budgKeys[bi];
    var limit  = Number(LBUDGETS[catId]) || 0;
    if (!limit) continue;
    var cat    = LCATS.find(function(c){ return c.id === catId; });
    var cName  = cat ? cat.name : catId;
    var spent  = txns.filter(function(t){
      return t.type==='expense' && t.date.startsWith(pfx) && (t.catId===catId||t.category===cName);
    }).reduce(function(s,t){return s+Number(t.amount);},0);
    var pctB = limit > 0 ? (spent/limit)*100 : 0;
    if (pctB >= 70) {
      if (!topAlert || pctB > topAlert.pct) topAlert = { name:cName, pct:pctB, limit:limit, spent:spent };
    }
  }
  if (topAlert) {
    var over = topAlert.pct >= 100;
    cards.push({
      num:2, icon:'chart-bar', label:'BUDGET CHECK — ' + now.toLocaleString('en-AU',{month:'long'}).toUpperCase(),
      title: topAlert.name + (over ? ' over budget' : ' approaching limit'),
      body: Math.round(topAlert.pct) + '% of ' + fmt(topAlert.limit) + ' used'
        + (over ? ' · ' + fmt(topAlert.spent - topAlert.limit) + ' over' : ' this month'),
      status: over ? 'pink' : 'amber', statusTxt: Math.round(topAlert.pct) + '%',
      link:"go('bva')", linkTxt:'Budget Report →'
    });
  } else if (budgKeys.length) {
    cards.push({ num:2, icon:'circle-check-filled', label:'BUDGET CHECK — ' + now.toLocaleString('en-AU',{month:'long'}).toUpperCase(),
      title:'All budgets on track', body:budgKeys.length + ' categories within limit this month.',
      status:'green', statusTxt:'On track', link:"go('bva')", linkTxt:'View Budgets →' });
  } else {
    cards.push({ num:2, icon:'chart-bar', label:'BUDGET CHECK',
      title:'No budgets configured', body:'Set monthly limits to track your category spending.',
      status:'muted', statusTxt:'Set up', link:"go('bva')", linkTxt:'Set Budgets →' });
  }

  // ── Card 3: Months to hit top goal ───────────────────────────
  // Same maths as the Goals page (goals-calc.js goalEta), so both show the same date
  var avgSav = goalAvgMonthlySavings(txns, now);
  // Goals with a target date show that date on the Goals page, so project an undated one
  var undated = activeGoals.filter(function(g) { return !g.targetDate; });
  var g3  = undated[undated.length - 1]; // least-progressed undated goal
  var mos = g3 ? goalEta(g3, gctx) : null;
  if (mos !== null) {
    var projD = new Date(now.getFullYear(), now.getMonth() + mos, 1);
    var projS = projD.toLocaleString('en-AU', { month: 'long', year: 'numeric' });
    cards.push({ num:3, icon:'calendar', label:'GOAL PROJECTION',
      title: g3.name + ' — ~' + mos + ' month' + (mos!==1?'s':'') + ' away',
      body: 'At its current pace of ' + fmt(Math.round(goalPace(g3, gctx))) + '/mo'
        + ', you\'ll reach this around ' + projS + '.',
      status: mos <= 6 ? 'green' : mos <= 18 ? 'amber' : 'pink',
      statusTxt: mos + 'mo',
      link:"go('goals')", linkTxt:'View Goals →' });
  } else if (activeGoals.length && !undated.length) {
    // Every open goal has a target date: show the least-progressed one's date
    var gd = activeGoals[activeGoals.length - 1];
    var dS = new Date(gd.targetDate).toLocaleString('en-AU', { month: 'long', year: 'numeric' });
    cards.push({ num:3, icon:'calendar', label:'GOAL PROJECTION',
      title: gd.name + ' — target ' + dS,
      body: 'All your open goals have a target date. See how each is tracking on the Goals page.',
      status:'muted', statusTxt:'Dated', link:"go('goals')", linkTxt:'View Goals →' });
  } else if (activeGoals.length && avgSav > 0) {
    // Household savings are positive, but this goal's own contributions net to nothing yet
    cards.push({ num:3, icon:'calendar', label:'GOAL PROJECTION',
      title: g3.name + ' — no finish date yet',
      body:'Add a contribution to see a finish date.',
      status:'muted', statusTxt:'No pace', link:"go('goals')", linkTxt:'View Goals →' });
  } else if (activeGoals.length) {
    cards.push({ num:3, icon:'calendar', label:'GOAL PROJECTION',
      title:'Increase savings to project',
      body:'Your avg savings over the last 3 months is ' + fmt(Math.round(avgSav)) + '. Positive savings unlocks goal projections.',
      status:'pink', statusTxt:'Off track', link:"go('transactions')", linkTxt:'Review Spending →' });
  } else {
    cards.push({ num:3, icon:'calendar', label:'GOAL PROJECTION',
      title:'Add a goal to see your projection',
      body:'Once you have a savings goal we\'ll show exactly how long it will take at your current rate.',
      status:'muted', statusTxt:'Coming soon', link:"go('goals')", linkTxt:'Add Goal →' });
  }
  return cards;
}

// ── Nudge generation ───────────────────────────────────────────
function generateNudges() {
  var nudges = [];
  var now    = new Date();
  var yr     = now.getFullYear();
  var mo     = now.getMonth() + 1;
  var pfx    = yr + '-' + String(mo).padStart(2,'0');
  var day    = now.getDate();
  var txns   = activeTX();
  var moTx   = txns.filter(function(t){ return t.date && t.date.startsWith(pfx); });
  var inc    = moTx.filter(function(t){return t.type==='income';}).reduce(function(s,t){return s+Number(t.amount);},0);
  var exp    = moTx.filter(function(t){return t.type==='expense';}).reduce(function(s,t){return s+Number(t.amount);},0);
  var savRate = inc > 0 ? (inc - exp) / inc : 0;

  // Rule 1: Budget pace warning
  if (nudges.length < 3) {
    var budgKeys = Object.keys(LBUDGETS || {});
    var bestPace = null;
    for (var bi = 0; bi < budgKeys.length; bi++) {
      var catId   = budgKeys[bi];
      var limit   = Number(LBUDGETS[catId]) || 0;
      if (!limit) continue;
      var cat     = LCATS.find(function(c){ return c.id === catId; });
      var catName = cat ? cat.name : catId;
      var spent   = moTx.filter(function(t){
        return t.type==='expense' && (t.catId===catId || t.category===catName);
      }).reduce(function(s,t){ return s+Number(t.amount); }, 0);
      var pct = spent / limit;
      if (pct >= 0.70 && pct < 1.00 && day < 20) {
        if (!bestPace || pct > bestPace.pct) bestPace = { name: catName, pct: pct, limit: limit };
      }
    }
    if (bestPace) {
      var daysLeft  = new Date(yr, mo, 0).getDate() - day;
      var pctStr    = Math.round(bestPace.pct * 100);
      nudges.push({ icon: 'alert-triangle', text: '<strong>' + esc(bestPace.name) + '</strong> is at <strong>' + pctStr + '%</strong> of its ' + fmt(bestPace.limit) + ' budget and there are <strong>' + daysLeft + ' days</strong> left this month. Watch your spending here.' });
    }
  }

  // Rule 2: Budget overrun
  if (nudges.length < 3) {
    var budgKeys2 = Object.keys(LBUDGETS || {});
    var overCat   = null;
    for (var bi2 = 0; bi2 < budgKeys2.length; bi2++) {
      var catId2   = budgKeys2[bi2];
      var limit2   = Number(LBUDGETS[catId2]) || 0;
      if (!limit2) continue;
      var cat2     = LCATS.find(function(c){ return c.id === catId2; });
      var catName2 = cat2 ? cat2.name : catId2;
      var spent2   = moTx.filter(function(t){
        return t.type==='expense' && (t.catId===catId2 || t.category===catName2);
      }).reduce(function(s,t){ return s+Number(t.amount); }, 0);
      if (spent2 > limit2) {
        var over = spent2 - limit2;
        if (!overCat || over > overCat.over) overCat = { name: catName2, over: over };
      }
    }
    if (overCat) {
      nudges.push({ icon: 'alert-triangle', text: '<strong>' + esc(overCat.name) + '</strong> has gone over budget by <strong>' + fmt(overCat.over) + '</strong> this month. Consider reviewing recent transactions.' });
    }
  }

  // Rule 3: Goal nearly complete
  if (nudges.length < 3) {
    var goals = GOALS || [];
    var nctx = goalCtx();
    var bestGoal = null;
    for (var gi = 0; gi < goals.length; gi++) {
      var g      = goals[gi];
      var cur    = goalCurrent(g, nctx);
      var tgt    = _goalTarget(g);
      if (!tgt) continue;
      var gPct   = cur / tgt;
      if (gPct >= 0.80 && gPct < 1.00) {
        if (!bestGoal || gPct > bestGoal.pct) bestGoal = { name: g.name, pct: gPct, target: tgt, need: tgt - cur };
      }
    }
    if (bestGoal) {
      nudges.push({ icon: 'target', text: '<strong>' + esc(bestGoal.name) + '</strong> is at <strong>' + Math.round(bestGoal.pct*100) + '%</strong>. You need just <strong>' + fmt(bestGoal.need) + '</strong> more to reach your ' + fmt(bestGoal.target) + ' target.' });
    }
  }

  // Rule 4: Bill due soon
  if (nudges.length < 3) {
    var soonBill = null;
    var endedBill = (typeof blMayHaveEnded === 'function') ? blMayHaveEnded : function(){ return false; };
    var confirmedBills = (typeof BILLS !== 'undefined' ? BILLS : []).filter(function(b){ return b.status === 'confirmed' && b.nextDueDate && !endedBill(b); });
    for (var bli = 0; bli < confirmedBills.length; bli++) {
      var b = confirmedBills[bli];
      var daysUntil = _dbDaysDiff(b.nextDueDate);
      if (daysUntil >= 0 && daysUntil <= 7) {
        if (!soonBill || daysUntil < soonBill.daysUntil) soonBill = { name: b.displayName, daysUntil: daysUntil, amount: b.amount };
      }
    }
    if (soonBill) {
      var dStr = soonBill.daysUntil === 0 ? 'today' : ('in ' + soonBill.daysUntil + ' day' + (soonBill.daysUntil === 1 ? '' : 's'));
      nudges.push({ icon: 'calendar', text: '<strong>' + esc(soonBill.name) + '</strong> is due ' + dStr + ' (' + fmt(soonBill.amount) + ').' });
    }
  }

  // Rule 5: Good savings rate
  if (nudges.length < 3 && savRate >= 0.20 && inc > 0) {
    nudges.push({ icon: 'star', text: 'Great work — you\'re saving <strong>' + Math.round(savRate*100) + '%</strong> of your income this month. That\'s above the 20% target. Keep it up!' });
  }

  // Rule 6: Low savings rate
  if (nudges.length < 3 && savRate > 0 && savRate < 0.10 && inc > 0) {
    var moreNeeded = Math.round(inc * 0.20 - (inc - exp));
    nudges.push({ icon: 'bulb', text: 'You\'re saving <strong>' + Math.round(savRate*100) + '%</strong> of income this month. Reaching 20% (<strong>' + fmt(moreNeeded) + ' more</strong> per month) would significantly accelerate your financial goals.' });
  }

  // Rule 7: Mortgage milestone
  if (nudges.length < 3) {
    var mBal2 = Number(MORTGAGE.balance) || 0;
    var mVal2 = Number(MORTGAGE.homeValue) || 0;
    if (mBal2 && mVal2) {
      var lvr2 = mBal2 / mVal2 * 100;
      if (lvr2 >= 78 && lvr2 <= 82) {
        var milestone = lvr2 < 80 ? 'you\'ve just crossed below 80%' : 'you\'re nearly there';
        nudges.push({ icon: 'home', text: 'Your mortgage LVR is <strong>' + lvr2.toFixed(1) + '%</strong>. Crossing below 80% is a major milestone — ' + milestone + '.' });
      }
    }
  }

  // Rule 8: Prior month savings performance
  if (nudges.length < 3) {
    var priorD = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    var priorPfx = priorD.getFullYear() + '-' + String(priorD.getMonth()+1).padStart(2,'0');
    var priorMonLabel = priorD.toLocaleString('en-AU', { month: 'long' });
    var priorTx = activeTX().filter(function(t){ return t.date && t.date.startsWith(priorPfx); });
    var priorInc = priorTx.filter(function(t){return t.type==='income';}).reduce(function(s,t){return s+Number(t.amount);},0);
    var priorExp = priorTx.filter(function(t){return t.type==='expense';}).reduce(function(s,t){return s+Number(t.amount);},0);
    if (priorInc > 0) {
      var priorSaved   = priorInc - priorExp;
      var priorSavePct = Math.round((priorSaved / priorInc) * 100);
      if (priorSaved > 0 && priorSavePct >= 20) {
        nudges.push({ icon: 'trending-up', text: '<strong>' + priorMonLabel + ':</strong> You saved <strong>' + fmt(priorSaved) + '</strong> (' + priorSavePct + '% of income). Great momentum — keep it going this month!' });
      } else if (priorSaved < 0) {
        nudges.push({ icon: 'bolt', text: '<strong>' + priorMonLabel + ':</strong> spending exceeded income by <strong>' + fmt(Math.abs(priorSaved)) + '</strong>. This month is a chance to reset — focus on cutting back.' });
      } else if (priorSavePct < 10) {
        nudges.push({ icon: 'chart-bar', text: '<strong>' + priorMonLabel + ':</strong> savings rate was <strong>' + priorSavePct + '%</strong>. Aiming for 20% this month (' + fmt(Math.round(priorInc * 0.20)) + ') would make a real difference.' });
      }
    }
  }

  // Rule 9: Prior month budget performance
  if (nudges.length < 3) {
    var priorD2 = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    var priorPfx2 = priorD2.getFullYear() + '-' + String(priorD2.getMonth()+1).padStart(2,'0');
    var priorMonLabel2 = priorD2.toLocaleString('en-AU', { month: 'long' });
    var budgKeys3 = Object.keys(LBUDGETS || {});
    var overCount = 0;
    var topOver = null;
    for (var bi3 = 0; bi3 < budgKeys3.length; bi3++) {
      var catId3   = budgKeys3[bi3];
      var limit3   = Number(LBUDGETS[catId3]) || 0;
      if (!limit3) continue;
      var cat3     = LCATS.find(function(c){ return c.id === catId3; });
      var catName3 = cat3 ? cat3.name : catId3;
      var priorSpent = activeTX().filter(function(t){
        return t.type==='expense' && t.date && t.date.startsWith(priorPfx2) && (t.catId===catId3 || t.category===catName3);
      }).reduce(function(s,t){ return s+Number(t.amount); },0);
      if (priorSpent > limit3) {
        overCount++;
        var overAmt = priorSpent - limit3;
        if (!topOver || overAmt > topOver.amt) topOver = { name: catName3, amt: overAmt };
      }
    }
    if (budgKeys3.length > 0) {
      if (overCount === 0) {
        nudges.push({ icon: 'trophy', text: '<strong>' + priorMonLabel2 + ':</strong> all budgets stayed on track. Clean sweep — great discipline going into this month!' });
      } else if (topOver) {
        nudges.push({ icon: 'alert-triangle', text: '<strong>' + priorMonLabel2 + ':</strong> <strong>' + overCount + ' categor' + (overCount===1?'y':'ies') + '</strong> went over budget. <strong>' + esc(topOver.name) + '</strong> was the biggest overspend (' + fmt(topOver.amt) + ' over). Watch it this month.' });
      }
    }
  }

  // Rule 10: Goals vs spending alignment
  if (nudges.length < 3 && GOALS && GOALS.length) {
    var totalPct = 0, goalCount = 0, actx = goalCtx();
    for (var gi2 = 0; gi2 < GOALS.length; gi2++) {
      var g2  = GOALS[gi2];
      var cur2 = goalCurrent(g2, actx);
      var tgt2 = _goalTarget(g2);
      if (tgt2 > 0) { totalPct += (cur2/tgt2)*100; goalCount++; }
    }
    if (goalCount > 0) {
      var avgGoalPct = Math.round(totalPct / goalCount);
      if (avgGoalPct < 40 && savRate < 0.10 && inc > 0) {
        nudges.push({ icon: 'target', text: 'Your goals are <strong>' + avgGoalPct + '% funded</strong> on average and savings rate is low this month. Even redirecting <strong>' + fmt(Math.round(inc * 0.05)) + '</strong> more to savings would accelerate your goals.' });
      } else if (avgGoalPct >= 60) {
        nudges.push({ icon: 'star', text: 'Your goals are <strong>' + avgGoalPct + '% funded</strong> on average — you\'re well on track. Keep the momentum going!' });
      }
    }
  }

  // Rule 11: Fallback
  if (!nudges.length) {
    nudges.push({ icon: 'circle-check-filled', text: 'Everything looks on track this month. Keep up the good habits!' });
  }

  return nudges;
}

// ── Celebration toast + confetti ───────────────────────────────
function triggerCelebration(title, subtitle) {
  var overlay = document.getElementById('celebration-overlay');
  var toast   = document.getElementById('celebration-toast');
  var titleEl = document.getElementById('toast-title');
  var subEl   = document.getElementById('toast-sub');
  if (!toast || !titleEl || !subEl) return;

  titleEl.textContent = title || '';
  subEl.textContent   = subtitle || '';
  toast.classList.add('show');

  // Confetti
  var colors = ['#F0538A','#00C896','#F59E0B','#F56CA0','#22D9A9'];
  var pieces = 18;
  for (var ci = 0; ci < pieces; ci++) {
    (function() {
      var piece = document.createElement('div');
      piece.className = 'confetti-piece';
      var size = 6 + Math.random() * 8;
      var left = 10 + Math.random() * 80;
      var color = colors[Math.floor(Math.random() * colors.length)];
      piece.style.cssText = 'width:' + size + 'px;height:' + size + 'px;left:' + left + 'vw;top:30vh;background:' + color + ';transition:all 1s ease;';
      document.body.appendChild(piece);
      setTimeout(function() {
        piece.style.opacity = '1';
        piece.style.top = (30 + Math.random() * 40) + 'vh';
        piece.style.left = (left + (Math.random() - 0.5) * 10) + 'vw';
        piece.style.transform = 'rotate(' + (Math.random()*360) + 'deg)';
      }, 30);
      setTimeout(function() {
        piece.style.opacity = '0';
        setTimeout(function() { if (piece.parentNode) piece.parentNode.removeChild(piece); }, 500);
      }, 1000);
    })();
  }

  setTimeout(function() {
    toast.classList.remove('show');
  }, 3000);
}

let dbMode  = 'month';
let dbYear  = new Date().getFullYear();
let dbMonth = new Date().getMonth() + 1;

// Read a CSS token at render time so Chart.js picks up the active theme
function dbToken(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '';
}

function dbPeriodStr() {
  if (dbMode === 'year') return String(dbYear);
  return dbYear + '-' + String(dbMonth).padStart(2, '0');
}
function dbPeriodLabel() {
  if (dbMode === 'year') return String(dbYear);
  return new Date(dbYear, dbMonth - 1, 1).toLocaleString('en-AU', { month: 'long', year: 'numeric' });
}
function dbPrevPeriodStr() {
  if (dbMode === 'year') return String(dbYear - 1);
  const pm = dbMonth === 1 ? 12 : dbMonth - 1;
  const py = dbMonth === 1 ? dbYear - 1 : dbYear;
  return py + '-' + String(pm).padStart(2, '0');
}
function dbDaysInPeriod() {
  if (dbMode === 'year') return 365;
  return new Date(dbYear, dbMonth, 0).getDate();
}

// ══════════════════════════════════════════════════════════════
// MAIN RENDER
// ══════════════════════════════════════════════════════════════

var _dbBudgetChart = null;

function renderDashboard() {
  dbMode  = 'month';
  dbYear  = new Date().getFullYear();
  dbMonth = new Date().getMonth() + 1;

  // ── Data-recording side effects (kept from the previous dashboard) ──
  try { migrateTxCategories(); } catch(e) {}
  try { if (typeof blEnsureBillsReady === 'function') blEnsureBillsReady(); } catch(e) { console.warn('bills ready', e); }

  // The redesigned Home (js/pages/home.js), unless you chose the classic dashboard
  if (typeof kdHomeRender === 'function' && !(typeof hmUsesClassic === 'function' && hmUsesClassic())) {
    try { kdHomeRender(); return; } catch(e) { console.error('home render', e); }
  }
  try { kdRenderDashboard(); }
  catch(e) { console.error('dashboard render', e); }
  // A way back to the new Home from the classic dashboard
  try {
    var pg = document.getElementById('page-dashboard');
    if (pg && typeof hmClassic === 'function' && pg.insertAdjacentHTML) pg.insertAdjacentHTML('afterbegin', '<div class="hm-classic-note"><button class="btn btn-ghost btn-sm" onclick="hmClassic(false)">Try the new Home</button></div>');
  } catch(e) {}
}

// ══════════════════════════════════════════════════════════════
// REDESIGNED DASHBOARD — 3×2 tile grid, wired to real data,
// tailored by the onboarding profile (kf_profile).
// ══════════════════════════════════════════════════════════════
var kdCycle = ['var(--pink)', 'var(--green)', 'var(--amber)', '#f48cb2'];

function kdGet(key, def) { try { var v = localStorage.getItem(key); return v === null ? def : v; } catch(e) { return def; } }
function kdGetJSON(key, def) { try { var v = localStorage.getItem(key); return v ? (JSON.parse(v) || def) : def; } catch(e) { return def; } }

function kdShort(n) {
  n = Math.round(Number(n) || 0); var a = Math.abs(n), s;
  if (a >= 1000000) s = '$' + (a / 1000000).toFixed(a % 1000000 === 0 ? 0 : 1) + 'm';
  else if (a >= 1000) s = '$' + (a / 1000).toFixed(a % 1000 === 0 ? 0 : 1) + 'k';
  else s = '$' + a;
  return n < 0 ? '−' + s : s;
}
function kdEsc(s) { return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }


function kdSparkReal(vals, up) {
  vals = (vals && vals.length) ? vals : [0, 0];
  if (vals.length === 1) vals = [vals[0], vals[0]];
  var w = 96, h = 40, pad = 4;
  var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
  var rng = (max - min) || 1, ih = h - pad * 2;
  var coords = vals.map(function(v, i) {
    var x = (i / (vals.length - 1)) * w;
    var y = pad + (1 - ((v - min) / rng)) * ih;
    return x.toFixed(1) + ',' + y.toFixed(1);
  });
  var color = up ? 'var(--green)' : 'var(--amber)';
  var fill = up ? 'rgba(0,200,150,0.12)' : 'rgba(245,158,11,0.12)';
  return '<svg width="100%" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" class="kd-spark-svg">'
    + '<polyline points="0,' + h + ' ' + coords.join(' ') + ' ' + w + ',' + h + '" fill="' + fill + '" stroke="none"/>'
    + '<polyline points="' + coords.join(' ') + '" fill="none" stroke="' + color + '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'
    + '<circle cx="' + w + '" cy="' + coords[coords.length - 1].split(',')[1] + '" r="2.2" fill="' + color + '"/></svg>';
}

function kdDonut(segs) {
  var total = segs.reduce(function(s, x) { return s + Math.max(x.value, 0); }, 0) || 1;
  var C = 2 * Math.PI * 46, acc = 0, circles = '';
  segs.forEach(function(x) {
    var len = (Math.max(x.value, 0) / total) * C;
    circles += '<circle cx="58" cy="58" r="46" fill="none" stroke="' + x.color + '" stroke-width="15" stroke-dasharray="' + len.toFixed(1) + ' ' + (C - len).toFixed(1) + '" stroke-dashoffset="' + (-acc).toFixed(1) + '" transform="rotate(-90 58 58)"/>';
    acc += len;
  });
  return '<svg width="116" height="116" viewBox="0 0 116 116" role="img" class="kd-donut-svg">'
    + '<circle cx="58" cy="58" r="46" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="15"/>'
    + circles
    + '<text x="58" y="62" text-anchor="middle" fill="#6278A0" font-family="DM Sans,sans-serif" font-size="11">assets</text></svg>';
}

function kdRing(pct, color, size) {
  size = size || 64;
  var r = size * 0.375, cx = size / 2, sw = size * 0.125;
  var C = 2 * Math.PI * r, len = (pct / 100) * C;
  var fs = Math.round(size * 0.172);
  return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '" role="img">'
    + '<circle cx="' + cx + '" cy="' + cx + '" r="' + r + '" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="' + sw + '"/>'
    + '<circle cx="' + cx + '" cy="' + cx + '" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="' + sw + '" stroke-dasharray="' + len.toFixed(1) + ' ' + (C - len).toFixed(1) + '" stroke-linecap="round" transform="rotate(-90 ' + cx + ' ' + cx + ')"/>'
    + '<text x="' + cx + '" y="' + (cx + fs * 0.32) + '" text-anchor="middle" fill="' + color + '" font-family="DM Mono,monospace" font-size="' + fs + '" font-weight="600">' + pct + '%</text></svg>';
}

// Real 12-month forecast chart, sourced from the Forecast tab's own fc2GetMonths() data
function kdForecastChartReal(months) {
  if (!months || months.length < 2) return '<div class="kd-empty">Add income &amp; expenses to see a forecast.</div>';
  var W = 300, H = 124, pad = 10, n = months.length;
  var nets = months.map(function(m){ return Number(m.net) || 0; });
  var min = Math.min.apply(null, nets.concat([0])), max = Math.max.apply(null, nets.concat([0]));
  var rng = (max - min) || 1;
  function X(i){ return (i / (n - 1)) * W; }
  function Y(v){ return pad + (1 - ((v - min) / rng)) * (H - pad * 2); }
  var coords = nets.map(function(v, i){ return X(i).toFixed(1) + ',' + Y(v).toFixed(1); });
  var zeroY = Y(0).toFixed(1);
  var lowIdx = 0, lowV = nets[0];
  for (var i = 1; i < n; i++) { if (nets[i] < lowV) { lowV = nets[i]; lowIdx = i; } }
  return '<svg width="100%" height="100%" viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="xMidYMid meet" role="img">'
    + '<defs><linearGradient id="kdfcgrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="rgba(0,200,150,0.22)"/><stop offset="100%" stop-color="rgba(0,200,150,0)"/></linearGradient></defs>'
    + '<line x1="0" y1="'+zeroY+'" x2="'+W+'" y2="'+zeroY+'" stroke="rgba(255,255,255,0.08)" stroke-width="0.8" stroke-dasharray="2 3"/>'
    + '<polyline points="0,'+zeroY+' '+coords.join(' ')+' '+W+','+zeroY+'" fill="url(#kdfcgrad)" stroke="none"/>'
    + '<text x="4" y="'+(pad+8)+'" fill="#6278A0" font-family="DM Sans,sans-serif" font-size="8">today</text>'
    + '<polyline points="'+coords.join(' ')+'" fill="none" stroke="var(--green)" stroke-width="2" stroke-dasharray="4 3" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>'
    + '<circle cx="'+X(lowIdx).toFixed(1)+'" cy="'+Y(lowV).toFixed(1)+'" r="3" fill="var(--amber)"/></svg>';
}

// ── Per-category budget vs actual for a month prefix (YYYY-MM) ──
function dbBudgetActuals(prefix) {
  var txns = (typeof activeTX === 'function') ? activeTX() : [];
  var keys = Object.keys((typeof LBUDGETS !== 'undefined' && LBUDGETS) ? LBUDGETS : {});
  var rows = [];
  for (var i = 0; i < keys.length; i++) {
    var catId = keys[i]; var cap = Number(LBUDGETS[catId]) || 0; if (!cap) continue;
    var cat = (typeof LCATS !== 'undefined' && LCATS) ? LCATS.find(function(c){ return c.id === catId; }) : null;
    var nm = cat ? cat.name : catId;
    var col = (cat && cat.color) ? cat.color : 'var(--green)';
    var spent = txns.filter(function(t){
      return t.type === 'expense' && t.date && t.date.indexOf(prefix) === 0 && (t.catId === catId || t.category === nm);
    }).reduce(function(s,t){ return s + Number(t.amount || 0); }, 0);
    rows.push({ name: nm, color: col, cap: cap, spent: spent });
  }
  var budgeted = rows.reduce(function(s,r){ return s + r.cap; }, 0);
  var spent = rows.reduce(function(s,r){ return s + r.spent; }, 0);
  return { rows: rows, budgeted: budgeted, spent: spent, left: budgeted - spent };
}

// Category name under a budget bar: whole words while they fit in about 10 characters,
// so "Childcare" and "Holidays" read in full and long names end with an ellipsis.
function kdBudgetLabel(name) {
  name = String(name || '').trim();
  if (name.length <= 10) return name;
  var out = '';
  name.split(/\s+/).some(function(w) {
    var next = out ? out + ' ' + w : w;
    if (next.length > 10) return true;
    out = next; return false;
  });
  return (out || name.slice(0, 9)) + '…';
}

function kdBudgetChart(rows) {
  rows = rows.slice().sort(function(a,b){ return b.cap - a.cap; }).slice(0, 6);
  if (!rows.length) return '<div class="kd-empty">No budgets set yet.</div>';
  var scale = 1;
  rows.forEach(function(r){ scale = Math.max(scale, r.cap, r.spent); });
  // Every bar shares one scale, so an over-budget bar is as tall as what was spent and the
  // limit shows as a line across it. Over uses the danger colour, never the theme's primary.
  var baseY = 110, maxH = 92, bw = 34, step = 48, x0 = 10;
  var svg = '<svg width="100%" height="100%" viewBox="0 0 300 140" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Spending against each budget">'
    + '<line x1="0" y1="110" x2="300" y2="110" stroke="rgba(255,255,255,0.06)" stroke-width="0.5"/>'
    + '<line x1="0" y1="80" x2="300" y2="80" stroke="rgba(255,255,255,0.04)" stroke-width="0.5"/>'
    + '<line x1="0" y1="50" x2="300" y2="50" stroke="rgba(255,255,255,0.04)" stroke-width="0.5"/>';
  rows.forEach(function(r, i) {
    var x = x0 + step * i;
    var label = kdEsc(kdBudgetLabel(r.name));
    var pct = r.cap ? (r.spent / r.cap) : 0;
    var over = r.cap > 0 && r.spent > r.cap;
    var capH = Math.min(maxH, (r.cap / scale) * maxH);
    var spendH = Math.min(maxH, (r.spent / scale) * maxH);
    var color = over ? 'var(--red)' : pct >= 0.8 ? 'var(--amber)' : 'var(--green)';
    var tip = kdEsc(r.name || '') + ': ' + fmtWhole(r.spent) + ' of ' + fmtWhole(r.cap)
      + (over ? ' (' + fmtWhole(r.spent - r.cap) + ' over)' : '');
    svg += '<g><title>' + tip + '</title>'
      + '<rect x="' + x + '" y="' + (baseY - capH) + '" width="' + bw + '" height="' + capH + '" rx="3" fill="rgba(0,200,150,0.16)"/>'
      + '<rect x="' + x + '" y="' + (baseY - spendH) + '" width="' + bw + '" height="' + spendH + '" rx="3" fill="' + color + '"/>';
    if (over) {
      svg += '<line x1="' + (x - 2) + '" y1="' + (baseY - capH) + '" x2="' + (x + bw + 2) + '" y2="' + (baseY - capH) + '" stroke="var(--text)" stroke-width="1.2"/>'
        + '<text x="' + (x + bw/2) + '" y="' + Math.max(8, baseY - spendH - 4) + '" text-anchor="middle" fill="var(--red)" font-family="DM Mono,monospace" font-size="7">+' + kdEsc(kdShort(r.spent - r.cap)) + '</text>';
    }
    svg += '<text x="' + (x + bw/2) + '" y="127" text-anchor="middle" fill="#6278A0" font-family="DM Sans,sans-serif" font-size="7.5">' + label + '</text></g>';
  });
  return svg + '</svg>';
}

// ── Account kind/icon/colour inferred from the account name ──
function kdAcctMeta(name) {
  var n = (name || '').toLowerCase();
  if (/sav|emerg/.test(n))   return { kind: 'Savings',     i: 'ti-pig-money',    c: 'var(--green)' };
  if (/offset/.test(n))      return { kind: 'Offset',      i: 'ti-shield-check', c: 'var(--pink)'  };
  if (/joint/.test(n))       return { kind: 'Joint',       i: 'ti-users',        c: 'var(--pink)'  };
  if (/credit|card/.test(n)) return { kind: 'Credit card', i: 'ti-credit-card',  c: 'var(--muted)' };
  if (/business/.test(n))    return { kind: 'Business',    i: 'ti-briefcase',    c: 'var(--green)' };
  if (/everyday|spend|transac/.test(n)) return { kind: 'Everyday', i: 'ti-credit-card', c: 'var(--pink)' };
  return { kind: 'Transaction', i: 'ti-wallet', c: 'var(--amber)' };
}

// ── Show/hide accounts on the Bank accounts dashboard tile ────
var KD_HIDDEN_ACCTS_KEY = 'kf_dashboard_hidden_accounts';
function kdHiddenAccounts() {
  return kdGetJSON(KD_HIDDEN_ACCTS_KEY, []) || [];
}
function kdToggleAcctVisible(id) {
  var hidden = kdHiddenAccounts();
  var idx = hidden.indexOf(id);
  if (idx === -1) hidden.push(id); else hidden.splice(idx, 1);
  try { localStorage.setItem(KD_HIDDEN_ACCTS_KEY, JSON.stringify(hidden)); } catch(e) {}
  renderAcctVisModal();
  kdRenderDashboard();
}
function openAcctVisModal() {
  renderAcctVisModal();
  var m = document.getElementById('acct-vis-modal');
  if (m) m.classList.add('open');
}
function closeAcctVisModal() {
  var m = document.getElementById('acct-vis-modal');
  if (m) m.classList.remove('open');
}
function renderAcctVisModal() {
  var el = document.getElementById('acct-vis-modal-body');
  if (!el) return;
  var accts = (typeof CT_ACCTS !== 'undefined' && CT_ACCTS) ? CT_ACCTS : [];
  var hidden = kdHiddenAccounts();
  var months = (typeof ctAllMonths === 'function') ? ctAllMonths() : [];
  var lm = months.length ? months[months.length - 1] : null;
  if (!accts.length) { el.innerHTML = '<div class="kd-empty">No accounts yet.</div>'; return; }
  el.innerHTML = accts.map(function(a) {
    var nm = (typeof ctLabel === 'function') ? ctLabel(a) : a.id;
    var bal = lm ? ctAudBalanceAt(a.id, lm).value : 0;
    var isHidden = hidden.indexOf(a.id) !== -1;
    return '<label class="acctvis-row">'
      + '<input type="checkbox" ' + (isHidden ? '' : 'checked') + ' onchange="kdToggleAcctVisible(\'' + jsq(a.id) + '\')"/>'
      + '<span class="acctvis-name">' + kdEsc(nm) + '</span>'
      + '<span class="acctvis-bal">' + fmtWhole(bal) + '</span>'
      + '</label>';
  }).join('');
}

// ── Notifications modal — recommended actions & insights ───────
function openNotifModal() {
  renderNotifModal();
  var m = document.getElementById('notif-modal');
  if (m) m.classList.add('open');
}
function closeNotifModal() {
  var m = document.getElementById('notif-modal');
  if (m) m.classList.remove('open');
}
function renderNotifModal() {
  var el = document.getElementById('notif-modal-body');
  if (!el) return;
  var cards = [], nudges = [];
  try { cards = generateActionCards() || []; } catch(e) { console.warn('generateActionCards', e); }
  try { nudges = generateNudges() || []; } catch(e) { console.warn('generateNudges', e); }

  var sc = {
    green: { bg:'rgba(0,200,150,0.12)', color:'var(--success)', bdr:'rgba(0,200,150,0.25)' },
    amber: { bg:'rgba(245,158,11,0.12)', color:'var(--warn)', bdr:'rgba(245,158,11,0.25)' },
    pink:  { bg:'rgba(240,83,138,0.12)', color:'var(--primary)', bdr:'rgba(240,83,138,0.25)' },
    muted: { bg:'rgba(98,120,160,0.1)', color:'var(--muted)', bdr:'rgba(98,120,160,0.2)' }
  };

  var cardsHtml = cards.map(function(c) {
    var s = sc[c.status] || sc.muted;
    return '<div class="notif-item">'
      + '<div class="notif-item-ic" style="background:' + s.bg + '">' + iconTag(c.icon) + '</div>'
      + '<div class="notif-item-body">'
      + '<div class="notif-item-lbl">' + kdEsc(c.label) + '</div>'
      + '<div class="notif-item-title">' + kdEsc(c.title) + '</div>'
      + '<div class="notif-item-desc">' + c.body + '</div>'
      + '<a href="#" onclick="closeNotifModal();' + c.link + ';return false;" class="notif-item-link">' + kdEsc(c.linkTxt) + '</a>'
      + '</div>'
      + '<div class="notif-item-status" style="background:' + s.bg + ';color:' + s.color + ';border:1px solid ' + s.bdr + '">' + kdEsc(c.statusTxt) + '</div>'
      + '</div>';
  }).join('');

  var nudgesHtml = nudges.map(function(n) {
    return '<div class="notif-nudge"><span class="notif-nudge-ic">' + iconTag(n.icon) + '</span><span>' + n.text + '</span></div>';
  }).join('');

  // What's new leads when there's something unread; otherwise it's a quiet link at the end.
  var wn = (typeof wnNotifParts === 'function') ? wnNotifParts() : { lead: '', tail: '' };
  el.innerHTML = wn.lead
    + (cardsHtml ? '<div class="notif-section-lbl' + (wn.lead ? ' notif-section-lbl--gap' : '') + '">Priorities</div>' + cardsHtml : '')
    + (nudgesHtml ? '<div class="notif-section-lbl notif-section-lbl--gap">Smart insights</div>' + nudgesHtml : '')
    + (!cardsHtml && !nudgesHtml && !wn.lead ? '<div class="kd-empty">Nothing to flag right now — you\'re all caught up.</div>' : '')
    + wn.tail;
}

// ── Period selector — drives the cashflow & budget tiles ───────
var kdPeriod = 'lastMonth'; // 'lastMonth' | 'ytd' | 'lastYear'

function kdSetPeriod(p) {
  kdPeriod = p;
  kdRenderDashboard();
}

function kdMonthPrefixesInRange(startYM, endYM) {
  var out = [];
  var sy = +startYM.slice(0,4), sm = +startYM.slice(5,7);
  var ey = +endYM.slice(0,4), em = +endYM.slice(5,7);
  var y = sy, m = sm;
  while (y < ey || (y === ey && m <= em)) {
    out.push(y + '-' + String(m).padStart(2,'0'));
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
}

function kdPeriodRange(period) {
  var now = new Date();
  // `period` is the matching core.js period, so budgets are read and pro-rated as the
  // Budget page does (null only where core.js isn't loaded)
  var hasCore = typeof kcPeriod === 'function';
  if (period === 'ytd') {
    var yStart = now.getFullYear() + '-01';
    var yNow   = now.getFullYear() + '-' + String(now.getMonth()+1).padStart(2,'0');
    return {
      start: yStart + '-01', end: today(), label: 'Year to date', deltaSuffix: 'year to date',
      months: kdMonthPrefixesInRange(yStart, yNow),
      period: hasCore ? kcPeriod('calendar', now.getFullYear(), now) : null
    };
  }
  if (period === 'lastYear') {
    var y = now.getFullYear() - 1;
    return {
      start: y + '-01-01', end: y + '-12-31', label: 'Last year', deltaSuffix: 'last year',
      months: kdMonthPrefixesInRange(y + '-01', y + '-12'),
      period: hasCore ? kcPeriod('calendar', y, now) : null
    };
  }
  // lastMonth (default)
  var lmDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  var lmPfx  = lmDate.getFullYear() + '-' + String(lmDate.getMonth()+1).padStart(2, '0');
  var lastDay = new Date(lmDate.getFullYear(), lmDate.getMonth()+1, 0).getDate();
  return {
    start: lmPfx + '-01', end: lmPfx + '-' + String(lastDay).padStart(2,'0'), label: 'Last month', deltaSuffix: 'last month',
    months: [lmPfx],
    // One whole month that has ended
    period: hasCore ? { mode: 'calendar', months: [lmPfx], monthsElapsed: 1, complete: true, current: false } : null
  };
}

// Income/expenses/surplus for a date range (inclusive), transfers excluded
function kdPeriodCashflow(range) {
  // The one spending rule every page uses (core.js)
  if (range.period && typeof kcTotals === 'function') {
    var tot = kcTotals(range.period);
    return { income: tot.income, expenses: tot.spent, surplus: tot.income - tot.spent };
  }
  var txns = (typeof activeTX === 'function') ? activeTX() : [];
  var inc = 0, exp = 0;
  txns.forEach(function(t) {
    if (!t.date || t.date < range.start || t.date > range.end) return;
    if (t.catId === 'transfers' || (t.category||'').toLowerCase() === 'transfers') return;
    if (t.type === 'income') inc += Number(t.amount) || 0;
    else if (t.type === 'expense') exp += Number(t.amount) || 0;
  });
  return { income: inc, expenses: exp, surplus: inc - exp };
}

// Change in net worth over the period, from the same month-by-month history as the Assets
// tab: the end of the period (or today, for a period that runs to now) against the end of
// the month before it starts. null when either end has no known net worth, so the tile
// never shows income minus spending in its place.
function kdNetWorthChange(range) {
  if (!range || !range.months || !range.months.length || typeof nwMonthly !== 'function') return null;
  var byMonth = {};
  (nwMonthly() || []).forEach(function(e) { if (e && e.month) byMonth[e.month] = e; });
  var first = range.months[0], last = range.months[range.months.length - 1];
  var y = +first.slice(0, 4), m = +first.slice(5, 7) - 1;
  if (m === 0) { m = 12; y--; }
  var before = byMonth[y + '-' + String(m).padStart(2, '0')];
  var curMo = (typeof _nwCurrentMonth === 'function') ? _nwCurrentMonth() : '';
  var end = (last >= curMo && typeof computeCurrentNetWorth === 'function') ? computeCurrentNetWorth() : byMonth[last];
  if (!before || !end || before.netWorth == null || end.netWorth == null) return null;
  return end.netWorth - before.netWorth;
}

// Budget vs actual for the period, as the Budget page works it out (core.js): the budget in
// force in each month, pro-rated to today in a period that's still running (a lumpy
// category expects its whole budget), and spending by the one rule in kcTotals.
// Before, the current month counted a full month's budget and last year used today's
// budgets times 12.
function kdBudgetActualsRange(range) {
  var period = range && range.period;
  var rows = [];
  if (!period || typeof kcPeriodBudget !== 'function') return { rows: rows, budgeted: 0, spent: 0, left: 0 };
  var tot = kcTotals(period);
  kcBudgetedCats(period).forEach(function(catId) {
    var b = kcPeriodBudget(catId, period);
    if (!(b.full > 0)) return;
    var cat = (typeof LCATS !== 'undefined' && LCATS) ? LCATS.find(function(c){ return c.id === catId; }) : null;
    var nm  = cat ? cat.name : catId;
    var col = (cat && cat.color) ? cat.color : 'var(--green)';
    rows.push({ name: nm, color: col, cap: period.complete || b.lumpy ? b.full : b.toDate, spent: tot.byCat[catId] || 0 });
  });
  var budgeted = rows.reduce(function(s,r){ return s + r.cap; }, 0);
  var spent = rows.reduce(function(s,r){ return s + r.spent; }, 0);
  return { rows: rows, budgeted: budgeted, spent: spent, left: budgeted - spent };
}

// Investment properties kept in the Investment Property module (kf_ip_properties), at
// their market value. One linked to a Mortgage-page property is already in nw.property,
// so it isn't counted again. Before, this was always $0.
function kdInvestmentPropertyValue() {
  var props = kdGetJSON('kf_ip_properties', []);
  if (!Array.isArray(props)) return 0;
  return props.reduce(function(s, p) {
    if (!p || String(p.keldaLoanRef || '').indexOf('mortgage:') === 0 || p.keldaLoanRef === 'mortgage_primary') return s;
    return s + (Number(p.currentMarketValue) || 0);
  }, 0);
}

// ══ Main render ══
// One announcement card at a time: the Tax (Beta) intro, else What's new.
// What's new isn't asked until the Tax card is gone, so its 14-day clock
// only starts once it can actually be seen.
function kdNewsCardHtml() {
  var tax = (typeof taxDashboardCardHtml === 'function') ? taxDashboardCardHtml() : '';
  if (tax) return tax;
  return (typeof whatsNewCardHtml === 'function') ? whatsNewCardHtml() : '';
}

function kdNwDeltaText(change, range) {
  if (change == null) return 'No net worth history for ' + range.label.toLowerCase() + ' yet';
  return (change >= 0 ? '↑ ' : '↓ ') + fmtWhole(Math.abs(change)) + ' ' + range.deltaSuffix;
}

function kdRenderDashboard() {
  var host = document.getElementById('page-dashboard');
  if (!host) return;

  var profile = kdGet('kf_profile', 'full') || 'full';
  var name = kdGet('kf_user_name', '') || (typeof getUserName === 'function' ? getUserName(activeProfile) : '');
  if (!name || name === 'joint') name = 'there';
  var first = name.charAt(0).toUpperCase();
  var u2 = kdGet('kf_user2_name', '') || '';

  var now = new Date(), hr = now.getHours();
  var greet = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  var dateStr = now.toLocaleDateString('en-AU', { weekday:'short', day:'numeric', month:'short', year:'numeric' });

  // Last completed month (still used as the Budget/Bills tiles' "as of" anchor)
  var lmDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  var lmY = lmDate.getFullYear(), lmM = lmDate.getMonth() + 1;
  var lmPrefix = lmY + '-' + String(lmM).padStart(2, '0');
  var lmSum = (typeof getMonthSummary === 'function') ? getMonthSummary(lmY, lmM) : { income:0, expenses:0, surplus:0 };

  // Period selector (Last Month / Year to Date / Last Year) — drives cashflow & budget tiles
  var range = kdPeriodRange(kdPeriod);
  var periodCF = kdPeriodCashflow(range);

  // Cash accounts + balances
  var months = (typeof ctAllMonths === 'function') ? ctAllMonths() : [];
  var lm = months.length ? months[months.length - 1] : null;
  var prevM = months.length >= 2 ? months[months.length - 2] : null;
  var last6 = months.slice(-6);
  var accts = (typeof CT_ACCTS !== 'undefined' && CT_ACCTS) ? CT_ACCTS : [];
  function bal(id, m) { return ctAudBalanceAt(id, m).value; }
  var cash = accts.reduce(function(s, a) { return s + (lm ? bal(a.id, lm) : 0); }, 0);
  var prevCash = accts.reduce(function(s, a) { return s + (prevM ? bal(a.id, prevM) : 0); }, 0);

  var nw = (typeof computeCurrentNetWorth === 'function')
    ? computeCurrentNetWorth()
    : { bank: cash, super_: 0, property: 0, equities: 0, liabilities: 0, netWorth: cash };

  var kfAssets = kdGetJSON('kf_assets', []);
  var nwChange = kdNetWorthChange(range);

  // ── TILE 1 — Net worth / Total balance ──
  // nw (computeCurrentNetWorth) is the single source of truth shared with the Assets tab,
  // so the figure shown here always matches go('assets').
  var nwTitle, nwBig, nwDelta, segs;
  if (profile === 'household') {
    var mlist = (typeof liabAllMortgages === 'function') ? liabAllMortgages() : [];
    var mBal = 0, mHome = 0;
    mlist.forEach(function(m){ mBal += Number(m.balance) || 0; mHome += Number(m.homeValue) || 0; });
    if (!mHome && nw.property) mHome = nw.property;
    var equity = Math.max(0, mHome - mBal);
    nwTitle = 'Net worth'; nwBig = fmtWhole(nw.netWorth);
    nwDelta = kdNwDeltaText(nwChange, range);
    segs = [{ label: 'Cash', value: Math.max(nw.bank, 0), color: 'var(--pink)' }];
    if (nw.super_ > 0) segs.push({ label: 'Super', value: nw.super_, color: 'var(--purple)' });
    segs.push({ label: 'Home equity', value: equity, color: 'var(--green)' });
    if (nw.equities > 0) segs.push({ label: 'Investments', value: nw.equities, color: 'var(--amber)' });
  } else if (profile === 'full') {
    // The big number is always the canonical, comprehensive net worth (assets minus ALL
    // liabilities) — it must never depend on which asset categories the user happened to
    // pick at onboarding, or debt silently stops being subtracted. Onboarding selection
    // (kfAssets) only personalises which segments appear in the donut breakdown below.
    segs = [{ label: 'Cash', value: Math.max(nw.bank, 0), color: 'var(--pink)' }];
    var assetSel = (kfAssets && kfAssets.length) ? kfAssets : [];
    var realMap = { property: nw.property, equities: nw.equities, 'super': nw.super_, 'investment-property': kdInvestmentPropertyValue() };
    var labelMap = { property: 'Property', equities: 'Investments', 'super': 'Super', 'investment-property': 'Inv. property' };
    if (assetSel.length) {
      assetSel.forEach(function(k, i) {
        var v = (typeof realMap[k] === 'number') ? realMap[k] : 0;
        if (v > 0) segs.push({ label: labelMap[k] || k, value: v, color: kdCycle[(i + 1) % kdCycle.length] });
      });
    } else {
      // No asset categories picked at onboarding — show whatever real Super/Investments data exists
      if (nw.super_ > 0) segs.push({ label: 'Super', value: nw.super_, color: 'var(--green)' });
      if (nw.equities > 0) segs.push({ label: 'Investments', value: nw.equities, color: 'var(--amber)' });
    }
    nwTitle = 'Net worth'; nwBig = fmtWhole(nw.netWorth);
    nwDelta = kdNwDeltaText(nwChange, range);
  } else {
    nwTitle = 'Total balance'; nwBig = fmtWhole(cash);
    var d = cash - prevCash;
    nwDelta = (d >= 0 ? '↑ ' : '↓ ') + fmtWhole(Math.abs(d)) + ' this month';
    segs = accts.filter(function(a){ return (lm ? bal(a.id, lm) : 0) > 0; })
      .map(function(a, i){ return { label: (typeof ctLabel === 'function' ? ctLabel(a) : a.id), value: bal(a.id, lm), color: kdCycle[i % kdCycle.length] }; });
    if (!segs.length) segs = [{ label: 'Cash', value: 1, color: 'var(--pink)' }];
  }
  // Net worth profiles tone the line by the real change; the cash-only profile by its cash move
  var nwDeltaTone = (nwTitle === 'Net worth')
    ? (nwChange == null ? 'tone-muted' : nwChange < 0 ? 'tone-amber' : 'tone-green')
    : (cash - prevCash < 0 ? 'tone-amber' : 'tone-green');
  var segTotal = segs.reduce(function(s, y){ return s + Math.max(y.value, 0); }, 0) || 1;
  // Label the estimated tax net worth already subtracts (Tax (Beta)), so it never reads as measured
  var nwTaxNote = (nwTitle === 'Net worth' && nw.tax > 0)
    ? '<div class="kd-nw-tax">After ' + fmtWhole(nw.tax) + ' estimated tax</div>' : '';
  var legend = segs.map(function(x){
    var pct = Math.round((Math.max(x.value, 0) / segTotal) * 100);
    return '<div class="kd-leg-item"><div class="kd-leg-dot" style="background:' + x.color + '"></div>' + kdEsc(x.label) + ' · ' + pct + '%</div>';
  }).join('');
  var tileNW = '<div class="kdt">'
    + '<div class="kdt-hd"><div class="kdt-ttl"><i class="ti ti-chart-pie"></i> ' + nwTitle + '</div><button class="kdt-act" onclick="go(\'assets\')">Details</button></div>'
    + '<div class="kd-nw-big">' + nwBig + '</div>'
    + '<div class="kd-nw-delta ' + nwDeltaTone + '">' + nwDelta + '</div>'
    + nwTaxNote
    + '<div class="kd-sep"></div>'
    + '<div class="kd-cflbl">' + kdEsc(range.label) + ' cashflow</div>'
    + '<div class="kd-cf3"><div class="kd-cfi"><label>Income</label><span class="tone-green">+' + fmtWhole(periodCF.income) + '</span></div>'
    + '<div class="kd-cfi"><label>Spent</label><span class="tone-muted">−' + fmtWhole(periodCF.expenses) + '</span></div>'
    + '<div class="kd-cfi"><label>Saved</label><span class="tone-pink">' + (periodCF.surplus < 0 ? '−' : '+') + fmtWhole(Math.abs(periodCF.surplus)) + '</span></div></div>'
    + '<div class="kd-donut-wrap">' + kdDonut(segs) + '<div class="kd-leg">' + legend + '</div></div>'
    + '</div>';

  // ── TILE 2 — Bank accounts (respects show/hide preferences) ──
  var hiddenAccts = kdHiddenAccounts();
  var visibleAccts = accts.filter(function(a){ return hiddenAccts.indexOf(a.id) === -1; });
  var visCash = visibleAccts.reduce(function(s, a) { return s + (lm ? bal(a.id, lm) : 0); }, 0);
  var acctRows = visibleAccts.length ? visibleAccts.map(function(a) {
    var nm = (typeof ctLabel === 'function') ? ctLabel(a) : (typeof getAccountName === 'function' ? getAccountName(a.id) : a.id);
    var meta = kdAcctMeta(nm);
    var b = lm ? bal(a.id, lm) : 0;
    var noRate = lm && ctAudBalanceAt(a.id, lm).noRate;
    var pb = prevM ? bal(a.id, prevM) : b;
    var delta = b - pb;
    var pct = pb ? (delta / Math.abs(pb) * 100) : 0;
    var up = delta >= 0;
    var sparkVals = last6.length ? last6.map(function(m){ return bal(a.id, m); }) : [b, b];
    return '<div class="kd-acc2"><div class="kd-acc2-ic" style="background:color-mix(in srgb,' + meta.c + ' 14%, transparent)"><i class="ti ' + meta.i + '" style="color:' + meta.c + '"></i></div>'
      + '<div class="kd-acc2-main"><div class="kd-acc2-name">' + kdEsc(nm) + '</div><div class="kd-acc2-sub">' + (noRate ? 'Not counted: add an exchange rate in Settings' : meta.kind) + '</div></div>'
      + '<div class="kd-acc2-spark">' + kdSparkReal(sparkVals, up) + '</div>'
      + '<div class="kd-acc2-r"><div class="kd-acc2-delta ' + (up ? 'up' : 'down') + '">' + (up ? '▲' : '▼') + ' ' + (delta < 0 ? '−' : '+') + fmtWhole(Math.abs(delta)).replace('−','') + '</div>'
      + '<div class="kd-acc2-bal">' + fmtWhole(b) + ' · ' + (pct >= 0 ? '+' : '') + pct.toFixed(1) + '%</div></div></div>';
  }).join('') : (accts.length
    ? '<div class="kd-empty">All accounts hidden — <span class="kd-empty-link" onclick="openAcctVisModal()">show accounts →</span></div>'
    : '<div class="kd-empty">No accounts yet — <span class="kd-empty-link" onclick="go(\'cash\')">add balances →</span></div>');
  var tileAcc = '<div class="kdt"><div class="kdt-hd"><div class="kdt-ttl"><i class="ti ti-building-bank"></i> Bank accounts</div>'
    + '<div class="kdt-hd-r">'
    + '<button class="kdt-act" onclick="openAcctVisModal()" aria-label="Show or hide accounts" title="Show/hide accounts"><i class="ti ti-eye"></i></button>'
    + '<button class="kdt-act" onclick="go(\'cash\')">Manage</button></div></div>'
    + acctRows
    + '<div class="kd-acc-total"><span class="kd-acc-total-l">Total cash' + (hiddenAccts.length ? ' (visible)' : '') + '</span><span class="kd-acc-total-v">' + fmtWhole(visCash) + '</span></div></div>';

  // ── TILE 3 — Budget (period-aware) ──
  var bud = kdBudgetActualsRange(range);
  var tileBudget = '<div class="kdt"><div class="kdt-hd"><div class="kdt-ttl"><i class="ti ti-target"></i> Budget · ' + kdEsc(range.label) + '</div><button class="kdt-act" onclick="go(\'bva\')">Edit</button></div>'
    + '<div class="kd-bud-top"><div class="kd-bs"><div class="kd-bs-l">Budgeted</div><div class="kd-bs-v tone-text">' + fmtWhole(bud.budgeted) + '</div></div>'
    + '<div class="kd-bs"><div class="kd-bs-l">Spent</div><div class="kd-bs-v tone-muted">' + fmtWhole(bud.spent) + '</div></div>'
    + '<div class="kd-bs"><div class="kd-bs-l">Left</div><div class="kd-bs-v ' + (bud.left < 0 ? 'tone-amber' : 'tone-green') + '">' + fmtWhole(bud.left) + '</div></div></div>'
    + '<div class="kd-chart-area">' + kdBudgetChart(bud.rows) + '</div></div>';

  // ── TILE 4 — Savings goals ──
  var goals = (typeof GOALS !== 'undefined' && GOALS) ? GOALS.slice(0, 4) : [];
  var goalsInner, tctx = goalCtx();
  if (goals.length) {
    goalsInner = '<div class="kd-goals-grid">' + goals.map(function(g, i) {
      var cur = goalCurrent(g, tctx);
      var tgt = goalTarget(g);
      var pct = goalPct(g, tctx);
      var color = kdCycle[i % kdCycle.length];
      return '<div class="kd-goal-card">' + kdRing(pct, color, 96)
        + '<div class="kd-goal-name">' + kdEsc(g.name || 'Goal') + '</div>'
        + '<div class="kd-goal-amt">' + kdShort(cur) + ' / ' + kdShort(tgt) + '</div></div>';
    }).join('') + '</div>';
  } else {
    goalsInner = '<div class="kd-empty">No savings goals yet — <span class="kd-empty-link" onclick="go(\'goals\')">add one →</span></div>';
  }
  var tileGoals = '<div class="kdt"><div class="kdt-hd"><div class="kdt-ttl"><i class="ti ti-pig-money"></i> Savings goals</div><button class="kdt-act" onclick="go(\'goals\')">+ Add</button></div>' + goalsInner + '</div>';

  // ── TILE 5 — Bills (confirmed, no payment tracking) ──
  // Bills that may have ended (no charge for over twice their usual gap) aren't due, so they
  // stay out of the totals and the list, and are counted in a line of their own.
  var ended = (typeof blMayHaveEnded === 'function') ? blMayHaveEnded : function(){ return false; };
  var confirmedBills = (typeof BILLS !== 'undefined' && BILLS) ? BILLS.filter(function(b){ return b.status === 'confirmed'; }) : [];
  var bills = confirmedBills.filter(function(b){ return !ended(b); });
  var endedCount = confirmedBills.length - bills.length;
  var todayStr = today();
  var monthPfx = todayStr.slice(0, 7);
  function billDateLabel(b) {
    var diff = _dbDaysDiff(b.nextDueDate);
    var dt = new Date(b.nextDueDate + 'T00:00:00');
    var lbl = 'Due ' + dt.toLocaleString('en-AU', { month:'short', day:'numeric' });
    if (diff === 0) return lbl + ' · today';
    if (diff < 0) return lbl + ' · ' + Math.abs(diff) + 'd overdue';
    return lbl + ' · ' + diff + ' days';
  }
  var next30 = bills.filter(function(b){ return b.nextDueDate >= todayStr && _dbDaysDiff(b.nextDueDate) <= 30; });
  var dueSoon = bills.filter(function(b){ return b.nextDueDate >= todayStr && _dbDaysDiff(b.nextDueDate) <= 7; });
  var dueThisMonth = bills.filter(function(b){ return (b.nextDueDate||'').slice(0,7) === monthPfx; });
  function billSum(arr){ return arr.reduce(function(s,b){ return s + (Number(b.amount)||0); }, 0); }
  var upcoming = bills.filter(function(b){ return (b.nextDueDate || '') >= todayStr; })
    .sort(function(a,b){ return (a.nextDueDate||'') < (b.nextDueDate||'') ? -1 : 1; }).slice(0, 3);
  var billRows = bills.length ? upcoming.map(function(b) {
    return '<div class="kd-bill kd-bill--link" onclick="go(\'bills\')"><div class="kd-bill-ic kd-bill-ic--pink"><i class="ti ti-calendar-event"></i></div>'
      + '<div><div class="kd-bill-name">' + kdEsc(b.displayName || 'Bill') + '</div><div class="kd-bill-due tone-pink-soft">' + billDateLabel(b) + '</div></div>'
      + '<div class="kd-bill-r"><div class="kd-bill-amt">' + fmtWhole(b.amount) + '</div></div></div>';
  }).join('') : '<div class="kd-empty">No bills tracked yet — <span class="kd-empty-link" onclick="go(\'bills\')">add one →</span></div>';
  if (endedCount) billRows += '<div class="kd-empty">' + endedCount + (endedCount === 1 ? ' bill' : ' bills') + ' may have ended — <span class="kd-empty-link" onclick="go(\'bills\')">review →</span></div>';
  var dueSoonPill = dueSoon.length ? '<span class="kd-pillbadge">' + dueSoon.length + ' due soon</span>' : '';
  var tileBills = '<div class="kdt"><div class="kdt-hd"><div class="kdt-ttl"><i class="ti ti-calendar-event"></i> Upcoming bills</div><div class="kdt-hd-r kdt-hd-r--tight">' + dueSoonPill + '<button class="kdt-act" onclick="go(\'bills\')">View</button></div></div>'
    + '<div class="kd-bchips"><div class="kd-bchip"><div class="kd-bchip-l">Next 30 days</div><div class="kd-bchip-v tone-text">' + fmtWhole(billSum(next30)) + '</div></div>'
    + '<div class="kd-bchip"><div class="kd-bchip-l">Due soon</div><div class="kd-bchip-v tone-pink-soft">' + fmtWhole(billSum(dueSoon)) + '</div></div>'
    + '<div class="kd-bchip"><div class="kd-bchip-l">This month</div><div class="kd-bchip-v tone-green">' + fmtWhole(billSum(dueThisMonth)) + '</div></div></div>'
    + billRows + '</div>';

  // ── TILE 6 — profile specific ──
  var tile6;
  // The forecast is the household profile's tile. On the full profile, picking Property
  // adds a row to Your assets; before, it swapped that tile for the forecast.
  if (profile === 'household') {
    var fcNote = 'Add income &amp; expenses to see a forecast.';
    var fcMonths = [];
    var curFc = null;
    try {
      if (typeof fc2GetMonths === 'function') {
        fcMonths = fc2GetMonths() || [];
        if (fcMonths.length) {
          curFc = fcMonths[0];
          var worst = fcMonths[0];
          for (var wi = 1; wi < fcMonths.length; wi++) { if (fcMonths[wi].net < worst.net) worst = fcMonths[wi]; }
          fcNote = 'Lowest projected net <b class="tone-amber">' + fmtWhole(worst.net) + '</b> in ' + kdEsc(worst.short || worst.label || 'the months ahead') + '.';
        }
      }
    } catch(e) {}
    var fcIncome = curFc ? curFc.income : 0, fcExpenses = curFc ? curFc.expenses : 0, fcNet = curFc ? curFc.net : 0;
    tile6 = '<div class="kdt"><div class="kdt-hd"><div class="kdt-ttl"><i class="ti ti-chart-line"></i> Cashflow forecast</div><button class="kdt-act" onclick="go(\'forecast\')">Details</button></div>'
      + '<div class="kd-bud-top"><div class="kd-bs"><div class="kd-bs-l">Money in</div><div class="kd-bs-v tone-green">+' + fmtWhole(fcIncome) + '</div></div>'
      + '<div class="kd-bs"><div class="kd-bs-l">Money out</div><div class="kd-bs-v tone-muted">−' + fmtWhole(fcExpenses) + '</div></div>'
      + '<div class="kd-bs"><div class="kd-bs-l">Net</div><div class="kd-bs-v ' + (fcNet < 0 ? 'tone-amber' : 'tone-green') + '">' + (fcNet < 0 ? '−' : '+') + fmtWhole(Math.abs(fcNet)) + '</div></div></div>'
      + '<div class="kd-chart-area">' + kdForecastChartReal(fcMonths) + '</div>'
      + '<div class="kd-fc-note"><span class="kd-fc-dot"></span><span>' + fcNote + '</span></div></div>';
  } else if (profile === 'full') {
    var realMap2 = { property: nw.property, equities: nw.equities, 'super': nw.super_, liabilities: -Math.abs(nw.liabilities || 0), 'investment-property': kdInvestmentPropertyValue() };
    var assetIcon = { property: 'ti-home', equities: 'ti-chart-line', 'super': 'ti-building-bank', liabilities: 'ti-credit-card', 'investment-property': 'ti-building-estate' };
    var assetLbl = { property: 'Property', equities: 'Investments', 'super': 'Superannuation', liabilities: 'Liabilities', 'investment-property': 'Investment property' };
    var assetAcc = { property: 'var(--green)', equities: 'var(--green)', 'super': 'var(--amber)', liabilities: 'var(--red)', 'investment-property': 'var(--pink)' };
    var sel = (kfAssets && kfAssets.length) ? kfAssets : [];
    var atot = 0;
    var rows6 = sel.length ? sel.map(function(k) {
      // Debts are shown as their own row but aren't assets, so they stay out of the total
      var v = (typeof realMap2[k] === 'number') ? realMap2[k] : 0; if (k !== 'liabilities') atot += v;
      var neg = v < 0;
      return '<div class="kd-acc"><div class="kd-acc-ic" style="background:color-mix(in srgb,' + (assetAcc[k]||'var(--pink)') + ' 13%, transparent)"><i class="ti ' + (assetIcon[k]||'ti-coin') + '" style="color:' + (assetAcc[k]||'var(--pink)') + '"></i></div>'
        + '<div><div class="kd-acc-name">' + (assetLbl[k]||k) + '</div></div>'
        + '<div class="kd-acc-bal ' + (neg ? 'tone-muted' : 'tone-text') + '">' + fmtWhole(v) + '</div></div>';
    }).join('') : '<div class="kd-empty">No assets added yet — set them up any time.</div>';
    tile6 = '<div class="kdt"><div class="kdt-hd"><div class="kdt-ttl"><i class="ti ti-coins"></i> Your assets</div><button class="kdt-act" onclick="go(\'assets\')">+ Add</button></div>'
      + rows6 + '<div class="kd-acc-total"><span class="kd-acc-total-l">Total assets</span><span class="kd-acc-total-v">' + fmtWhole(atot) + '</span></div></div>';
  } else {
    var txns = (typeof activeTX === 'function') ? activeTX().slice() : [];
    txns.sort(function(a, b){ return (b.date || '').localeCompare(a.date || ''); });
    var recent = txns.slice(0, 4);
    var actInner = recent.length ? recent.map(function(t) {
      var pos = t.type === 'income';
      var isTransfer = (t.catId === 'transfers' || t.category === 'Transfers');
      var col = pos ? 'var(--green)' : isTransfer ? 'var(--pink)' : 'var(--amber)';
      var amt = (pos ? '+' : '−') + fmtWhole(Math.abs(Number(t.amount) || 0)).replace('−','');
      var nm = t.merchant || t.description || t.desc || t.category || 'Transaction';
      return '<div class="kd-acc"><div class="kd-acc-ic" style="background:color-mix(in srgb,' + col + ' 13%, transparent)"><i class="ti ' + (pos ? 'ti-businessplan' : isTransfer ? 'ti-arrows-exchange' : 'ti-shopping-cart') + '" style="color:' + col + '"></i></div>'
        + '<div><div class="kd-acc-name">' + kdEsc(nm) + '</div><div class="kd-acc-sub">' + kdEsc(t.category || '') + '</div></div>'
        + '<div class="kd-acc-bal ' + (pos ? 'tone-green' : 'tone-text') + '">' + amt + '</div></div>';
    }).join('') : '<div class="kd-empty">No transactions yet — <span class="kd-empty-link" onclick="go(\'transactions\')">add one →</span></div>';
    tile6 = '<div class="kdt"><div class="kdt-hd"><div class="kdt-ttl"><i class="ti ti-arrows-exchange"></i> Recent activity</div><button class="kdt-act" onclick="go(\'transactions\')">See all</button></div>' + actInner + '</div>';
  }

  // ── Compose ──
  // Greeting + date now live in the static top bar (renderTopbarGreeting); the
  // dashboard header keeps the period pills (search/alerts/upload live in the top bar).
  var html = '<div class="kd-dash">'
    + '<div class="kd-top">'
    + '<div class="kd-pills">'
    + '<button class="kd-pill' + (kdPeriod==='lastMonth'?' active':'') + '" onclick="kdSetPeriod(\'lastMonth\')">Last Month</button>'
    + '<button class="kd-pill' + (kdPeriod==='ytd'?' active':'') + '" onclick="kdSetPeriod(\'ytd\')">Year to Date</button>'
    + '<button class="kd-pill' + (kdPeriod==='lastYear'?' active':'') + '" onclick="kdSetPeriod(\'lastYear\')">Last Year</button>'
    + '</div></div>'
    + kdNewsCardHtml()
    + '<div class="kd-bodywrap">' + tileNW + tileAcc + tileBudget + tileGoals + tileBills + tile6 + '</div>'
    + '</div>';

  host.innerHTML = html;
}

function ord(n) { return n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'); }

// ── Shared helpers ──────────────────────────────────────────────
function getMonthSummary(year, month) {
  const pfx  = year + '-' + String(month).padStart(2, '0');
  const txns = activeTX().filter(t => t.date && t.date.startsWith(pfx));
  const income   = txns.filter(t => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
  const expenses = txns.filter(t =>
    t.type === 'expense' && t.catId !== 'transfers' && (t.category || '').toLowerCase() !== 'transfers'
  ).reduce((s, t) => s + Number(t.amount), 0);
  const surplus       = income - expenses;
  const budgetIds     = Object.keys(LBUDGETS || {});
  let budgetTotal     = 0;
  for (let bi = 0; bi < budgetIds.length; bi++) budgetTotal += Number(LBUDGETS[budgetIds[bi]] || 0);
  const budgetVariance = budgetTotal - expenses;
  return { income, expenses, surplus, budgetTotal, budgetVariance };
}
