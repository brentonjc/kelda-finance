// ══════════════════════════════════════════════════════════════
// CASH TRACKER
// ══════════════════════════════════════════════════════════════
// CT_ACCTS — built dynamically from ACCOUNTS (data.js) so new accounts appear automatically.
// Falls back to the original 4 if ACCOUNTS is unavailable.
var _CT_ACCTS_DEFAULTS = [
  {id:'offset',icon:'building-bank',color:'#e8457a',light:'#2a1030',owner:'shared',def:'Offset Account'},
  {id:'home',  icon:'home',color:'#7c5cbf',light:'#1e1535',owner:'shared',def:'Home Transaction'},
  {id:'sav1',  icon:'coin',color:'#f07aaa',light:'#261225',owner:'brenton',def:'Profile 1 Savings'},
  {id:'sav2',  icon:'diamond',color:'#a29bfe',light:'#1e1635',owner:'shelley',def:'Profile 2 Savings'}
];
function _buildCTAccts() {
  if (typeof ACCOUNTS !== 'undefined' && ACCOUNTS && ACCOUNTS.length) {
    return ACCOUNTS.map(function(a) {
      var def = _CT_ACCTS_DEFAULTS.find(function(d){ return d.id === a.id; }) || {};
      return {
        id:    a.id,
        icon:  a.icon  || def.icon  || 'building-bank',
        color: a.color || def.color || '#e8457a',
        light: def.light || '#2a1030',
        owner: a.owner || def.owner || 'shared',
        def:   a.name  || def.def   || a.id
      };
    });
  }
  return _CT_ACCTS_DEFAULTS;
}
var CT_ACCTS = _buildCTAccts();

function ctLabel(a){
  return getAccountName(a.id) || a.def;
}

function saveCTConfig(){
  CTCFG.offsetLbl=document.getElementById('ct-offset-lbl').value.trim();
  CTCFG.homeLbl=document.getElementById('ct-home-lbl').value.trim();
  CTCFG.sav1Lbl=document.getElementById('ct-sav1-lbl').value.trim();
  CTCFG.sav2Lbl=document.getElementById('ct-sav2-lbl').value.trim();
  save(K.ctcfg,CTCFG);renderCashTracker();
}

function saveCTGoal(){
  CTCFG.goalAmt=parseFloat(document.getElementById('ct-goal-amt').value)||0;
  CTCFG.goalFreq=document.getElementById('ct-goal-freq').value;
  CTCFG.goalStart=document.getElementById('ct-goal-start').value;
  save(K.ctcfg,CTCFG);ctRenderChart();ctGoalStatus();
}

function ctAllMonths(){
  const s=new Set();
  CT_ACCTS.forEach(a=>{Object.keys(CT[a.id]||{}).forEach(m=>s.add(m));});
  return[...s].sort();
}

// An account's balance for a month. A month the account has no entry for carries
// its most recent earlier balance forward (carried:true) rather than counting as $0,
// so one account getting a newer month doesn't zero the others.
function ctBalanceAt(acctId, mo, ct) {
  var data = (ct || CT)[acctId] || {};
  if (data[mo] !== undefined && data[mo] !== null) return { value: Number(data[mo]) || 0, carried: false, month: mo };
  var best = null;
  Object.keys(data).forEach(function(m) {
    if (m < mo && data[m] !== null && (best === null || m > best)) best = m;
  });
  return best ? { value: Number(data[best]) || 0, carried: true, month: best } : { value: 0, carried: false, month: null };
}
// A$ per unit of an account's currency: the rate saved on the account, or for US dollars the
// last one used on the Equities price sheet. Null when none has been entered.
function ctFxRate(acct) {
  var cur = (acct && acct.currency) || 'AUD';
  if (cur === 'AUD') return 1;
  if (Number(acct.fxRate) > 0) return Number(acct.fxRate);
  var fx = cur === 'USD' ? load('cff_eq_fx') : null;
  return fx && Number(fx.usdAud) > 0 ? Number(fx.usdAud) : null;
}
// ctBalanceAt in Australian dollars, as it counts towards totals. A credit card's balance is
// money owed, so it's always negative however it was typed. An account in another currency with
// no exchange rate counts as 0 with noRate set: US$1,000 isn't A$1,000.
function ctAudBalanceAt(acctId, mo) {
  var acct = (typeof ACCOUNTS !== 'undefined' && ACCOUNTS ? ACCOUNTS : []).find(function(a) { return a.id === acctId; }) || null;
  var b = ctBalanceAt(acctId, mo), rate = ctFxRate(acct);
  var v = /credit/i.test((acct && acct.acctType) || '') ? -Math.abs(b.value) : b.value;
  // A closed account isn't carried forward once it's closed (from its closing month, or,
  // without one, after its last balance), so totals and net worth stop counting it while
  // earlier months keep what it held.
  if (acct && acct.closed && b.carried && (!acct.closedAt || mo >= acct.closedAt)) v = 0;
  return { value: rate === null ? 0 : v * rate, carried: b.carried, month: b.month, rate: rate,
    currency: (acct && acct.currency) || 'AUD', noRate: rate === null && !!b.value };
}
// Total of every Cash Tracker account for a month, carrying each forward as above.
function ctBankTotal(mo, ids) {
  ids = ids || CT_ACCTS.map(function(a) { return a.id; });
  return ids.reduce(function(s, id) { return s + ctAudBalanceAt(id, mo).value; }, 0);
}

