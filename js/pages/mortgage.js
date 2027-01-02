// ══════════════════════════════════════════════════════════════
// MULTI-PROPERTY SUPPORT
// ══════════════════════════════════════════════════════════════

var _mortgagePropIdx = 0; // active property tab index

// Ensure MORTGAGE has a properties array; migrate legacy flat object on first call
function _mortgageEnsureProps() {
  if (!MORTGAGE.properties || !Array.isArray(MORTGAGE.properties)) {
    // Migrate: wrap existing flat MORTGAGE fields as property 0
    var legacy = {
      id: Date.now(),
      name: 'Primary Property',
      balance:       MORTGAGE.balance       || 0,
      original:      MORTGAGE.original      || 0,
      rate:          MORTGAGE.rate          || 0,
      years:         MORTGAGE.years         || 0,
      homeValue:     MORTGAGE.homeValue     || 0,
      reptype:       MORTGAGE.reptype       || 'pi',
      offset:        MORTGAGE.offset        || 0,
      offsetName:    MORTGAGE.offsetName    || 'Offset Account',
      acquiredDate:      MORTGAGE.acquiredDate      || '',
      purchasePrice:     MORTGAGE.purchasePrice     || 0,
      linkedLiabilityId: MORTGAGE.linkedLiabilityId || null
    };
    MORTGAGE.properties = [legacy];
    try { save(K.mortgage, MORTGAGE); } catch(e) {}
  }
  // Ensure every existing property has linkedLiabilityId (forward-compat migration)
  MORTGAGE.properties.forEach(function(p) {
    if (p.linkedLiabilityId === undefined) p.linkedLiabilityId = null;
  });
  return MORTGAGE.properties;
}

// The offset simulator, paydown chart and rate tools read the property on screen. They
// used to read MORTGAGE's flat fields, which only ever hold property 1.
function _mortgageToolsReady() {
  var m = _mortgageActiveProp();
  return !!(m && m.balance && m.rate && m.years);
}

function _mortgageActiveProp() {
  var props = _mortgageEnsureProps();
  if (_mortgagePropIdx >= props.length) _mortgagePropIdx = 0;
  return props[_mortgagePropIdx] || props[0];
}

function mortgageRenderTabs() {
  var el = document.getElementById('mortgage-tabs');
  if (!el) return;
  var props = _mortgageEnsureProps();
  el.innerHTML = props.map(function(p, i) {
    var active = i === _mortgagePropIdx;
    return '<button class="btn btn-sm mg-prop-tab ' + (active ? 'btn-primary' : 'btn-ghost') + '" '
      + 'onclick="mortgageSwitchProp(' + i + ')">'
      + esc(p.name)
      + (props.length > 1 && active
          ? ' <span onclick="event.stopPropagation();mortgageDeleteProp(' + i + ')" '
            + 'class="mg-prop-del">×</span>'
          : '')
      + '</button>';
  }).join('');
}

function mortgageSwitchProp(idx) {
  // Save current form values to current property first
  _mortgageSaveActive();
  _mortgagePropIdx = idx;
  renderMortgage();
  mortgageRenderTabs();
}

function mortgageAddProperty() {
  var props = _mortgageEnsureProps();
  var name = 'Property ' + (props.length + 1);
  name = (window.prompt('Name this property:', name) || '').trim() || name;
  var newProp = {
    id: Date.now(),
    name: name,
    balance: 0, original: 0, rate: 0, years: 0,
    homeValue: 0, reptype: 'pi', offset: 0, offsetName: 'Offset Account',
    acquiredDate: '', purchasePrice: 0, linkedLiabilityId: null
  };
  props.push(newProp);
  try { save(K.mortgage, MORTGAGE); } catch(e) {}
  // Keep what's typed for the current property, but only store it when it's saved
  _mortgageSaveActive();
  _mortgagePropIdx = props.length - 1;
  renderMortgage();
  mortgageRenderTabs();
}

function mortgageDeleteProp(idx) {
  var props = _mortgageEnsureProps();
  if (props.length <= 1) { toast('Cannot delete the only property'); return; }
  var p = props[idx];
  if (!window.confirm('Delete "' + p.name + '"?\n\nAll data for this property will be removed, including from your net worth history.')) return;
  // The first property's loan has a fixed id, so recorded balances have to move with their property
  var loans = props.map(function(x) { var id = liabMortgageId(x), pts = LIAB_MONTHLY[id]; delete LIAB_MONTHLY[id]; return pts; });
  props.splice(idx, 1);
  loans.splice(idx, 1);
  props.forEach(function(x, i) { if (loans[i]) LIAB_MONTHLY[liabMortgageId(x)] = loans[i]; });
  save(K.liabMonthly, LIAB_MONTHLY);
  var values = load(K.propMonthly) || {};
  delete values[nwPropKey(p)];
  save(K.propMonthly, values);
  delete _mortgageUnsaved[nwPropKey(p)];
  if (idx === 0) MORTGAGE.acquiredDate = props[0].acquiredDate || ''; // net worth falls back to this
  if (_mortgagePropIdx >= props.length) _mortgagePropIdx = props.length - 1;
  try { save(K.mortgage, MORTGAGE); } catch(e) {}
  renderMortgage();
  mortgageRenderTabs();
}

// What a property was worth and owed before edits that aren't saved yet, by property
var _mortgageUnsaved = {};

