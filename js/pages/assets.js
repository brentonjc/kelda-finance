// ══════════════════════════════════════════════════════════════
// NET ASSETS PAGE
// Two donut charts: Assets · Liabilities
// ══════════════════════════════════════════════════════════════

var assetsChart    = null;
var assetsLiabChart = null;

function asToken(n) {
  return getComputedStyle(document.documentElement).getPropertyValue(n).trim() || '';
}

// ── Liabilities breakdown ─────────────────────────────────────
// Returns array of { label, value, color } segments from LIABILITIES + mortgage
function _assetsLiabSegments() {
  var segs = {};
  var addSeg = function(label, value, color) {
    if (!value || value <= 0) return;
    if (!segs[label]) segs[label] = { label: label, value: 0, color: color };
    segs[label].value += value;
  };

  // All mortgages (supports multi-property; liabAllMortgages() already excludes any
  // property that's linked to a LIABILITIES entry, so it's never double-counted below)
  (typeof liabAllMortgages === 'function' ? liabAllMortgages() : []).forEach(function(m) {
    var bal = Number(m.balance) || 0;
    if (bal > 0) addSeg('Mortgage', bal, '#EF4444');
  });

  // Each liability by type
  (typeof LIABILITIES !== 'undefined' ? LIABILITIES : []).forEach(function(l) {
    var bal = Number(l.balance) || 0;
    if (!bal) return;
    var typeMap = {
      'mortgage':   { label: 'Mortgage',       color: '#EF4444' },
      'car_loan':   { label: 'Car Loan',       color: '#F97316' },
      'personal_loan': { label: 'Personal Loan', color: '#F59E0B' },
      'credit_card':{ label: 'Credit Card',    color: '#EC4899' },
      'investment_loan': { label: 'Investment Loan', color: '#3B82F6' },
      'bnpl':       { label: 'Buy Now Pay Later', color: '#EF4444' },
      'tax_debt':   { label: 'Tax Debt',       color: '#DC2626' },
      // Older saved types, kept so earlier data still reads
      'car':        { label: 'Car Loan',       color: '#F97316' },
      'personal':   { label: 'Personal Loan',  color: '#F59E0B' },
      'credit':     { label: 'Credit Card',    color: '#EC4899' },
      'hecs':       { label: 'HECS / HELP',    color: '#8B5CF6' },
      'line':       { label: 'Line of Credit', color: '#06B6D4' },
      'investment': { label: 'Investment Loan',color: '#3B82F6' },
      'other':      { label: 'Other Debt',     color: '#6B7280' }
    };
    var info = typeMap[l.type] || typeMap.other;
    addSeg(info.label, bal, info.color);
  });

  return Object.values(segs);
}