// 'YYYY-MM' → 'Sep 2026'
function ctMonthLabel(mo) {
  var d = new Date(Number(mo.slice(0, 4)), Number(mo.slice(5, 7)) - 1, 1);
  return d.toLocaleDateString('en-AU', { month: 'short', year: 'numeric' });
}

// Local YYYY-MM string — avoids the toISOString() UTC timezone trap
// (e.g. in AEST +10, midnight May 1 = April 30 UTC → wrong month stored)
function ctYM(d) {
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0');
}
function ctTodayYM() { return ctYM(new Date()); }
function ctTodayISO() {
  var d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
}

function ctMonthOpts(sel){
  const now=new Date();
  let o='';
  for(let i=0;i<36;i++){
    const d=new Date(now.getFullYear(),now.getMonth()-i,1);
    const v=ctYM(d); // FIX: was d.toISOString().slice(0,7) — wrong in UTC+10/11
    const l=d.toLocaleString('en-AU',{month:'long',year:'numeric'});
    o+='<option value="'+v+'"'+(v===sel?' selected':'')+'>'+l+'</option>';
  }
  return o;
}

// The date a balance typed over in a month's row counts from. A past month's balance is its
// closing balance, so it keeps the date it already had (or that month's last day), rather
// than reading as updated today. This month's is as of today.
function ctEditDate(acctId, month) {
  if (month >= ctTodayYM()) return ctTodayISO();
  var had = CT_DATES[acctId] && CT_DATES[acctId][month];
  if (had) return had;
  var end = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0);
  return end.getFullYear() + '-' + String(end.getMonth() + 1).padStart(2, '0') + '-' + String(end.getDate()).padStart(2, '0');
}

function ctSaveEntry(acctId, month, value, entryDate) {
  if (!CT[acctId]) CT[acctId] = {};
  var v = parseFloat(value);
  if (!isNaN(v)) {
    CT[acctId][month] = v;
    // Save the entry date (when the user actually logged this balance)
    if (!CT_DATES[acctId]) CT_DATES[acctId] = {};
    CT_DATES[acctId][month] = entryDate || ctEditDate(acctId, month);
    save(K.ctdates, CT_DATES);
  } else {
    delete CT[acctId][month];
    if (CT_DATES[acctId]) delete CT_DATES[acctId][month];
    save(K.ctdates, CT_DATES);
  }
  save(K.ct, CT);
  ctRenderSummary(); ctRenderChart(); ctRenderNet(); ctGoalStatus();
  if (acctId === 'offset') syncOffsetToMortgage();
}

function ctDelEntry(acctId, month) {
  if (CT[acctId]) delete CT[acctId][month];
  if (CT_DATES[acctId]) delete CT_DATES[acctId][month];
  save(K.ct, CT);
  save(K.ctdates, CT_DATES);
  renderCashTracker();
}