// Save current form state to the active property object (before switching tabs)
function _mortgageSaveActive() {
  var props = _mortgageEnsureProps();
  if (!props[_mortgagePropIdx]) return;
  var p = props[_mortgagePropIdx];
  var before = { homeValue: p.homeValue, balance: p.balance };
  var g = function(id) { var e = document.getElementById(id); return e ? e.value : ''; };
  // A number typed in the box, 0 included; an empty box keeps what's saved. Before,
  // `value || saved` meant a 0 (say, a paid-off balance) went back to the old figure.
  var n = function(id, prev, parse) { var v = (parse || parseFloat)(g(id)); return isNaN(v) ? prev : v; };
  p.balance       = n('m-balance', p.balance);
  p.original      = n('m-original', p.original);
  p.rate          = n('m-rate', p.rate);
  p.years         = n('m-years', p.years, parseInt);
  p.homeValue     = n('m-homevalue', p.homeValue);
  p.reptype       = g('m-reptype')                     || p.reptype;
  p.offset        = n('m-offset', p.offset);
  p.offsetName    = g('m-offset-name')                 || p.offsetName;
  p.acquiredDate  = g('m-acquired')                    || p.acquiredDate;
  p.purchasePrice = n('m-purchase-price', p.purchasePrice);
  var linkedEl    = document.getElementById('m-linked-liability');
  if (linkedEl) {
    var val = linkedEl.value;
    p.linkedLiabilityId = (val && val !== '__none__') ? val : null;
  }
  if ((p.homeValue !== before.homeValue || p.balance !== before.balance) && !_mortgageUnsaved[nwPropKey(p)]) {
    _mortgageUnsaved[nwPropKey(p)] = before;
  }
}

// ── Liability link helpers ────────────────────────────────────

// Populate the linked-liability <select> for the active property
function mortgagePopulateLiabilitySelect() {
  var el = document.getElementById('m-linked-liability');
  if (!el) return;
  var p = _mortgageActiveProp();
  var curId = p.linkedLiabilityId || '__none__';

  // Read directly from localStorage — avoid any stale-reference issue
  var liabs = [];
  try {
    var raw = localStorage.getItem('cff_liabilities');
    if (raw) liabs = JSON.parse(raw) || [];
    if (!Array.isArray(liabs)) liabs = [];
  } catch(e) { liabs = []; }

  var opts = '<option value="__none__"' + (curId === '__none__' ? ' selected' : '') + '>None — show as read-only in Liabilities</option>';
  opts += '<option value="__create__"' + (curId === '__create__' ? ' selected' : '') + '>＋ Create new liability for this property</option>';

  if (liabs.length) {
    // Use a disabled <option> as a visual separator — NOT an <optgroup disabled> which
    // causes Safari/iOS to treat subsequent options as children of the disabled group
    opts += '<option value="" disabled class="mg-opt-sep">── Existing Liabilities ──</option>';
    liabs.forEach(function(l) {
      var sel = (String(l.id) === String(curId)) ? ' selected' : '';
      var label = (l.lender || l.name || 'Unnamed') + ' — ' + (l.type || 'other');
      var balStr = l.balance ? ' (' + fmt(Number(l.balance) || 0) + ')' : '';
      opts += '<option value="' + esc(String(l.id || '')) + '"' + sel + '>' + esc(label) + balStr + '</option>';
    });
  }

  el.innerHTML = opts;

  // Update helper text showing how many real entries exist
  var hintEl = document.getElementById('m-liab-count-hint');
  if (hintEl) {
    if (liabs.length === 0) {
      hintEl.textContent = 'No liability records yet. The mortgage entry visible in the Liabilities tab is auto-generated — use "＋ Create new" above to create a linkable record.';
      hintEl.style.display = '';
    } else {
      hintEl.textContent = liabs.length + ' liabilit' + (liabs.length === 1 ? 'y' : 'ies') + ' available to link.';
      hintEl.style.display = '';
    }
  }

  mortgageLiabilityLinkBanner();
}

// Show/hide the linked-liability info banner below the select
function mortgageLiabilityLinkBanner() {
  var banner = document.getElementById('m-liab-link-banner');
  if (!banner) return;
  var el = document.getElementById('m-linked-liability');
  var val = el ? el.value : '__none__';
  if (val === '__none__') {
    banner.style.display = 'none';
  } else if (val === '__create__') {
    banner.style.display = 'block';
    banner.innerHTML = '<span class="tone-green">' + ICON('circle-check-filled') + '</span> A new Mortgage liability will be created and linked when you save.';
  } else {
    var liabs2 = [];
    try { liabs2 = JSON.parse(localStorage.getItem('cff_liabilities') || '[]') || []; } catch(e) {}
    var liab = liabs2.find(function(l){ return l.id === val; });
    if (liab) {
      banner.style.display = 'block';
      banner.innerHTML = '<span class="tone-green">' + ICON('link') + '</span> Saving will sync the remaining balance to <strong>' + esc(liab.lender) + '</strong> in Liabilities.';
    } else {
      banner.style.display = 'none';
    }
  }
}

// Sync linked liabilities after saving mortgage — create new ones or update existing
function _mortgageSyncLinkedLiabilities() {
  var props = _mortgageEnsureProps();
  var liabChanged = false;

  props.forEach(function(p) {
    if (!p.linkedLiabilityId) return;

    // __create__ was already resolved to a real ID before this runs (see saveMortgage)
    // Read from LIABILITIES global directly (always defined by data.js)
    var liab = LIABILITIES.find(function(l){ return l.id === p.linkedLiabilityId; });
    if (!liab) { p.linkedLiabilityId = null; return; }

    // Sync balance and rate from mortgage to liability
    liab.balance = Number(p.balance) || 0;
    liab.rate    = Number(p.rate)    || liab.rate;
    if (p.years && !liab.termMonths) liab.termMonths = (Number(p.years) || 0) * 12;
    if (!(Number(liab.payment) > 0)) liab.payment = mortgageMonthlyPayment(p);
    liabChanged = true;
  });

  if (liabChanged) {
    try { save(K.liabilities, LIABILITIES); } catch(e) {}
  }
}