// ── Main render ───────────────────────────────────────────────
function renderAssets() {
  // Every total here is the shared net worth calculation (js/networth.js)
  var nw = computeCurrentNetWorth();

  // ── Bank ──────────────────────────────────────────────────
  var months   = ctAllMonths();
  var lm       = months.length ? months[months.length - 1] : null;
  var bankRows = nw.cash.rows.map(function(row) {
    var a = CT_ACCTS.find(function(x) { return x.id === row.id; });
    return { label: ctLabel(a), icon: a.icon, value: row.value, carriedFrom: row.month && row.month < lm ? row.month : null,
      noRate: row.noRate ? row.currency : null };
  });
  var bankTotal = nw.cash.value;

  document.getElementById('assets-bank').innerHTML =
    bankRows.map(function(r) {
      var carried = r.carriedFrom ? '<span class="dr-carried">as of ' + esc(ctMonthLabel(r.carriedFrom)) + '</span>' : '';
      if (r.noRate) {
        return '<div class="dr"><span class="dr-k">' + iconTag(r.icon) + ' ' + esc(r.label)
          + '<span class="dr-carried">Not counted: add a ' + esc(r.noRate) + ' exchange rate in Settings</span></span><span class="dr-v">—</span></div>';
      }
      return '<div class="dr"><span class="dr-k">' + iconTag(r.icon) + ' ' + esc(r.label) + carried + '</span><span class="dr-v">' + fmt(r.value) + '</span></div>';
    }).join('')
    + (Math.abs(nw.cash.moved) >= 0.005
      ? '<div class="dr"><span class="dr-k">' + ICON('arrows-exchange') + ' Income and spending since<span class="dr-carried">after those balances</span></span><span class="dr-v">' + fmt(nw.cash.moved) + '</span></div>' : '')
    + '<div class="dr dr--total">'
    + '<span class="dr-k">Total Bank</span>'
    + '<span class="dr-v tone-pink">' + fmt(bankTotal) + '</span></div>';

  // ── Super ─────────────────────────────────────────────────
  var supB = nwSuperPerson('brenton');
  var supS = nwSuperPerson('shelley');
  var p2 = hasSecondUser() || supS > 0;
  var supTotal = supB + supS;

  document.getElementById('assets-super').innerHTML =
    '<div class="dr"><span class="dr-k">' + ICON('briefcase') + ' ' + esc(getUserName('brenton')) + '</span><span class="dr-v">' + fmt(supB) + '</span></div>'
    + (p2 ? '<div class="dr"><span class="dr-k">' + ICON('briefcase') + ' ' + esc(getUserName('shelley')) + '</span><span class="dr-v">' + fmt(supS) + '</span></div>' : '')
    + '<div class="dr dr--total">'
    + '<span class="dr-k">Total Super</span>'
    + '<span class="dr-v tone-pink">' + fmt(supTotal) + '</span></div>';

  // ── Property (supports multiple properties — sums across all of them) ──
  var mortProps = (MORTGAGE && MORTGAGE.properties && MORTGAGE.properties.length)
    ? MORTGAGE.properties : (MORTGAGE && MORTGAGE.homeValue ? [MORTGAGE] : []);
  // The offset account is cash, so it's shown once, under Bank, and not again here
  var hv = 0, mb = 0;
  mortProps.forEach(function(p) {
    hv += Number(p.homeValue) || 0;
    mb += Number(p.balance) || 0;
  });
  var eq = hv - mb;

  // Acquired-date helpers (inline — no dependency on mortgage.js being loaded)
  function acqInfo(ad) {
    if (!ad) return null;
    var then = new Date(ad + 'T00:00:00'), now = new Date();
    if (isNaN(then.getTime()) || then > now) return null;
    var yrs = now.getFullYear() - then.getFullYear();
    var mos = now.getMonth() - then.getMonth();
    if (mos < 0) { yrs--; mos += 12; }
    return {
      hold: yrs === 0 ? mos + ' mo' : (mos === 0 ? yrs + ' yr' : yrs + ' yr ' + mos + ' mo'),
      date: then.toLocaleDateString('en-AU', {day:'numeric', month:'short', year:'numeric'})
    };
  }

  var propertyRowsHtml = mortProps.map(function(p) {
    var pHv = Number(p.homeValue) || 0, pMb = Number(p.balance) || 0, pPp = Number(p.purchasePrice) || 0;
    var pEq = pHv - pMb;
    var ai = acqInfo(p.acquiredDate);
    var gainHtml = '';
    if (pPp > 0 && pHv > 0) {
      var gain = pHv - pPp, gainPct = (gain / pPp * 100).toFixed(1);
      var gainTone = gain >= 0 ? 'tone-green' : 'tone-danger';
      gainHtml = '<div class="dr"><span class="dr-k">Capital Growth</span><span class="dr-v ' + gainTone + '">'
        + (gain >= 0 ? '+' : '') + fmt(gain) + ' (' + (gain >= 0 ? '+' : '') + gainPct + '%)</span></div>';
    }
    return '<div class="as-prop">'
      + (mortProps.length > 1 ? '<div class="dr-k as-prop-name">' + ICON('home-2') + ' ' + esc(p.name || 'Property') + '</div>' : '')
      + '<div class="dr"><span class="dr-k">Home Value</span><span class="dr-v">' + fmt(pHv) + '</span></div>'
      + '<div class="dr"><span class="dr-k">Mortgage</span><span class="dr-v tone-danger">-' + fmt(pMb) + '</span></div>'
      + (ai ? '<div class="dr"><span class="dr-k">Acquired</span><span class="dr-v">' + ai.date + ' · ' + ai.hold + '</span></div>' : '')
      + gainHtml
      + '<div class="dr"><span class="dr-k">Equity</span><span class="dr-v tone-pink">' + fmt(pEq) + '</span></div>'
      + '</div>';
  }).join('');

  document.getElementById('assets-property').innerHTML = hv
    ? propertyRowsHtml
      + '<div class="dr dr--total">'
      + '<span class="dr-k">Net Equity' + (mortProps.length > 1 ? ' (all properties)' : '') + '</span>'
      + '<span class="dr-v tone-pink">' + fmt(eq) + '</span></div>'
    : '<div class="empty empty--pad12"><p>Add mortgage details</p></div>';

  // ── Investments ───────────────────────────────────────────
  // Counted in gross assets and net worth, so shown as a row of its own too
  var eqVal = nw.cents.equities;
  var eqEl = document.getElementById('assets-equities');
  if (eqEl) {
    eqEl.innerHTML = '<div class="dr dr--total">'
      + '<span class="dr-k">Total Investments</span>'
      + '<span class="dr-v tone-pink">' + fmt(eqVal) + '</span></div>';
  }

  // ── Liabilities summary card ──────────────────────────────
  var liabSegs  = _assetsLiabSegments();
  var totalLiab = nw.cents.liabilities;
  var liabSummEl = document.getElementById('assets-liabilities-summary');
  if (liabSummEl) {
    if (liabSegs.length) {
      liabSummEl.innerHTML = liabSegs.map(function(s) {
        return '<div class="dr"><span class="dr-k"><span class="as-liab-dot" style="background:' + s.color + '"></span>' + s.label + '</span>'
          + '<span class="dr-v tone-danger">-' + fmt(s.value) + '</span></div>';
      }).join('')
      + '<div class="dr dr--total">'
      + '<span class="dr-k">Total Liabilities</span>'
      + '<span class="dr-v tone-danger">' + fmt(totalLiab) + '</span></div>'
      + '<div class="as-link-wrap"><a href="#" onclick="go(\'liabilities\');return false;" class="as-link">Manage Liabilities →</a></div>';
    } else {
      liabSummEl.innerHTML = '<div class="empty empty--pad10"><p>No liabilities recorded. <a href="#" onclick="go(\'liabilities\');return false;" class="as-link-inline">Add →</a></p></div>';
    }
  }

  // ── Totals & net ──────────────────────────────────────────
  // grossAssets = full property value (hv), not net equity.
  // Mortgage is already captured in totalLiab — deducting it here would double-count.
  var grossAssets = bankTotal + supTotal + hv + eqVal;
  // Estimated tax payable (Tax (Beta)) comes off net assets but not the debt ratio (decision 11)
  var taxEst      = nw.cents.tax;
  var netAssets   = nw.netWorth;
  var liabRatio   = grossAssets > 0 ? Math.min(100, (totalLiab / grossAssets) * 100) : 0;
  var netTone     = netAssets >= 0 ? 'tone-green' : 'tone-danger';

  // ── KPI stats ─────────────────────────────────────────────
  document.getElementById('assets-stats').innerHTML =
    '<div class="stat stat-pink"><div class="sl">Net Assets</div><div class="sv">' + fmt(netAssets) + '</div><div class="ss">' + (taxEst > 0 ? 'Assets minus liabilities and estimated tax' : 'Assets minus liabilities') + '</div></div>'
    + '<div class="stat stat-rose"><div class="sl">Gross Assets</div><div class="sv">' + fmt(grossAssets) + '</div><div class="ss">Total before debt</div></div>'
    + '<div class="stat stat-purple"><div class="sl">Total Liabilities</div><div class="sv tone-danger">' + fmt(totalLiab) + '</div><div class="ss">All debt balances</div></div>'
    + '<div class="stat stat-dark"><div class="sl">Debt Ratio</div><div class="sv">' + liabRatio.toFixed(1) + '%</div><div class="ss">Liabilities / Gross assets</div></div>';

  // ── Net Position hero card ────────────────────────────────
  var npEl = document.getElementById('assets-net-position');
  if (npEl) {
    npEl.innerHTML =
      '<div class="section-label section-label--mb14">Net Assets Position</div>'
      + '<div class="as-np-hero">'
      + '<div class="as-np-lbl">Net Assets</div>'
      + '<div class="as-np-val ' + netTone + '">' + fmt(netAssets) + '</div>'
      + '</div>'
      + '<div class="dr"><span class="dr-k">Gross Assets</span><span class="dr-v tone-green">' + fmt(grossAssets) + '</span></div>'
      + '<div class="dr"><span class="dr-k">Total Liabilities</span><span class="dr-v tone-danger">-' + fmt(totalLiab) + '</span></div>'
      + (taxEst > 0 ? '<div class="dr"><span class="dr-k">Estimated tax payable <span class="badge tax-b-info">Estimated</span></span><span class="dr-v tone-danger">-' + fmt(taxEst) + '</span></div>' : '')
      + '<div class="dr dr--total dr--total-6">'
      + '<span class="dr-k">Net Assets</span>'
      + '<span class="dr-v dr-v--bold ' + netTone + '">' + fmt(netAssets) + '</span></div>'
      + (totalLiab > 0
        ? '<div class="as-ratio"><div class="prog-track prog-track--sm"><div class="prog-fill danger" style="width:' + Math.min(100, liabRatio).toFixed(1) + '%"></div></div>'
          + '<div class="as-ratio-lbls"><span>Debt ' + liabRatio.toFixed(1) + '% of assets</span><span>' + (100 - liabRatio).toFixed(1) + '% equity</span></div></div>'
        : '');
  }

  // ── Data note ─────────────────────────────────────────────
  var noteEl = document.getElementById('assets-note');
  if (noteEl) {
    noteEl.textContent = lm
      ? 'Bank data as at ' + new Date(lm + '-02').toLocaleString('default', { month: 'long', year: 'numeric' })
      : 'Add cash tracker data to see bank balances';
  }

  // ── Charts ────────────────────────────────────────────────
  _assetsRenderAssetsDonut(bankTotal, supTotal, hv, eqVal);
  _assetsRenderLiabDonut(liabSegs, totalLiab);

  // ── Net Worth History ─────────────────────────────────────
  renderNetWorthHistory();
}