function ctAddMonth(id) {
  var mSel = document.getElementById('ct-add-m-' + id);
  var bInp = document.getElementById('ct-add-b-' + id);
  var dInp = document.getElementById('ct-add-d-' + id);
  if (!mSel || !bInp) return;
  var m = mSel.value;
  var b = parseFloat(bInp.value);
  if (!m || isNaN(b)) { toast('⚠️ Select month and enter balance'); return; }
  var entryDate = (dInp && dInp.value) ? dInp.value : ctTodayISO();
  ctSaveEntry(id, m, b, entryDate);
  bInp.value = '';
  renderCashTracker();
  toast('✅ Saved');
}

// ── Add / delete accounts directly from the Accounts page ────
function ctShowAddAccountForm() {
  var form = document.getElementById('ct-add-acct-form');
  if (form) { form.style.display = 'block'; form.scrollIntoView({ behavior:'smooth', block:'nearest' }); }
  var iconWrap = document.getElementById('ct-new-icon-wrap');
  if (iconWrap && typeof _settIconPickerHtml === 'function') {
    iconWrap.innerHTML = _settIconPickerHtml('ct-new-icon', 'ct-new-icon-preview', 'building-bank');
  }
}
function ctHideAddAccountForm() {
  var form = document.getElementById('ct-add-acct-form');
  if (form) form.style.display = 'none';
}
function ctAddAccount() {
  if (ACCOUNTS.length >= 8) { toast('Maximum 8 accounts reached'); return; }
  var name = (document.getElementById('ct-new-name') || {}).value.trim();
  if (!name) { toast('Please enter an account name'); return; }
  var icon = ((document.getElementById('ct-new-icon') || {}).value || '').trim() || 'building-bank';
  var bank = (document.getElementById('ct-new-bank') || {}).value || '';
  var type = (document.getElementById('ct-new-acct-type') || {}).value || '';
  var newId = 'acct_' + Date.now().toString(36);
  ACCOUNTS.push({ id:newId, name:name, icon:icon, currency:'AUD', bank:bank, acctType:type, location:'Australia', color:'#818CF8', isCore:false });
  try { save(K.accounts, ACCOUNTS); } catch(e) {}
  ctHideAddAccountForm();
  renderCashTracker();
  toast('✅ Account added — ' + name);
}
function ctDeleteAccount(id) {
  var a = ACCOUNTS.find(function(x){ return x.id === id; });
  if (!a) return;
  if (a.isCore) { toast('⚠️ Core accounts cannot be deleted here — manage in Settings'); return; }
  if (!confirm('Delete "' + a.name + '"?\nBalance data for this account will also be removed.')) return;
  if (typeof goalsAccountRemoved === 'function') goalsAccountRemoved(id); // before its balances go
  // Remove balance data for this account, with the dates those balances were entered
  delete CT[id]; // CT is { acctId: { 'YYYY-MM': balance } }
  delete CT_DATES[id];
  try { save(K.ct, CT); } catch(e) {}
  try { save(K.ctdates, CT_DATES); } catch(e) {}
  ACCOUNTS = ACCOUNTS.filter(function(x){ return x.id !== id; });
  try { save(K.accounts, ACCOUNTS); } catch(e) {}
  renderCashTracker();
  toast('🗑️ Account deleted — ' + a.name);
}