// Saves a property's value and loan balance for a month. 0 means "not entered", so it isn't
// recorded as a value. A linked loan's balance is recorded with its liability above.
function _mortgageRecordMonth(p, mo, before) {
  var start = _nwPropStart(p);
  if (p.homeValue > 0) {
    var pm = load(K.propMonthly) || {};
    nwRecordPoint(pm, nwPropKey(p), mo, p.homeValue, before.homeValue, start);
    save(K.propMonthly, pm);
  }
  var loan = liabAllMortgages().find(function(m) { return m.prop === p; });
  var loanId = p.linkedLiabilityId || (loan && loan.id) || (before.balance > 0 ? liabMortgageId(p) : null);
  if (loanId) {
    nwRecordPoint(LIAB_MONTHLY, loanId, mo, p.balance, before.balance, start);
    save(K.liabMonthly, LIAB_MONTHLY);
  }
}

// ══════════════════════════════════════════════════════════════
// ── Acquired-date helpers ────────────────────────────────────
function _mortgageHoldDuration(dateStr) {
  if (!dateStr) return null;
  var then = new Date(dateStr + 'T00:00:00');
  var now  = new Date();
  if (isNaN(then.getTime()) || then > now) return null;
  var yrs  = now.getFullYear() - then.getFullYear();
  var mos  = now.getMonth() - then.getMonth();
  if (mos < 0) { yrs--; mos += 12; }
  if (yrs === 0) return mos + ' mo';
  return mos === 0 ? yrs + ' yr' : yrs + ' yr ' + mos + ' mo';
}

// The contractual monthly repayment for a property's loan, used when a mortgage is
// linked to Liabilities. Before, a linked mortgage was saved with a $0 payment, so it
// dropped out of monthly payments, debt to income and Borrowing Power.
function mortgageMonthlyPayment(p){
  var bal=Number(p&&p.balance)||0, rate=Number(p&&p.rate)||0, yrs=Number(p&&p.years)||0;
  if(!bal||!rate)return 0;
  if(p.reptype==='io')return Math.round(bal*rate/100/12*100)/100;
  return yrs?Math.round(calcRepayment(bal,rate,yrs)*100)/100:0;
}

function calcRepayment(principal,rate,years){
  if(!principal||!rate||!years)return 0;
  const r=rate/100/12,n=years*12;
  return r===0?principal/n:principal*(r*Math.pow(1+r,n))/(Math.pow(1+r,n)-1);
}
function calcTotalInt(principal,rate,years){return calcRepayment(principal,rate,years)*years*12-principal;}
function calcMonthsPayoff(principal,rate,pmt){
  if(!principal||!rate||!pmt)return 0;
  const r=rate/100/12;
  if(pmt<=principal*r)return Infinity;
  return-Math.log(1-(principal*r)/pmt)/Math.log(1+r);
}
function fmtMonths(m){if(!isFinite(m)||m<=0)return'—';const y=Math.floor(m/12),mo=Math.round(m%12);return y===0?mo+'mo':mo===0?y+'yr':y+'yr '+mo+'mo';}

function saveMortgage(){
  var props = _mortgageEnsureProps();
  // Auto-sync: use typed offset if provided, otherwise pull from Cash Tracker
  const typedOffset=parseFloat(document.getElementById('m-offset').value)||0;
  const{balance:ctOff}=getLatestCTOffset();
  const resolvedOffset=typedOffset>0?typedOffset:(ctOff||0);
  if(ctOff>0&&typedOffset===0){
    document.getElementById('m-offset').value=resolvedOffset;
  }
  // Write to the active property
  var p = props[_mortgagePropIdx] || props[0];
  var before = _mortgageUnsaved[nwPropKey(p)] || { homeValue: p.homeValue, balance: p.balance };
  p.balance       = parseFloat(document.getElementById('m-balance').value)||0;
  p.original      = parseFloat(document.getElementById('m-original').value)||0;
  p.rate          = parseFloat(document.getElementById('m-rate').value)||0;
  p.years         = parseInt(document.getElementById('m-years').value)||0;
  p.homeValue     = parseFloat(document.getElementById('m-homevalue').value)||0;
  p.reptype       = document.getElementById('m-reptype').value||'pi';
  p.offset        = resolvedOffset;
  p.offsetName    = document.getElementById('m-offset-name').value.trim()||'Offset Account';
  p.acquiredDate  = document.getElementById('m-acquired').value||'';
  p.purchasePrice = parseFloat(document.getElementById('m-purchase-price').value)||0;
  // Read linked liability selection
  var linkedEl = document.getElementById('m-linked-liability');
  if (linkedEl) {
    var linkedVal = linkedEl.value;
    if (linkedVal === '__create__') {
      // Auto-create a new LIABILITIES entry for this property
      var newLiab = {
        id: 'liab_' + Date.now(),
        type: 'mortgage',
        lender: p.name || 'Home Loan',
        balance: p.balance || 0,
        originalBalance: p.original || null,
        rate: p.rate || 0,
        rateType: 'variable',
        fixedExpiry: null,
        payment: mortgageMonthlyPayment(p),
        dueDay: 1,
        termMonths: (p.years || 0) * 12 || null,
        creditLimit: null,
        notes: 'Linked to Mortgage tab — ' + (p.name || 'Primary Property'),
        addToBills: false,
        createdAt: today()
      };
      LIABILITIES.push(newLiab);
      try { save(K.liabilities, LIABILITIES); } catch(e) {}
      p.linkedLiabilityId = newLiab.id;
      toast('✅ Saved · New liability "' + newLiab.lender + '" created and linked');
    } else {
      p.linkedLiabilityId = (linkedVal && linkedVal !== '__none__') ? linkedVal : null;
    }
  }
  // Also update legacy flat fields from first property for backward compat with other pages
  if (_mortgagePropIdx === 0) {
    MORTGAGE.balance=p.balance;MORTGAGE.original=p.original;MORTGAGE.rate=p.rate;
    MORTGAGE.years=p.years;MORTGAGE.homeValue=p.homeValue;MORTGAGE.reptype=p.reptype;
    MORTGAGE.offset=p.offset;MORTGAGE.offsetName=p.offsetName;
    MORTGAGE.acquiredDate=p.acquiredDate;MORTGAGE.purchasePrice=p.purchasePrice;
  }
  try { save(K.mortgage, MORTGAGE); } catch(e) {}
  // Sync balance to linked liability (and record monthly entry)
  _mortgageSyncLinkedLiabilities();
  // Keep this property's value and loan balance for the valuation month (net worth history)
  _mortgageRecordMonth(p, (document.getElementById('m-valuation-month') || {}).value || _nwCurrentMonth(), before);
  // Edits made on other tabs are saved with it
  props.forEach(function(x) {
    if (x !== p && _mortgageUnsaved[nwPropKey(x)]) _mortgageRecordMonth(x, _nwCurrentMonth(), _mortgageUnsaved[nwPropKey(x)]);
  });
  _mortgageUnsaved = {};
  renderMortgage();
  renderPaydownChart();
  renderRateSensitivity();
  var linkMsg = p.linkedLiabilityId ? ' · balance synced to Liabilities' : '';
  toast('✅ Saved'+(ctOff>0&&typedOffset===0?' · offset synced from Cash Tracker':'')+linkMsg);
}