// ── Chart 1: Assets breakdown donut ──────────────────────────
function _assetsRenderAssetsDonut(bankTotal, supTotal, propertyValue, eqVal) {
  var canvas = document.getElementById('assets-chart');
  if (!canvas) return;
  if (assetsChart) { try { assetsChart.destroy(); } catch(e){} assetsChart = null; }

  var data = [
    { label: 'Bank',       value: Math.max(0, bankTotal),      color: '#F0538A' },
    { label: 'Super',      value: Math.max(0, supTotal),       color: '#818CF8' },
    { label: 'Property',   value: Math.max(0, propertyValue),  color: '#F07AAA' },
    { label: 'Equities',   value: Math.max(0, eqVal),          color: '#52D68A' }
  ].filter(function(d) { return d.value > 0; });

  var muted = asToken('--muted');
  var card  = asToken('--card');

  if (!data.length) {
    var ctx2d = canvas.getContext('2d');
    if (ctx2d) { ctx2d.clearRect(0, 0, canvas.width, canvas.height); }
    return;
  }

  assetsChart = safeChart(canvas, {
    type: 'doughnut',
    data: {
      labels: data.map(function(d) { return d.label; }),
      datasets: [{ data: data.map(function(d) { return d.value; }), backgroundColor: data.map(function(d) { return d.color; }), borderWidth: 3, borderColor: card, hoverOffset: 6 }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { font: { family: 'DM Sans', size: 11 }, padding: 12, color: muted } },
        tooltip: { callbacks: { label: function(c) { return ' ' + c.label + ': ' + fmt(c.parsed); } } }
      },
      onClick: function(evt, els) {
        if (els.length) {
          var l = data[els[0].index].label;
          if (l === 'Bank') go('cash'); else if (l === 'Super') go('super'); else if (l === 'Property') go('mortgage'); else if (l === 'Equities') go('equities');
        }
      }
    }
  });
}