function renderCashTracker() {
  // The calm Bank accounts page draws instead unless the classic view was chosen (cash-calm.js)
  if (typeof ctcRender === 'function' && ctcRender()) return;
  // Rebuild CT_ACCTS from ACCOUNTS in case accounts were added/removed in Settings
  CT_ACCTS = _buildCTAccts();

  // Update account count display
  var countEl = document.getElementById('ct-account-count');
  if (countEl) countEl.textContent = CT_ACCTS.length + ' account' + (CT_ACCTS.length !== 1 ? 's' : '');
  // Hide add button if at limit
  var addBtn = document.getElementById('ct-add-acct-btn');
  if (addBtn) addBtn.style.display = ACCOUNTS.length >= 8 ? 'none' : '';

  // Config fields (legacy labels — still sync for backward compat)
  var cfg = CTCFG;
  var f = function(id, v) { var el = document.getElementById(id); if (el && !el.matches(':focus')) el.value = v || ''; };
  f('ct-offset-lbl', cfg.offsetLbl); f('ct-home-lbl', cfg.homeLbl);
  f('ct-sav1-lbl', cfg.sav1Lbl); f('ct-sav2-lbl', cfg.sav2Lbl);
  var ga = document.getElementById('ct-goal-amt');
  var gf = document.getElementById('ct-goal-freq');
  var gs = document.getElementById('ct-goal-start');
  if (ga && !ga.matches(':focus') && cfg.goalAmt) ga.value = cfg.goalAmt;
  if (gf && cfg.goalFreq) gf.value = cfg.goalFreq;
  if (gs && !gs.matches(':focus') && cfg.goalStart) gs.value = cfg.goalStart;

  // Dynamically ensure a card div exists for every account (supports custom accounts)
  var container = document.getElementById('ct-accts-container');
  if (container) {
    CT_ACCTS.forEach(function(a) {
      if (!document.getElementById('ct-acct-' + a.id)) {
        var div = document.createElement('div');
        div.id = 'ct-acct-' + a.id;
        div.className = 'acct-card';
        container.appendChild(div);
      }
    });
    // Remove cards for deleted accounts
    var cards = container.querySelectorAll('[id^="ct-acct-"]');
    cards.forEach(function(el) {
      var acctId = el.id.replace('ct-acct-', '');
      if (!CT_ACCTS.find(function(a) { return a.id === acctId; })) {
        container.removeChild(el);
      }
    });
  }

  CT_ACCTS.forEach(function(a) { ctRenderAcct(a); });
  ctRenderSummary(); ctRenderChart(); ctRenderNet(); ctGoalStatus();
}

function ctRenderAcct(a) {
  var el = document.getElementById('ct-acct-' + a.id);
  if (!el) return;
  var data   = CT[a.id] || {};
  var dates  = CT_DATES[a.id] || {};
  var months = Object.keys(data).sort();
  var label  = ctLabel(a);
  var latestMo = months.length ? months[months.length - 1] : null;
  var nowYM  = ctTodayYM(); // FIX: was new Date().toISOString().slice(0,7) — UTC offset bug

  var rows = '';
  if (!months.length) {
    rows = '<div class="empty empty--compact"><div class="ei">' + ICON('calendar') + '</div><p>No entries yet — add your first balance below.</p></div>';
  } else {
    for (var i = 0; i < months.length; i++) {
      var m    = months[i];
      var bal  = data[m];
      var prev = i > 0 ? data[months[i - 1]] : null;
      var diff = prev !== null ? bal - prev : null;
      var cls  = diff === null ? '' : diff > 0 ? 'up' : 'dn';
      var dt   = diff === null ? '' : ((diff >= 0 ? '+' : '') + fmt(diff));
      // Month label — use +'-02' to avoid UTC offset misread of the month key itself
      var ml   = new Date(m + '-02').toLocaleString('en-AU', { month: 'short', year: 'numeric' });
      // Entry date — when the user logged this balance
      var entryDateRaw = dates[m] || null;
      var entryDateLbl = '';
      if (entryDateRaw) {
        var ed = new Date(entryDateRaw + 'T12:00:00'); // noon local to avoid UTC bleed
        entryDateLbl = '<span class="mo-entry-date">Updated '
          + ed.toLocaleString('en-AU', { day:'numeric', month:'short' })
          + '</span>';
      }
      rows += '<div class="mo-row">'
        + '<div class="mo-lbl">' + ml + entryDateLbl + '</div>'
        + '<input class="mo-inp" type="number" step="100" value="' + esc(bal) + '"'
        + ' onchange="ctSaveEntry(\'' + jsq(a.id) + '\',\'' + jsq(m) + '\',this.value)"'
        + ' inputmode="decimal"/>'
        + '<div class="mo-ch ' + cls + '">' + dt + '</div>'
        + '<button class="del-btn" onclick="ctDelEntry(\'' + jsq(a.id) + '\',\'' + jsq(m) + '\')">' + ICON('trash') + '</button>'
        + '</div>';
    }
  }

  // Owner label / bank subtitle
  var acctObj = ACCOUNTS.find(function(x){ return x.id === a.id; }) || {};
  var bankLabel = acctObj.bank ? acctObj.bank : '';
  var ownerLbl = a.id === 'sav1' ? getUserName('brenton')
               : a.id === 'sav2' && hasSecondUser() ? getUserName('shelley')
               : (a.owner === 'shared' ? 'Shared' : (a.owner || 'Shared'));
  var subLine = [bankLabel, ownerLbl].filter(Boolean).join(' · ');

  // Delete button — only for non-core custom accounts
  var deleteBtn = (!acctObj.isCore && acctObj.id)
    ? '<button class="ct-acct-del" onclick="ctDeleteAccount(\'' + jsq(a.id) + '\')" title="Delete account">' + ICON('trash') + '</button>'
    : '';

  el.innerHTML = '<div class="acct-hd" style="background:' + esc(a.light) + '">'
    + '<div class="acct-ic" style="background:' + esc(a.color) + '">' + iconTag(a.icon) + '</div>'
    + '<div class="acct-meta">'
    + '<div class="acct-title" style="color:' + esc(a.color) + '">' + esc(label) + '</div>'
    + '<div class="acct-sub" style="color:' + esc(a.color) + '">' + esc(subLine) + '</div>'
    + '</div>'
    + '<div class="acct-total" style="color:' + esc(a.color) + '">' + ctHeaderTotal(a.id, latestMo) + '</div>'
    + deleteBtn
    + '</div>'
    + '<div class="acct-body">' + rows
    + (typeof bsHistoryHtml === 'function' ? bsHistoryHtml(a.id, false) : '')
    + '<div class="add-mo-row">'
    + '<div><label class="lbl lbl--xs">Month</label>'
    + '<select id="ct-add-m-' + esc(a.id) + '">' + ctMonthOpts(nowYM) + '</select></div>'
    + '<div><label class="lbl lbl--xs">Closing Balance</label>'
    + '<input type="number" id="ct-add-b-' + esc(a.id) + '" placeholder="e.g. 85000" step="100"'
    + ' class="ct-add-bal" inputmode="decimal"'
    + ' onkeydown="if(event.key===\'Enter\')ctAddMonth(\'' + jsq(a.id) + '\')" /></div>'
    + '<div><label class="lbl lbl--xs">Date Updated</label>'
    + '<input type="date" id="ct-add-d-' + esc(a.id) + '" value="' + ctTodayISO() + '" class="ct-add-date"/></div>'
    + '<button class="btn btn-primary btn-sm ct-add-btn" onclick="ctAddMonth(\'' + jsq(a.id) + '\')">＋ Add</button>'
    + '</div>'
    + '</div>';
}