function syncOffsetSlider(){
  const v=parseFloat(document.getElementById('m-offset').value)||0;
  const sl=document.getElementById('offset-slider');
  if(sl){sl.value=v;}
  if(_mortgageToolsReady())runOffsetSim(v);
}

function getLatestCTOffset(){
  const months=ctAllMonths();
  const lm=months.length?months[months.length-1]:null;
  const bal=lm?ctBalanceAt('offset',lm):{value:0,month:null};
  return{balance:bal.value, month:bal.month};
}

function syncOffsetToMortgage(){
  const{balance,month}=getLatestCTOffset();
  if(!balance)return;
  // Update mortgage offset field silently
  const el=document.getElementById('m-offset');
  if(el)el.value=balance;
  updateCTOffsetBanner(balance,month);
  // Re-run simulations if mortgage data exists
  if(_mortgageToolsReady()){
    syncOffsetSlider();
    renderPaydownChart();
  }
}

function pullOffsetFromCT(){
  const{balance,month}=getLatestCTOffset();
  if(!balance){toast('⚠️ No offset balance found in Cash Tracker');return;}
  const el=document.getElementById('m-offset');
  if(el)el.value=balance;
  syncOffsetSlider();
  renderPaydownChart();
  toast('🔗 Offset synced: '+fmt(balance)+' from Cash Tracker');
}

function updateCTOffsetBanner(balance,month){
  const banner=document.getElementById('ct-offset-sync-banner');
  const txt=document.getElementById('ct-offset-sync-text');
  if(!banner||!txt)return;
  if(balance>0&&month){
    const mLabel=new Date(month+'-02').toLocaleString('default',{month:'long',year:'numeric'});
    banner.style.display='block';
    txt.textContent=fmt(balance)+' ('+mLabel+')';
  } else {
    banner.style.display='none';
  }
}

var _mortgageFormProp = null; // the property the form is showing