// ── Chart 2: Liabilities breakdown donut ─────────────────────
function _assetsRenderLiabDonut(liabSegs, totalLiab) {
  var canvas = document.getElementById('assets-liab-chart');
  if (!canvas) return;
  if (assetsLiabChart) { try { assetsLiabChart.destroy(); } catch(e){} assetsLiabChart = null; }

  var muted = asToken('--muted');
  var card  = asToken('--card');

  if (!liabSegs.length) {
    var ctx2d = canvas.getContext('2d');
    if (ctx2d) {
      ctx2d.clearRect(0, 0, canvas.width, canvas.height);
      ctx2d.fillStyle = muted || '#6278A0';
      ctx2d.font = '13px DM Sans';
      ctx2d.textAlign = 'center';
      ctx2d.fillText('No liabilities recorded', canvas.width / 2, canvas.height / 2);
    }
    return;
  }

  assetsLiabChart = safeChart(canvas, {
    type: 'doughnut',
    data: {
      labels: liabSegs.map(function(s) { return s.label; }),
      datasets: [{ data: liabSegs.map(function(s) { return s.value; }), backgroundColor: liabSegs.map(function(s) { return s.color; }), borderWidth: 3, borderColor: card, hoverOffset: 6 }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { font: { family: 'DM Sans', size: 11 }, padding: 12, color: muted } },
        tooltip: { callbacks: { label: function(c) { return ' ' + c.label + ': ' + fmt(c.parsed); } } }
      },
      onClick: function() { go('liabilities'); }
    }
  });
}