// A card header's balance for month mo: A$ as it counts in totals, a credit card as owed, or
// the amount in its own currency when there's no exchange rate (US$1,000 isn't A$1,000)
function ctHeaderTotal(acctId, mo) {
  if (!mo) return fmt(0);
  var b = ctAudBalanceAt(acctId, mo);
  if (!b.noRate) return fmt(b.value);
  var acct = ACCOUNTS.find(function(x) { return x.id === acctId; }) || {};
  var raw = ctBalanceAt(acctId, mo).value;
  return esc(b.currency) + ' ' + fmt(/credit/i.test(acct.acctType || '') ? -Math.abs(raw) : raw);
}

function ctRenderSummary(){
  const el=document.getElementById('ct-summary');if(!el)return;
  const months=ctAllMonths();
  const lm=months.length?months[months.length-1]:null;
  const tots=CT_ACCTS.map(a=>lm?ctAudBalanceAt(a.id,lm).value:0);
  const grand=tots.reduce((s,v)=>s+v,0);
  // Dynamic breakdown by owner: sum all accounts, then by owner type
  const byOwner={shared:0,brenton:0,shelley:0,other:0};
  CT_ACCTS.forEach((a,i)=>{
    const owner=a.owner||'other';
    byOwner[owner]=(byOwner[owner]||0)+tots[i];
  });
  let html='<div class="stat stat-pink"><div class="sl">Combined Total</div><div class="sv">'+fmt(grand)+'</div><div class="ss">All '+CT_ACCTS.length+' accounts</div></div>';
  if(byOwner.shared>0){html+='<div class="stat stat-purple"><div class="sl">Shared</div><div class="sv">'+fmt(byOwner.shared)+'</div><div class="ss">Shared accounts</div></div>';}
  if(byOwner.brenton>0){html+='<div class="stat stat-rose"><div class="sl">'+esc(getUserName('brenton'))+'</div><div class="sv">'+fmt(byOwner.brenton)+'</div><div class="ss">'+esc(getUserName('brenton'))+' accounts</div></div>';}
  if(byOwner.shelley>0){html+='<div class="stat stat-dark"><div class="sl">'+esc(getUserName('shelley'))+'</div><div class="sv">'+fmt(byOwner.shelley)+'</div><div class="ss">'+esc(getUserName('shelley'))+' accounts</div></div>';}
  el.innerHTML=html;
}