function renderMortgage(){
  mortgageRenderTabs();
  // Load active property into form fields. Where it has no value, clear what another property
  // left there, as that would be saved to this one, but keep what's being typed for this one
  var p=_mortgageActiveProp();
  var m=p; // alias so remaining code below still works
  var sameProp=_mortgageFormProp===nwPropKey(p);
  _mortgageFormProp=nwPropKey(p);
  var fill=function(id,val,blank){if(val||!sameProp)document.getElementById(id).value=val||blank||'';};
  fill('m-balance',m.balance);
  fill('m-original',m.original);
  fill('m-rate',m.rate);
  fill('m-years',m.years);
  fill('m-homevalue',m.homeValue);
  fill('m-reptype',m.reptype,'pi');
  fill('m-offset',m.offset);
  fill('m-offset-name',m.offsetName);
  const acqEl=document.getElementById('m-acquired');
  if(acqEl)acqEl.value=m.acquiredDate||'';
  const ppEl=document.getElementById('m-purchase-price');
  if(ppEl)ppEl.value=m.purchasePrice||'';
  const vmEl=document.getElementById('m-valuation-month');
  if(vmEl&&!vmEl.value)vmEl.value=typeof _nwCurrentMonth==='function'?_nwCurrentMonth():'';
  // Populate the linked-liability selector for the active property
  mortgagePopulateLiabilitySelect();

  const equity=(m.homeValue||0)-(m.balance||0);
  const eqPct=m.homeValue?Math.max(0,Math.min(100,(equity/m.homeValue)*100)):0;
  document.getElementById('eq-value').textContent=m.homeValue?fmt(equity):'—';
  document.getElementById('eq-bar').style.width=eqPct+'%';
  document.getElementById('eq-lbl-l').textContent='Balance: '+fmt(m.balance);
  document.getElementById('eq-lbl-r').textContent='Value: '+fmt(m.homeValue);

  const sumEl=document.getElementById('m-summary');
  if(!m.balance||!m.rate||!m.years){sumEl.innerHTML='<div class="empty empty--tight"><p>Save mortgage details to see calculations</p></div>';document.getElementById('offset-sim-card').style.display='none';return;}

  const isIO=m.reptype==='io';
  const effBal=Math.max(0,(m.balance||0)-(m.offset||0));
  const repNoOff=isIO?m.balance*(m.rate/100/12):calcRepayment(m.balance,m.rate,m.years);
  const intNoOff=m.balance*(m.rate/100/12);
  const intWithOff=effBal*(m.rate/100/12);
  const repWithOff=isIO?intWithOff:repNoOff;
  const paidOff=m.original?((m.original-m.balance)/m.original*100):0;

  // Simulated months with offset
  let simMonths=0,simTotalInt=0;
  if(!isIO&&m.offset){
    let bal=m.balance;const r=m.rate/100/12;
    while(bal>0.01&&simMonths<m.years*12*2){
      const eff=Math.max(0,bal-m.offset);const int=eff*r;
      simTotalInt+=int;const prin=Math.min(repNoOff-int,bal);
      if(prin<=0)break;bal-=prin;simMonths++;
    }
  }else{simMonths=calcMonthsPayoff(m.balance,m.rate,repNoOff);}

  // ── Acquired / capital growth rows ──────────────────────────
  const holdDur = _mortgageHoldDuration(m.acquiredDate);
  const acqRows = m.acquiredDate ? `
    <div class="dr"><span class="dr-k">${ICON('calendar')} Acquired</span><span class="dr-v">${new Date(m.acquiredDate+'T00:00:00').toLocaleDateString('en-AU',{day:'numeric',month:'short',year:'numeric'})}</span></div>
    <div class="dr"><span class="dr-k">Hold Period</span><span class="dr-v">${holdDur||'—'}</span></div>` : '';
  const capGainRows = (m.purchasePrice > 0 && m.homeValue > 0) ? (() => {
    const gain = m.homeValue - m.purchasePrice;
    const gainPct = (gain / m.purchasePrice * 100).toFixed(1);
    const holdYrs = m.acquiredDate ? (() => {
      var then = new Date(m.acquiredDate+'T00:00:00'), now = new Date();
      var y = now.getFullYear()-then.getFullYear(), mo = now.getMonth()-then.getMonth();
      if(mo<0){y--;mo+=12;} return y+(mo/12);
    })() : 0;
    const cagr = (holdYrs > 0.5)
      ? ((Math.pow(m.homeValue/m.purchasePrice, 1/holdYrs)-1)*100).toFixed(1)+'% p.a.'
      : '';
    return `
    <div class="dr"><span class="dr-k">Purchase Price</span><span class="dr-v">${fmt(m.purchasePrice)}</span></div>
    <div class="dr"><span class="dr-k">Capital Growth</span><span class="dr-v ${gain>=0?'tone-green':'tone-danger'}">${gain>=0?'+':''}${fmt(gain)} (${gain>=0?'+':''}${gainPct}%)</span></div>`
    + (cagr ? `<div class="dr"><span class="dr-k">Annualised Growth</span><span class="dr-v tone-green">${cagr}</span></div>` : '');
  })() : '';

  sumEl.innerHTML=`
    <div class="dr"><span class="dr-k">Rate (p.a.)</span><span class="dr-v">${esc(m.rate)}%</span></div>
    <div class="dr"><span class="dr-k">Loan Balance</span><span class="dr-v">${fmt(m.balance)}</span></div>
    <div class="dr"><span class="dr-k">Offset (${esc(m.offsetName||'Offset')})</span><span class="dr-v tone-pink">${fmt(m.offset||0)}</span></div>
    <div class="dr"><span class="dr-k">Effective Balance</span><span class="dr-v tone-green">${fmt(effBal)}</span></div>
    <div class="dr"><span class="dr-k">Monthly Repayment</span><span class="dr-v">${fmt(repWithOff)}</span></div>
    <div class="dr"><span class="dr-k">Monthly Interest</span><span class="dr-v">${fmt(intWithOff)}</span></div>
    <div class="dr"><span class="dr-k">Loan Paid Off</span><span class="dr-v tone-pink">${paidOff.toFixed(1)}%</span></div>
    <div class="dr"><span class="dr-k">Equity</span><span class="dr-v tone-pink">${eqPct.toFixed(1)}%</span></div>
    ${acqRows}${capGainRows}`;

  const sim=document.getElementById('offset-sim-card');
  sim.style.display='block';
  const maxOff=Math.min(m.balance,Math.ceil(m.balance/1000)*1000);
  const sl=document.getElementById('offset-slider');
  sl.max=maxOff;sl.step=Math.max(100,Math.round(maxOff/500)*100);sl.value=m.offset||0;
  document.getElementById('sim-max-lbl').textContent=fmt(maxOff);
  runOffsetSim(m.offset||0);
  renderPaydownChart();
  renderRateSensitivity();
  // Show CT offset sync banner + auto-populate field if empty
  const{balance:ctOff,month:ctOffMonth}=getLatestCTOffset();
  updateCTOffsetBanner(ctOff,ctOffMonth);
  const offEl=document.getElementById('m-offset');
  if(ctOff>0&&_mortgagePropIdx===0&&offEl&&(!offEl.value||parseFloat(offEl.value)===0)){
    offEl.value=ctOff;
    syncOffsetSlider();
  }
}