// ══════════════════════════════════════════════════════════════
// NET WORTH HISTORY — monthly breakdown table + trend chart
// ══════════════════════════════════════════════════════════════
var _nwTrendChart = null;

function renderNetWorthHistory() {
  var el = document.getElementById('nw-history-wrap');
  if (!el) return;

  var monthly = nwMonthly(), moMap = {};
  monthly.forEach(function(e) { moMap[e.month] = e; });
  var moKeys = monthly.map(function(e) { return e.month; }).reverse(); // most-recent first for display

  if (moKeys.length === 0) {
    el.innerHTML = '<div class="empty empty--pad20"><p>No history yet. Save a balance to start it.</p></div>';
    return;
  }

  // ── Precompute month-on-month deltas in ascending order ───────
  // The change column shows how much net worth grew FROM the previous month.
  // Shows — where either month's total isn't known.
  var ascKeys  = moKeys.slice().reverse();
  var deltaMap = {};
  for (var di = 0; di < ascKeys.length; di++) {
    var nwNow = moMap[ascKeys[di]].netWorth, nwBefore = di ? moMap[ascKeys[di - 1]].netWorth : null;
    deltaMap[ascKeys[di]] = nwNow === null || nwBefore === null ? null : nwNow - nwBefore;
  }

  // ── Trend chart ──────────────────────────────────────────────
  var chartKeys = ascKeys; // oldest→newest
  var hasTax = monthly.some(function(e) { return e.tax > 0; });
  var muted  = asToken('--muted') || '#6278A0';
  var card2  = asToken('--card2') || '#111830';
  var pr     = chartKeys.length > 18 ? 0 : 3;

  var chartHtml = '<div class="nw-chart"><canvas id="nw-trend-canvas"></canvas></div>';

  // ── Table ────────────────────────────────────────────────────
  var thead = '<thead><tr>'
    + '<th class="nw-th nw-th--l">Month</th>'
    + '<th class="nw-th">' + ICON('building-bank') + ' Bank</th>'
    + '<th class="nw-th">' + ICON('briefcase') + ' Super</th>'
    + '<th class="nw-th">' + ICON('home-2') + ' Property</th>'
    + '<th class="nw-th">' + ICON('trending-up') + ' Equities</th>'
    + '<th class="nw-th">' + ICON('scale') + ' Liabilities</th>'
    + (hasTax ? '<th class="nw-th">' + ICON('receipt-tax') + ' Est. tax</th>' : '')
    + '<th class="nw-th nw-th--nw">Net Worth</th>'
    + '<th class="nw-th">Change</th>'
    + '</tr></thead>';

  var rows = moKeys.map(function(mk) {
    var e       = moMap[mk];
    var mo      = new Date(mk + '-02').toLocaleString('en-AU', {month:'short', year:'numeric'});
    var delta   = deltaMap[mk];
    var nwTone  = e.netWorth === null ? '' : (e.netWorth >= 0 ? ' tone-green' : ' tone-danger');
    var dltTone = delta === null ? '' : (delta >= 0 ? ' tone-green' : ' tone-danger');
    var dltStr  = delta === null ? '—' : (delta >= 0 ? '+' : '') + fmt(delta);
    // "est." on the parts that came from another month's balance
    function cell(key, text, cls) {
      return '<td class="nw-td' + (cls || '') + '">' + text
        + (e.estParts.indexOf(key) >= 0 ? '<span class="nw-est">est.</span>' : '') + '</td>';
    }
    return '<tr>'
      + '<td class="nw-td nw-td--month">' + mo + '</td>'
      + cell('bank', e.bank === null ? '—' : fmt(e.bank))
      + cell('super_', fmt(e.super_))
      + cell('property', fmt(e.property))
      + cell('equities', fmt(e.equities))
      + cell('liabilities', '-' + fmt(e.liabilities), ' tone-danger')
      + (hasTax ? cell('tax', '-' + fmt(e.tax), ' tone-danger') : '')
      + cell('', e.netWorth === null ? '—' : fmt(e.netWorth), ' nw-td--bold' + nwTone)
      + cell('', dltStr, dltTone)
      + '</tr>';
  }).join('');

  var tableHtml = '<div class="nw-scroll">'
    + '<table class="nw-tbl">'
    + thead + '<tbody>' + rows + '</tbody></table></div>';

  el.innerHTML = chartHtml + tableHtml;

  // ── Render trend chart ────────────────────────────────────────
  var canvas = document.getElementById('nw-trend-canvas');
  if (_nwTrendChart) { try { _nwTrendChart.destroy(); } catch(ex){} _nwTrendChart = null; }
  if (!canvas || chartKeys.length < 2) return;

  var labels = chartKeys.map(function(m) {
    return new Date(m + '-02').toLocaleString('en-AU', {month:'short', year:'2-digit'});
  });
  var nwVals = chartKeys.map(function(m) { return moMap[m].netWorth; });
  function part(key, sign) { return chartKeys.map(function(m) { return sign * (moMap[m][key] || 0); }); }

  // Assets stack UP (positive) from zero; liabilities plot DOWN (negative).
  // The Net Worth line sits at the difference between the two — exactly the
  // gap between the top of the asset stack and the bottom of the liability bar.
  var datasets = [
    { type:'bar', label:'Bank',      data:part('bank', 1),     backgroundColor:'#3B82F6', stack:'assets', order:3, borderWidth:0 },
    { type:'bar', label:'Super',     data:part('super_', 1),   backgroundColor:'#818CF8', stack:'assets', order:3, borderWidth:0 },
    { type:'bar', label:'Property',  data:part('property', 1), backgroundColor:'#F0538A', stack:'assets', order:3, borderWidth:0 },
    { type:'bar', label:'Equities',  data:part('equities', 1), backgroundColor:'#F59E0B', stack:'assets', order:3, borderWidth:0 },
    { type:'bar', label:'Liabilities', data:part('liabilities', -1), backgroundColor:'#EF4444', stack:'liabilities', order:3, borderWidth:0 },
    { type:'line', label:'Net Worth', data:nwVals, borderColor:'#00C896', backgroundColor:'transparent', fill:false, tension:0.35, pointRadius:pr?pr+1:0, pointHoverRadius:6, borderWidth:3, order:1,
      segment: { borderDash: function(c) { return nwSegmentDash(monthly, c); } } }
  ];
  if (hasTax) datasets.splice(5, 0, { type:'bar', label:'Est. tax', data:part('tax', -1), backgroundColor:'#F97316', stack:'liabilities', order:3, borderWidth:0 });

  _nwTrendChart = safeChart(canvas, {
    type: 'bar',
    data: { labels: labels, datasets: datasets },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: true, labels: { color: muted, font: { family:'DM Sans', size:11 }, boxWidth:12, padding:10 } },
        tooltip: { callbacks: { label: function(c) {
          // Liabilities are plotted negative — show the actual (positive) balance
          var v = (c.dataset.stack === 'liabilities') ? Math.abs(c.parsed.y) : c.parsed.y;
          return ' ' + c.dataset.label + ': ' + fmt(v);
        }, footer: function(items) { return items.length ? nwEstText(monthly[items[0].dataIndex]) : ''; } } }
      },
      scales: {
        x: { stacked: true, grid:{ display:false }, ticks:{ color:muted, font:{ family:'DM Sans' } } },
        y: { stacked: true, grid:{ color:card2 }, ticks:{ color:muted, font:{ family:'DM Mono' }, callback: function(v){ return '$'+(v/1000).toFixed(0)+'k'; } } }
      }
    }
  });
}