let ctChart=null;
function ctRenderChart(){
  const months=ctAllMonths();
  const canvas=document.getElementById('ct-chart');if(!canvas)return;
  const labels=months.map(m=>new Date(m+'-02').toLocaleString('default',{month:'short',year:'2-digit'}));
  const datasets=CT_ACCTS.map(a=>({
    label:ctLabel(a),
    data:months.map(m=>{const b=ctAudBalanceAt(a.id,m);return b.month===m&&!b.noRate?b.value:null;}),
    borderColor:a.color,backgroundColor:a.color+'22',pointRadius:4,tension:.3,fill:false,spanGaps:true
  }));
  const combined=months.map(m=>ctBankTotal(m));
  datasets.push({label:'Combined',data:combined,borderColor:'#fff',borderDash:[6,3],borderWidth:2.5,
    backgroundColor:'transparent',pointRadius:3,tension:.3,fill:false,spanGaps:true});

  // Goal line
  const {goalAmt,goalFreq,goalStart}=CTCFG;
  if(goalAmt&&months.length){
    const mTarget=goalFreq==='annual'?goalAmt/12:goalAmt;
    const startM=goalStart&&months.includes(goalStart)?goalStart:months[0];
    const startIdx=months.indexOf(startM);
    const startBal=ctBankTotal(startM);
    datasets.push({
      label:`${goalFreq==='annual'?fmt(goalAmt)+'/yr':fmt(mTarget)+'/mo'} Goal`,
      data:months.map((_,i)=>i<startIdx?null:startBal+(i-startIdx)*mTarget),
      borderColor:'#f0a040',backgroundColor:'transparent',borderDash:[8,4],borderWidth:2.5,
      pointRadius:0,pointHoverRadius:4,tension:0,fill:false,spanGaps:true
    });
  }

  const ctx=canvas.getContext('2d');
  if(ctChart)ctChart.destroy();
  if(!months.length){ctx.clearRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#8a8095';ctx.font='14px Inter';ctx.textAlign='center';ctx.fillText('Add balances to see the chart',canvas.width/2,135);return;}
  ctChart= safeChart(ctx,{
    type:'line',data:{labels,datasets},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{position:'bottom',labels:{font:{family:'Inter',size:11},padding:13,color:'#8a8095'}},
        tooltip:{callbacks:{label:c=>' '+c.dataset.label+': '+fmt(c.parsed.y)}}},
      scales:{x:{grid:{display:false},ticks:{font:{family:'Inter'},color:'#8a8095'}},
        y:{grid:{color:'#2a2535'},ticks:{font:{family:'Inter'},color:'#8a8095',callback:v=>'$'+v.toLocaleString()}}}}
  });
}

function ctGoalStatus(){
  const el=document.getElementById('ct-goal-status');if(!el)return;
  const {goalAmt,goalFreq,goalStart}=CTCFG;
  if(!goalAmt){el.textContent='Set a target to see progress';return;}
  const months=ctAllMonths();if(!months.length){el.textContent='';return;}
  // Measure against the same goal line the chart draws: it starts at the balance in the
  // start month and rises by the monthly target. Before, the yearly target was compared
  // with the whole balance, so a large balance showed "Goal reached" on day one.
  const mTarget=goalFreq==='annual'?goalAmt/12:goalAmt;
  const startM=goalStart&&months.includes(goalStart)?goalStart:months[0];
  const startIdx=months.indexOf(startM);
  const lm=months[months.length-1];
  const elapsed=months.length-1-startIdx;
  const startBal=ctBankTotal(startM);
  const combined=ctBankTotal(lm);
  const saved=combined-startBal;
  const planned=elapsed*mTarget;
  const since=new Date(startM+'-02').toLocaleString('en-AU',{month:'short',year:'numeric'});
  if(elapsed<=0){el.innerHTML='<span class="ct-goal-gap">Goal line starts in '+since+'. Add next month’s balances to see progress</span>';return;}
  const diff=saved-planned;
  if(diff>=0){el.innerHTML='<span class="ct-goal-ok">'+ICON('circle-check-filled')+' On track: saved '+fmt(saved)+' since '+since+', '+fmt(diff)+' ahead of the goal line</span>';return;}
  const prevM=months.length>1?months[months.length-2]:null;
  const mGrowth=prevM?(combined-ctBankTotal(prevM)):0;
  const gap=-diff;
  const eta=mGrowth>mTarget?Math.ceil(gap/(mGrowth-mTarget)):null;
  const etaStr=eta?' · back on the line in about '+(eta<12?eta+' mo':Math.round(eta/12*10)/10+' yrs')+' at last month’s pace':'';
  el.innerHTML=`<span class="ct-goal-gap">Saved ${fmt(saved)} since ${since}, ${fmt(gap)} behind the goal line${etaStr}</span>`;
}