function runOffsetSim(offVal){
  const m=_mortgageActiveProp();if(!m.balance||!m.rate||!m.years)return;
  offVal=Math.max(0,Math.min(Number(offVal),m.balance));
  const isIO=m.reptype==='io';
  const r=m.rate/100/12;
  const effBal=Math.max(0,m.balance-offVal);
  const repBase=isIO?m.balance*r:calcRepayment(m.balance,m.rate,m.years);
  const intNoOff=m.balance*r,intWithOff=effBal*r;
  const totalIntNoOff=isIO?intNoOff*m.years*12:calcTotalInt(m.balance,m.rate,m.years);
  const mNoOff=isIO?m.years*12:calcMonthsPayoff(m.balance,m.rate,repBase);

  // Simulate with offset
  let simM=0,simTI=0;
  if(!isIO){
    let bal=m.balance;
    while(bal>0.01&&simM<m.years*24){
      const eff=Math.max(0,bal-offVal);const int=eff*r;
      simTI+=int;const prin=Math.min(repBase-int,bal);
      if(prin<=0)break;bal-=prin;simM++;
    }
  }else{simM=m.years*12;simTI=intWithOff*m.years*12;}

  const intSaved=Math.max(0,totalIntNoOff-simTI);
  const termSaved=Math.max(0,mNoOff-simM);

  document.getElementById('sim-offset-lbl').textContent=fmt(offVal);
  document.getElementById('occ-int-b').textContent=fmt(intNoOff)+'/mo';
  document.getElementById('occ-int-a').textContent=fmt(intWithOff)+'/mo';
  document.getElementById('occ-int-s').textContent=intNoOff-intWithOff>0.01?'↓ '+fmt(intNoOff-intWithOff)+'/mo saved':'';
  document.getElementById('occ-rep-b').textContent=fmt(repBase)+'/mo';
  document.getElementById('occ-rep-a').textContent=fmt(isIO?intWithOff:repBase)+'/mo';
  document.getElementById('occ-rep-s').textContent=isIO&&intNoOff-intWithOff>0.01?'↓ '+fmt(intNoOff-intWithOff)+' less/mo':'Same payment, less interest';
  document.getElementById('occ-trm-b').textContent=fmtMonths(mNoOff);
  document.getElementById('occ-trm-a').textContent=fmtMonths(simM);
  document.getElementById('occ-trm-s').textContent=termSaved>0?'↓ '+fmtMonths(termSaved)+' sooner':'';
  document.getElementById('occ-total-save').textContent=intSaved>0?fmt(intSaved):'—';
  const savePct=totalIntNoOff>0?Math.min(100,intSaved/totalIntNoOff*100):0;
  document.getElementById('occ-save-bar').style.width=savePct+'%';
}

// ══════════════════════════════════════════════════════════════

// ══════════════════════════════════════════════════════════════
// MORTGAGE PAYDOWN CHART
// ══════════════════════════════════════════════════════════════
let paydownChart=null;
let paydownYearly=true;

function togglePaydownView(){
  paydownYearly=!paydownYearly;
  document.getElementById('pd-view-btn').textContent=paydownYearly?'Show Monthly':'Show Yearly';
  renderPaydownChart();
}

function buildPaydownSchedule(balance, rate, years, offset, isIO){
  const r=rate/100/12;
  const repmt=isIO?balance*r:calcRepayment(balance,rate,years);
  const repmt_off=isIO?(Math.max(0,balance-offset))*r:repmt;
  const maxM=years*12;
  const withOff=[],withoutOff=[];
  let balOff=balance,balNoOff=balance;

  for(let m=0;m<=maxM;m++){
    if(paydownYearly){
      if(m%12===0){withOff.push(Math.max(0,balOff));withoutOff.push(Math.max(0,balNoOff));}
    } else {
      withOff.push(Math.max(0,balOff));withoutOff.push(Math.max(0,balNoOff));
    }
    if(balOff<=0&&balNoOff<=0)break;
    // With offset
    if(balOff>0){
      const eff=Math.max(0,balOff-offset);
      const int=eff*r;
      const prin=Math.min(isIO?0:repmt-int,balOff);
      if(!isIO)balOff=Math.max(0,balOff-prin);
    }
    // Without offset
    if(balNoOff>0){
      const int2=balNoOff*r;
      const prin2=Math.min(isIO?0:repmt-int2,balNoOff);
      if(!isIO)balNoOff=Math.max(0,balNoOff-prin2);
    }
  }
  // Pad to same length
  while(withOff.length<withoutOff.length)withOff.push(0);
  while(withoutOff.length<withOff.length)withoutOff.push(0);
  return{withOff,withoutOff,repmt,repmt_off};
}