function ctRenderNet(){
  const el=document.getElementById('ct-net');if(!el)return;
  const months=ctAllMonths();
  if(!months.length){el.innerHTML='<div class="empty empty--tight"><p>No data yet</p></div>';return;}
  const lm=months[months.length-1];
  const pm=months.length>1?months[months.length-2]:null;
  let grandNow=0,grandPrev=0;
  let rows='';
  CT_ACCTS.forEach(a=>{
    const nowBal=ctAudBalanceAt(a.id,lm);
    const now=nowBal.value;
    const prev=pm?ctAudBalanceAt(a.id,pm).value:null;
    const carried=nowBal.noRate?'<span class="dr-carried">Not counted: add a '+esc(nowBal.currency)+' exchange rate in Settings</span>'
      :nowBal.carried?'<span class="dr-carried">as of '+esc(ctMonthLabel(nowBal.month))+'</span>':'';
    grandNow+=now;if(prev!==null)grandPrev+=prev;
    const diff=prev!==null?now-prev:null;
    const ds=diff===null?'—':`<span class="ct-diff ${diff>=0?'tone-green':'tone-danger'}">${diff>=0?'+':''}${fmt(diff)}</span>`;
    rows+='<div class="dr"><div class="dr-k">'+iconTag(a.icon)+' '+esc(ctLabel(a))+carried+'</div><div class="ct-net-r"><div class="dr-v">'+(nowBal.noRate?'—':fmt(now))+'</div><div class="ct-net-diff">'+ds+'</div></div></div>';
  });
  const gd=grandNow-grandPrev;
  rows+=`<div class="dr ct-net-total">
    <div class="dr-k">Combined Total</div>
    <div class="ct-net-r">
      <div class="ct-net-grand">${fmt(grandNow)}</div>
      <div class="ct-net-diff"><span class="ct-diff ${gd>=0?'tone-green':'tone-danger'}">${gd>=0?'+':''}${fmt(gd)}</span></div>
    </div></div>`;
  el.innerHTML = rows;
}

function ctToggleExplainer() {
  var body    = document.getElementById('ct-exp-body');
  var chevron = document.getElementById('ct-exp-chevron');
  if (!body) return;
  var open = body.style.display !== 'none';
  body.style.display = open ? 'none' : 'block';
  if (chevron) chevron.style.transform = open ? '' : 'rotate(180deg)';
}

function ctExportCSV(){
  const months=ctAllMonths();if(!months.length){toast('⚠️ No data to export');return;}
  const hdrs=['Month',...CT_ACCTS.map(a=>ctLabel(a)),'Combined'];
  const rows=months.map(m=>{
    const vals=CT_ACCTS.map(a=>{const b=ctAudBalanceAt(a.id,m);return b.month===m&&!b.noRate?Math.round(b.value*100)/100:'';});
    const tot=Math.round(ctBankTotal(m)*100)/100;
    return[new Date(m+'-02').toLocaleString('default',{month:'long',year:'numeric'}),...vals,tot].join(',');
  });
  const blob=new Blob([[hdrs.join(','),...rows].join('\n')],{type:'text/csv'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='kelda-cash-balances.csv';a.click();
  toast('📄 Exported!');
}

// ══════════════════════════════════════════════════════════════
// INSURANCE