function renderPaydownChart(){
  const m=_mortgageActiveProp();
  const pdCard=document.getElementById('mortgage-paydown-card');
  if(!m.balance||!m.rate||!m.years){if(pdCard)pdCard.style.display='none';return;}
  if(pdCard)pdCard.style.display='block';

  const isIO=m.reptype==='io';
  const {withOff,withoutOff,repmt,repmt_off}=buildPaydownSchedule(m.balance,m.rate,m.years,m.offset||0,isIO);

  const step=paydownYearly?12:1;
  const now=new Date().getFullYear();
  const labels=withOff.map((_,i)=>paydownYearly?(now+i).toString():'Mo '+(i+1));

  // Find payoff points
  const payoffWith=withOff.findIndex(v=>v<=0.01);
  const payoffWithout=withoutOff.findIndex(v=>v<=0.01);
  const mosSaved=payoffWith>-1&&payoffWithout>-1?(payoffWithout-payoffWith)*step:0;

  // Total interest
  const totalIntNo=isIO?(m.balance*(m.rate/100/12)*m.years*12):(repmt*m.years*12-m.balance);
  const simM=payoffWith>-1?payoffWith*step:m.years*12;
  let simTI=0;
  {let bal=m.balance;const r=m.rate/100/12;
   for(let i=0;i<simM;i++){const eff=Math.max(0,bal-(m.offset||0));const int=eff*r;simTI+=int;const prin=Math.min(repmt-int,bal);if(prin<=0)break;bal-=prin;}}
  const intSaved=Math.max(0,totalIntNo-simTI);

  const ctx=document.getElementById('paydown-chart')?.getContext('2d');
  if(!ctx)return;
  if(paydownChart)paydownChart.destroy();
  const mgToken=function(n){return getComputedStyle(document.documentElement).getPropertyValue(n).trim()||'';};
  paydownChart= safeChart(ctx,{
    type:'line',
    data:{labels,datasets:[
      {label:'Balance (no offset)',data:withoutOff,borderColor:'#4a3060',backgroundColor:'#4a306022',
        fill:true,tension:.3,pointRadius:0,pointHoverRadius:4,borderWidth:2},
      {label:'Balance (with offset)',data:withOff,borderColor:'#e8457a',backgroundColor:'#e8457a22',
        fill:true,tension:.3,pointRadius:0,pointHoverRadius:4,borderWidth:2.5},
    ]},
    options:{responsive:true,maintainAspectRatio:false,
      interaction:{mode:'index',intersect:false},
      plugins:{
        legend:{position:'top',labels:{font:{family:'Inter',size:11},padding:14,color:mgToken('--muted')}},
        tooltip:{callbacks:{
          label:c=>' '+c.dataset.label+': '+fmt(c.parsed.y),
          afterBody:(items)=>{
            const yr=paydownYearly?items[0].dataIndex:(Math.floor(items[0].dataIndex/12));
            return items[0].dataIndex>0?[`Year ${yr} equity: ${fmt(Math.max(0,(m.homeValue||0)-items[0].parsed.y))}`]:[];
          }
        }}
      },
      scales:{
        x:{grid:{display:false},ticks:{font:{family:'Inter',size:10},color:mgToken('--muted'),maxTicksLimit:12}},
        y:{grid:{color:mgToken('--card3')},ticks:{font:{family:'Inter',size:10},color:mgToken('--muted'),
          callback:v=>'$'+Math.round(v/1000)+'k'},min:0}
      }
    }
  });

  // Stats
  const statsEl=document.getElementById('paydown-stats');
  if(statsEl) statsEl.innerHTML=`
    <div class="stat stat-pink mg-stat">
      <div class="sl">Monthly Repayment</div>
      <div class="sv">${fmt(repmt)}</div>
      <div class="ss">P&I based on current details</div>
    </div>
    <div class="stat stat-rose mg-stat">
      <div class="sl">Interest Saved (offset)</div>
      <div class="sv">${intSaved>0?fmt(intSaved):'—'}</div>
      <div class="ss">${mosSaved>0?fmtMonths(mosSaved)+' sooner':'vs no offset'}</div>
    </div>
    <div class="stat stat-dark mg-stat">
      <div class="sl">Loan Paid Off In</div>
      <div class="sv">${payoffWith>-1?fmtMonths(payoffWith*(paydownYearly?12:1)):fmtMonths(m.years*12)}</div>
      <div class="ss">with current offset</div>
    </div>`;
}

// ══════════════════════════════════════════════════════════════

// RATE SENSITIVITY CALCULATOR
// ══════════════════════════════════════════════════════════════

function renderRateSensitivity(){
  const m = _mortgageActiveProp();
  const card = document.getElementById('rate-sensitivity-card');
  if (!card) return;
  if (!m.balance || !m.rate || !m.years) { card.style.display = 'none'; return; }
  card.style.display = 'block';

  // Init slider to current rate
  const slider = document.getElementById('rate-sim-slider');
  if (slider) {
    slider.value = m.rate;
    slider.min = Math.max(0.5, (m.rate - 4)).toFixed(2);
    slider.max = Math.min(20, (m.rate + 6)).toFixed(2);
  }
  document.getElementById('rate-sim-lbl').textContent = m.rate + '%';

  buildRateTable(m.rate);
  updateRateImpact(m.rate);
}

function onRateSlider(val){
  val = parseFloat(val);
  document.getElementById('rate-sim-lbl').textContent = val.toFixed(2) + '%';
  updateRateImpact(val);
}

function updateRateImpact(simRate){
  const m = _mortgageActiveProp();
  if (!m.balance || !m.rate || !m.years) return;
  simRate = parseFloat(simRate);

  const isIO = m.reptype === 'io';
  // Always use raw outstanding balance — offset reduces interest cost but not the contractual repayment
  const balance = m.balance;

  const currentRepmt = isIO ? balance * (m.rate/100/12) : calcRepayment(balance, m.rate, m.years);
  const simRepmt     = isIO ? balance * (simRate/100/12) : calcRepayment(balance, simRate, m.years);
  const currentInt   = balance * (m.rate/100/12);
  const simInt       = balance * (simRate/100/12);

  const deltaMonthly = simRepmt - currentRepmt;
  const deltaAnnual  = deltaMonthly * 12;
  const rateChange   = simRate - m.rate;

  const badgesEl = document.getElementById('rate-impact-badges');
  if (badgesEl) {
    const sign = deltaMonthly >= 0 ? '+' : '';
    const tone = deltaMonthly > 0 ? 'tone-danger' : deltaMonthly < 0 ? 'tone-green' : 'tone-muted';
    const bg    = deltaMonthly > 0 ? '#2a1020'       : deltaMonthly < 0 ? '#1a2a1a'        : '#2a2535';
    const rateTone = rateChange > 0 ? 'tone-danger' : rateChange < 0 ? 'tone-green' : 'tone-muted';
    const rateBg    = rateChange > 0 ? '#2a1020'       : rateChange < 0 ? '#1a2a1a'        : '#2a2535';

    badgesEl.innerHTML = `
      <div class="rate-badge">
        <div class="rb-label">Current Rate</div>
        <div class="rb-val tone-pink">${esc(m.rate)}%</div>
        <div class="rb-delta tone-muted">your loan rate</div>
      </div>
      <div class="rate-badge">
        <div class="rb-label">Simulated Rate</div>
        <div class="rb-val ${rateTone}">${simRate.toFixed(2)}%</div>
        <div class="rb-delta ${rateTone}">${rateChange>0?'+':''}${rateChange.toFixed(2)}% change</div>
      </div>
      <div class="rate-badge">
        <div class="rb-label">New Monthly Repayment</div>
        <div class="rb-val ${tone}">${fmt(simRepmt)}</div>
        <div class="rb-delta ${tone}">${sign}${fmt(deltaMonthly)} / mo</div>
      </div>
      <div class="rate-badge">
        <div class="rb-label">Annual Impact</div>
        <div class="rb-val ${tone}">${sign}${fmt(Math.abs(deltaAnnual))}</div>
        <div class="rb-delta ${tone}">${deltaAnnual>0?'extra cost':'annual saving'} per year</div>
      </div>`;
  }

  // Budget callout
  const callout = document.getElementById('rate-budget-callout');
  if (callout) {
    if (Math.abs(deltaMonthly) < 0.5) {
      callout.style.display = 'none';
    } else {
      callout.style.display = 'block';
      if (deltaMonthly > 0) {
        // Rate rise — how to absorb it
        const extraPerWeek = deltaAnnual / 52;
        callout.className = 'mg-callout mg-callout--rise';
        callout.innerHTML = `
          <div class="mg-callout-title tone-danger">${ICON('alert-triangle')} Rate Rise Impact — ${fmt(deltaMonthly)}/mo increase</div>
          To absorb a rate rise to <strong>${simRate.toFixed(2)}%</strong>, you'd need to find an extra
          <strong class="tone-danger">${fmt(deltaMonthly)} per month</strong>
          (${fmt(extraPerWeek)}/week · ${fmt(deltaAnnual)}/year).<br/><br/>
          <strong>Ways to buffer this:</strong><br/>
          • Increase your offset account by <strong>${fmt(deltaMonthly / (m.rate/100/12))}</strong> to offset the extra monthly interest<br/>
          • Redirect <strong>${fmt(deltaMonthly)}/mo</strong> from discretionary spending to your mortgage buffer<br/>
          • Review subscriptions, dining, or entertainment to free up <strong>${fmt(extraPerWeek)}/week</strong>`;
      } else {
        // Rate cut — savings opportunity
        const savedPerWeek = Math.abs(deltaAnnual) / 52;
        callout.className = 'mg-callout mg-callout--cut';
        callout.innerHTML = `
          <div class="mg-callout-title tone-green">${ICON('circle-check-filled')} Rate Cut Opportunity — ${fmt(Math.abs(deltaMonthly))}/mo saving</div>
          At <strong>${simRate.toFixed(2)}%</strong> you'd save
          <strong class="tone-green">${fmt(Math.abs(deltaMonthly))} per month</strong>
          (${fmt(savedPerWeek)}/week · ${fmt(Math.abs(deltaAnnual))}/year).<br/><br/>
          <strong>Make the most of it:</strong><br/>
          • Keep repayments the same — extra <strong>${fmt(Math.abs(deltaMonthly))}/mo</strong> pays off principal faster<br/>
          • Direct savings to your offset: add <strong>${fmt(Math.abs(deltaMonthly))}/mo</strong> to reduce interest further<br/>
          • Top up savings goals by <strong>${fmt(savedPerWeek)}/week</strong>`;
      }
    }
  }
}

function buildRateTable(currentRate){
  const m = _mortgageActiveProp();
  const isIO = m.reptype === 'io';
  // Use raw loan balance — sensitivity shows contractual repayments, not offset-adjusted
  const balance = m.balance;

  const baseRate = parseFloat(currentRate);
  const scenarios = [];
  for (let r = Math.max(0.5, baseRate - 3); r <= baseRate + 3.01; r += 0.25) {
    scenarios.push(parseFloat(r.toFixed(2)));
  }
  if (!scenarios.includes(baseRate)) scenarios.push(baseRate);
  scenarios.sort((a,b) => a - b);

  const currentRepmt = isIO ? balance*(baseRate/100/12) : calcRepayment(balance, baseRate, m.years);

  const tbody = document.getElementById('rate-tbody');
  if (!tbody) return;

  tbody.innerHTML = scenarios.map(rate => {
    const repmt   = isIO ? balance*(rate/100/12) : calcRepayment(balance, rate, m.years);
    const intMo   = balance * (rate/100/12);
    const annual  = repmt * 12;
    const delta   = repmt - currentRepmt;
    const deltaAnn= delta * 12;
    const isCurrent = Math.abs(rate - baseRate) < 0.001;
    const rateChange = rate - baseRate;

    const deltaClass = delta > 0.5 ? 'rate-delta-pos' : delta < -0.5 ? 'rate-delta-neg' : 'rate-delta-nil';
    const chipClass  = rateChange > 0.1 ? 'rate-up' : rateChange < -0.1 ? 'rate-dn' : 'rate-eq';
    const chipText   = rateChange > 0.1 ? '+'+rateChange.toFixed(2)+'%' : rateChange < -0.1 ? rateChange.toFixed(2)+'%' : 'Current';
    const deltaText  = Math.abs(delta) < 0.5 ? '—' : (delta>0?'+':'')+fmt(delta)+'/mo';
    const deltaAnnText = Math.abs(deltaAnn) < 1 ? '—' : (deltaAnn>0?'+':'')+fmt(deltaAnn)+'/yr';

    return `<tr class="${isCurrent ? 'rate-current' : ''}">
      <td><strong>${rate.toFixed(2)}%</strong> <span class="rate-chip ${chipClass}">${chipText}</span></td>
      <td${isCurrent?' class="mg-td-current"':''}>${fmt(repmt)}</td>
      <td class="${deltaClass}">${deltaText}</td>
      <td>${fmt(intMo)}</td>
      <td>${fmt(annual)}</td>
      <td class="${deltaClass}">${deltaAnnText}</td>
    </tr>`;
  }).join('');
}


// ══════════════════════════════════════════════════════════════
// LIFE INSURANCE NEEDS ANALYSIS
// ══════════════════════════════════════════════════════════════
let liMethod = 'dime'; // dime | income | needs


// ══════════════════════════════════════════════════════════════
