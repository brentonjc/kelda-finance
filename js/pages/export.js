// ══════════════════════════════════════════════════════════════
// STATEMENT IMPORT. CSV files are parsed here; PDF statements are read by
// js/statement-pdf.js into the same {headers, rows} shape, so both share the
// mapping, preview, duplicate check and balance sync below.
let _csvRaw=[], _csvHeaders=[], _csvParsed=[], _csvFileName='';
// 'dmy' or 'mdy', decided once per file by csvDateOrder
let _csvDateOrder='dmy';
// The headers were made up by Kelda (PDF statement or a CSV with no header row),
// so the mapping isn't remembered against them
let _csvSynthetic=false;

const CSV_FIELDS=[
  {v:'',      l:'— Ignore —'},
  {v:'date',  l:'Date (required)'},
  {v:'amount',l:'Amount (required)'},
  {v:'debit', l:'Debit / Withdrawal'},
  {v:'credit',l:'Credit / Deposit'},
  {v:'name',  l:'Merchant Name'},
  {v:'desc',  l:'Description / Notes'},
  {v:'cat',   l:'Category'},
  {v:'subcat',l:'Subcategory'},
  {v:'type',  l:'Type (income/expense)'},
  {v:'account',l:'Account'},
  {v:'balance',l:'Running Balance'},
];

// Category matching now uses LCATS dynamically

// American Express exports list purchases as positive amounts and payments as
// negative, the reverse of bank exports, so step 2's "Positive amounts are
// spending" box starts ticked for them. Their "Appears On Your Statement As"
// and "Extended Details" columns don't appear in bank files.
function csvIsAmex(headers){
  return headers.some(h=>{
    const s=h.toLowerCase().replace(/[^a-z]/g,'');
    return s==='appearsonyourstatementas'||s==='extendeddetails';
  });
}

// Guess column mapping from header name
function csvGuess(h,amex){
  const s=h.toLowerCase().replace(/[^a-z]/g,'');
  if(amex){
    // Amex "Description" is the merchant. Reference, Category, Account # and the
    // address columns would otherwise be guessed as notes, category or account.
    if(s==='description')return'name';
    if(s==='extendeddetails')return'desc';
    if(!/^amount|date/.test(s))return'';
  }
  if(typeof BalanceSync!=='undefined'&&BalanceSync.isBalanceHeader(h))return'balance';
  if(/date|day|time|posted|^trans(action)?s?$/.test(s))return'date';
  if(/debit|withdraw|charge/.test(s))return'debit';
  if(/credit|deposit/.test(s))return'credit';
  if(/amount|amt|sum|total/.test(s)&&!/balance/.test(s))return'amount';
  if(s==='name'||/merchant|vendor|payee|supplier|store|shop/.test(s))return'name';
  if(/subcat|subcategory|sub/.test(s))return'subcat';
  if(/^cat|category|class|group/.test(s))return'cat';
  if(/account|acct|wallet/.test(s))return'account';
  if(/type|kind/.test(s))return'type';
  if(/desc|memo|narr|note|ref|detail/.test(s))return'desc';
  return'';
}

// Parse CSV text → {headers, rows}, plus {error} when the file can't be read.
// Quoted cells may hold commas, line breaks (Amex addresses and extended
// details) and "" for a literal quote. Line breaks inside a cell become spaces.
function csvParse(text){
  const recs=[];let rec=[],cur='',inQ=false,qAt=-1;
  text=String(text).replace(/^\uFEFF/,'');
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(inQ){
      if(c==='"'){if(text[i+1]==='"'){cur+='"';i++;}else inQ=false;}
      else if(c==='\r'&&text[i+1]==='\n')continue;
      else cur+=(c==='\r'||c==='\n')?' ':c;
    }
    else if(c==='"'&&!cur.trim()){inQ=true;qAt=i;}
    else if(c===','){rec.push(cur.trim());cur='';}
    else if(c==='\n'||c==='\r'){
      if(c==='\r'&&text[i+1]==='\n')i++;
      rec.push(cur.trim());recs.push(rec);rec=[];cur='';
    }
    else cur+=c;
  }
  // A quote that never closes would swallow every row after it
  if(inQ){
    const line=text.slice(0,qAt).split(/\r\n|\r|\n/).length;
    return{headers:[],rows:[],error:'Line '+line+' opens a quote (") that never closes, so the rows after it can’t be read. Open the file in a spreadsheet app, check that line, and save it as CSV again.'};
  }
  rec.push(cur.trim());recs.push(rec);
  const filled=recs.filter(v=>v.some(x=>x));
  if(!filled.length)return{headers:[],rows:[],error:'This file is empty.'};
  // Some exports put a title or account summary above the header row. Use the
  // first row that names a date column and an amount column.
  let hi=filled.findIndex(v=>{
    const g=v.map(h=>csvGuess(h));
    return g.includes('date')&&(g.includes('amount')||g.includes('debit')||g.includes('credit'));
  });
  // No header row at all (CommBank's CSV starts straight with transactions):
  // name the columns from their contents so the first transaction isn't lost
  if(hi<0&&csvLooksLikeTransaction(filled[0])){
    const headers=csvHeadersFromValues(filled.slice(0,50));
    return{headers,rows:csvRowsToObjects(headers,filled),headerless:true};
  }
  if(hi<0)hi=0;
  if(filled.length-hi<2){
    return{headers:[],rows:[],error:'No transactions found. Kelda looks for a row of column names (such as Date, Description, Amount) followed by transactions. The file starts with: “'+filled[0].join(', ').slice(0,120)+'”'};
  }
  const headers=filled[hi];
  return{headers,rows:csvRowsToObjects(headers,filled.slice(hi+1))};
}

function csvRowsToObjects(headers,recs){
  return recs.map(v=>{
    const obj={};headers.forEach((h,j)=>{obj[h]=v[j]||'';});
    return obj;
  });
}

function csvIsDateCell(v){return !!(csvDate(v,'dmy')||csvDate(v,'mdy'));}
// Cents shown, or a sign: "12.50", "-5", "+995.00". Bare integers are more often
// account or reference numbers.
function csvIsMoneyCell(v){return /\.\d{2}\b|^[-+(]|[-)]$|(CR|DR)$/i.test(String(v||'').trim())&&!isNaN(csvDollar(v));}

// A row with a date and an amount: a transaction rather than column names
function csvLooksLikeTransaction(rec){
  return rec.some(csvIsDateCell)&&rec.some(v=>!csvIsDateCell(v)&&csvIsMoneyCell(v));
}

// Name the columns of a headerless file by what they hold, using names csvGuess
// already maps: the first date column is Date; one money column is Amount, two are
// Amount and Balance, three are Debit, Credit and Balance; the longest text is Description.
function csvHeadersFromValues(recs){
  const n=Math.max(...recs.map(r=>r.length));
  const kind=[],textLen=[];
  for(let j=0;j<n;j++){
    const vals=recs.map(r=>r[j]||'').filter(Boolean);
    textLen[j]=vals.reduce((s,v)=>s+v.length,0)/(vals.length||1);
    // Description text has letters; digit-only columns (account or reference numbers) stay unnamed
    kind[j]=!vals.length?'':vals.every(csvIsDateCell)?'date':vals.every(csvIsMoneyCell)?'money':vals.some(v=>/[a-z]/i.test(v))?'text':'';
  }
  const names=new Array(n).fill('');
  const dateCol=kind.indexOf('date');
  if(dateCol>=0)names[dateCol]='Date';
  const money=kind.map((k,j)=>k==='money'?j:-1).filter(j=>j>=0);
  const moneyNames=money.length===1?['Amount']:money.length===2?['Amount','Balance']:money.length===3?['Debit','Credit','Balance']:[];
  moneyNames.forEach((nm,i)=>{names[money[i]]=nm;});
  let best=-1;
  kind.forEach((k,j)=>{if(k==='text'&&(best<0||textLen[j]>textLen[best]))best=j;});
  if(best>=0)names[best]='Description';
  return names.map((nm,j)=>nm||'Column '+(j+1));
}

// Parse dollar string → number, or NaN. One parser for every import path:
// "$1,234.56", "(12.00)", "12.00-", "12.00 DR", "-1.234,56".
function csvDollar(s){
  const c=BalanceSync.parseCents(s);
  return c===null?NaN:c/100;
}

// A real calendar date as YYYY-MM-DD, or null (31/02 and month 14 are rejected)
function csvYmd(y,m,d){
  y=String(y);if(y.length===2)y='20'+y;
  const Y=+y,M=+m,D=+d;
  if(!(Y>=1900&&Y<=2100&&M>=1&&M<=12&&D>=1))return null;
  if(D>new Date(Date.UTC(Y,M,0)).getUTCDate())return null;
  return Y+'-'+String(M).padStart(2,'0')+'-'+String(D).padStart(2,'0');
}

// Which way round a file writes numeric dates. Any first number above 12 means
// day first; otherwise any second number above 12 means month first (Excel on a
// US-locale computer re-saves dates that way). Neither: day first, as in Australia.
function csvDateOrder(values){
  let dmy=false,mdy=false;
  values.forEach(v=>{
    const p=String(v||'').trim().match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
    if(!p)return;
    if(+p[1]>12)dmy=true;else if(+p[2]>12)mdy=true;
  });
  return mdy&&!dmy?'mdy':'dmy';
}

// csvDate with the current file's date order
function csvRowDate(s){return csvDate(s,_csvDateOrder);}

// Parse date string → YYYY-MM-DD, or null. order: 'dmy' (default) or 'mdy'.
function csvDate(s,order){
  if(!s)return null;
  s=String(s).trim();
  let p=s.match(/^(\d{4})[\-\/.](\d{1,2})[\-\/.](\d{1,2})$/);
  if(p)return csvYmd(p[1],p[2],p[3]);
  // Numbers: day first unless the file writes month first
  p=s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})$/);
  if(p)return order==='mdy'?csvYmd(p[3],p[1],p[2]):csvYmd(p[3],p[2],p[1]);
  // Month-name dates: "8 Oct 2026", "08-Oct-26", "Oct 8, 2026"
  const mon=m=>['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(m.slice(0,3).toLowerCase())+1;
  let mn=s.match(/^(\d{1,2})[ \-]([a-z]{3,9})\.?,?[ \-](\d{2}|\d{4})$/i),d,m,y;
  if(mn){[,d,m,y]=mn;}
  else if((mn=s.match(/^([a-z]{3,9})\.? (\d{1,2}),? (\d{4})$/i))){[,m,d,y]=mn;}
  if(mn)return mon(m)?csvYmd(y,mon(m),d):null;
  // The browser's parser reads almost anything ending in a number ("Coles 2" is
  // 1 Feb 2001), so only hand it ISO timestamps and text naming a month and a year
  // ("Thu Oct 08 2026", "2026-10-08T00:00:00")
  if(!/^\d{4}-\d{2}-\d{2}[T ]/.test(s)&&!(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.test(s)&&/\b(19|20)\d{2}\b/.test(s)))return null;
  // Anything else the browser can read. Use the local calendar date: toISOString()
  // is UTC, which is the previous day for midnight in Australia.
  const nd=new Date(s);
  if(!isNaN(nd))return`${nd.getFullYear()}-${String(nd.getMonth()+1).padStart(2,'0')}-${String(nd.getDate()).padStart(2,'0')}`;
  return null;
}

// Guess category from description
function csvCatGuess(desc, merchant){
  const s=(desc||'').toLowerCase()+' '+(merchant||'').toLowerCase();
  if(!s.trim())return{cat:'Other',subcat:''};
  // Map to LCATS categories
  if(/woolworths|coles|aldi|iga|foodland|harris farm|supermarket/.test(s))return{cat:'Food & Eating Out',subcat:'Groceries'};
  if(/restaurant|dining|the grill|la piazza/.test(s))return{cat:'Food & Eating Out',subcat:'Eating Out (Cafes, Restaurant Food)'};
  if(/cafe|coffee|starbucks|muffin break|hudsons/.test(s))return{cat:'Food & Eating Out',subcat:'Cafe and Lunches'};
  if(/uber eats|doordash|menulog|deliveroo/.test(s))return{cat:'Food & Eating Out',subcat:'Uber Eats and Delivery'};
  if(/mcdonald|kfc|hungry jacks|dominos|pizza|subway/.test(s))return{cat:'Food & Eating Out',subcat:'Eating Out (Cafes, Restaurant Food)'};
  if(/dan murphy|bws|liquorland|wine|bottle shop|bar/.test(s))return{cat:'Food & Eating Out',subcat:'Alcohol and Bars'};
  if(/uber(?! eats)|lyft|taxi|ola|didi/.test(s))return{cat:'Car & Transport',subcat:'Ubers and Taxis'};
  if(/fuel|petrol|bp |caltex|shell|ampol|7.eleven/.test(s))return{cat:'Car & Transport',subcat:'Petrol'};
  if(/parking|wilson|secure|care park/.test(s))return{cat:'Car & Transport',subcat:'Car Parking'};
  if(/train|metro|opal|myki|go card|bus |ferry|transit/.test(s))return{cat:'Car & Transport',subcat:'Public Transport'};
  if(/toll|linkt|etag|e-toll/.test(s))return{cat:'Car & Transport',subcat:'Tolls'};
  if(/netflix/.test(s))return{cat:'Entertainment',subcat:'Netflix'};
  if(/amazon prime/.test(s))return{cat:'Entertainment',subcat:'Amazon Prime'};
  if(/apple|itunes/.test(s))return{cat:'Entertainment',subcat:'Apple Subscriptions'};
  if(/spotify|disney|foxtel|stan /.test(s))return{cat:'Entertainment',subcat:'Other Entertainment'};
  if(/agl|origin energy|energyaustralia|electricity/.test(s))return{cat:'Home',subcat:'Power Bill'};
  if(/telstra|optus|vodafone|amaysim|mobile/.test(s))return{cat:'Insurance & Utilities',subcat:'Mobile Phone Bills'};
  if(/nbn|internet|aussie broadband|iinet|tpg/.test(s))return{cat:'Home',subcat:'Home Internet'};
  if(/power|energy|gas|water|utility/.test(s))return{cat:'Home',subcat:'Power Bill'};
  if(/doctor|gp |medical centre|bulk bill/.test(s))return{cat:'Health & Beauty',subcat:'Doctors, Health, Specialists'};
  if(/chemist|pharmacy|priceline|terry white/.test(s))return{cat:'Health & Beauty',subcat:'Pharmacy'};
  if(/dental|dentist/.test(s))return{cat:'Health & Beauty',subcat:'Doctors, Health, Specialists'};
  if(/gym|fitness|f45|crossfit|yoga|anytime fitness/.test(s))return{cat:'Fitness',subcat:'Gym'};
  if(/salary|payroll|paycheck|wages|pay run/.test(s))return{cat:'Salary',subcat:'Regular Pay'};
  if(/bonus/.test(s))return{cat:'Bonus',subcat:''};
  if(/interest/.test(s))return{cat:'Interest',subcat:'Savings Interest'};
  if(/amazon(?! prime)|ebay|shop|kmart|target|big w|myer|david jones/.test(s))return{cat:'Shopping',subcat:'Online Shopping'};
  if(/booking|airbnb|hotel|flight|qantas|jetstar|virgin australia/.test(s))return{cat:'Holidays & Travel',subcat:''};
  if(/vet|animal|dog|pet/.test(s))return{cat:'Pets',subcat:''};
  if(/childcare|kinder|daycare|school/.test(s))return{cat:'Children Expenses',subcat:'Childcare'};
  return{cat:'Other',subcat:''};
}

// ── PRESET (onboarding's first import) ───────────────────────
// Onboarding asks which account a file is from, then hands the file here. The preset
// holds that account, the page to open once the rows are saved, and the line to show.
// It applies only to the file it was set for, so a later import is unaffected.
let _csvPreset=null; // {account, file, page, done(count)->message}
function csvPreset(p){_csvPreset=p&&p.account?p:null;}
function csvPresetFor(){return _csvPreset&&_csvPreset.file===_csvFileName?_csvPreset:null;}
function csvPresetAccount(){const p=csvPresetFor();return p?p.account:'';}

// ── UI HELPERS ───────────────────────────────────────────────
function csvGoStep(n){
  [1,2,3].forEach(i=>{
    document.getElementById('csv-p'+i).classList.toggle('show',i===n);
    const sn=document.getElementById('csn'+i);
    const sl=document.getElementById('csl'+i);
    sn.className='csv-snum'+(i<n?' done':i===n?' active':'');
    sn.textContent=i<n?'✓':i;
    sl.className='csv-slbl'+(i===n?' active':'');
  });
  document.getElementById('csv-cancel-btn').style.display=n===1?'none':'';
}

// Step 2's "Positive amounts are spending" box, for credit card files
function csvSetPosSpend(on){
  const el=document.getElementById('csv-pos-spend');
  if(el)el.checked=on;
}
function csvPosIsSpend(){
  const el=document.getElementById('csv-pos-spend');
  return !!(el&&el.checked);
}

function csvReset(){
  _csvRaw=[];_csvHeaders=[];_csvParsed=[];_csvFileName='';
  _csvDateOrder='dmy';_csvSynthetic=false;
  if(typeof _bsCheck!=='undefined')_bsCheck=null;
  if(typeof pdfCancel==='function')pdfCancel();
  csvSetPosSpend(false);
  csvShowError('');csvSetNote('');
  document.getElementById('csv-file-input').value='';
  const bw=document.getElementById('csv-bal-acct-wrap');if(bw)bw.hidden=true;
  const bs=document.getElementById('csv-bal-acct');if(bs)bs.value='';
  csvGoStep(1);
}

// Step 1's error box. Longer than a toast can hold, and it stays until the next file.
function csvShowError(msg){
  const el=document.getElementById('csv-err');
  if(!el){if(msg)toast('⚠️ '+msg);return;}
  el.textContent=msg||'';
  el.hidden=!msg;
}

// Step 2's note about where the columns came from (PDF, no header row, saved mapping)
function csvSetNote(msg){
  const el=document.getElementById('csv-src-note');
  if(!el)return;
  el.textContent=msg||'';
  el.hidden=!msg;
}

// ── CSV wizard host management ───────────────────────────────
// One wizard (#csv-wizard) is shared between the Upload Transactions page
// (#csv-mount, its default home) and the pop-up modal (#csv-modal-box).
// Relocating the node avoids duplicate element IDs.
function csvMountOnPage(){
  var w = document.getElementById('csv-wizard');
  var mount = document.getElementById('csv-mount');
  if (w && mount && w.parentNode !== mount) mount.appendChild(w);
}
function openCsvModal(){
  var w = document.getElementById('csv-wizard');
  var box = document.getElementById('csv-modal-box');
  if (w && box && w.parentNode !== box) box.appendChild(w);
  csvReset();
  var m = document.getElementById('csv-modal');
  if (m) m.classList.add('open');
}
function closeCsvModal(){
  var m = document.getElementById('csv-modal');
  if (m) m.classList.remove('open');
  csvMountOnPage();
}

// ── DRAG & DROP ──────────────────────────────────────────────
function csvDragOver(e){e.preventDefault();document.getElementById('csv-drop').classList.add('drag-over');}
function csvDragLeave(e){document.getElementById('csv-drop').classList.remove('drag-over');}
function csvDrop(e){
  e.preventDefault();document.getElementById('csv-drop').classList.remove('drag-over');
  const f=e.dataTransfer.files[0];if(f)csvProcess(f);
}
function csvFileChosen(e){if(e.target.files[0])csvProcess(e.target.files[0]);}

function csvProcess(file){
  const name=file.name||'';
  csvShowError('');
  // A PDF still being read would otherwise replace this file's columns when it finishes
  if(typeof pdfCancel==='function')pdfCancel();
  if(/\.pdf$/i.test(name)||file.type==='application/pdf'){
    if(typeof pdfImportFile==='function')pdfImportFile(file);
    else csvShowError('PDF statements can’t be read in this browser. Download a CSV from your bank instead.');
    return;
  }
  if(/\.(xlsx|xlsm|xls|numbers|ods)$/i.test(name)){
    csvShowError('That’s a spreadsheet file, not a CSV. Save it as CSV first: in Excel choose File › Save As › CSV UTF-8; in Numbers choose File › Export To › CSV; in Google Sheets choose File › Download › Comma-separated values. Then upload the .csv file.');
    return;
  }
  if(!/\.(csv|txt)$/i.test(name)){
    csvShowError('Kelda reads CSV files and PDF statements. “'+name+'” is neither. Download a CSV or PDF statement from your bank’s website or app.');
    return;
  }
  const r=new FileReader();
  r.onload=e=>{
    const parsed=csvParse(e.target.result);
    if(parsed.error){csvShowError(parsed.error);return;}
    csvLoadTable(parsed,name,{
      synthetic:!!parsed.headerless,
      note:parsed.headerless?'This file has no row of column names, so Kelda named the columns from what they hold. Check them below.':''
    });
  };
  r.readAsText(file);
}

// Load a parsed table ({headers, rows}) into step 2. CSV files and PDF statements
// both arrive here. opts.synthetic: the headers were made up by Kelda; opts.note:
// what step 2 should say about where the columns came from.
function csvLoadTable(parsed,fileName,opts){
  opts=opts||{};
  const{headers,rows}=parsed;
  if(!headers.length||!rows.length){csvShowError('No transactions found in this file.');return false;}
  _csvHeaders=headers;_csvRaw=rows;_csvFileName=fileName||'';
  _csvSynthetic=!!opts.synthetic;
  const amex=csvIsAmex(headers);
  const saved=_csvSynthetic?null:csvSavedMapping(headers);
  csvSetPosSpend(saved?!!saved.posSpend:amex);
  csvBuildMapTable(amex,saved);
  const pre=csvPresetFor();
  const toAcct=pre?'These transactions go to '+(typeof getAccountName==='function'?getAccountName(pre.account):pre.account)+'.':'';
  csvSetNote([opts.note||(saved?'Using the columns you chose last time for a file like this. Change any that are wrong.':''),toAcct].filter(Boolean).join(' '));
  csvGoStep(2);
  if(amex&&!saved)toast('American Express file: “Positive amounts are spending” is ticked');
  return true;
}

// ── SAVED MAPPINGS ───────────────────────────────────────────
// The columns a user confirms are remembered per header row, so the next file
// from the same bank opens with them already chosen. { signature: {map, posSpend, at} }
const CSV_MAPS_MAX=20;
function csvMapSignature(headers){return headers.map(h=>String(h).trim().toLowerCase()).join('|');}
function csvSavedMapping(headers){
  const all=load(K.csvMaps)||{};
  return all[csvMapSignature(headers)]||null;
}
function csvRememberMapping(colMap,posSpend){
  if(_csvSynthetic)return;
  const all=load(K.csvMaps)||{};
  all[csvMapSignature(_csvHeaders)]={map:colMap,posSpend:!!posSpend,at:Date.now()};
  // Keep the most recent few
  Object.keys(all).sort((a,b)=>(all[b].at||0)-(all[a].at||0)).slice(CSV_MAPS_MAX).forEach(k=>{delete all[k];});
  save(K.csvMaps,all);
}

// ── MAPPING TABLE ────────────────────────────────────────────
function csvBuildMapTable(amex,saved){
  const tbody=document.getElementById('csv-map-body');
  const html=[];
  // First matching column wins, so "Date Processed" or "Reference" can't
  // replace an earlier "Date" or "Description" when the preview reads the map
  const taken=new Set();
  _csvHeaders.forEach(h=>{
    const samples=_csvRaw.slice(0,3).map(r=>r[h]).filter(Boolean).join(', ');
    let guess=saved?(saved.map[h]||''):csvGuess(h,amex);
    if(taken.has(guess))guess='';
    if(guess)taken.add(guess);
    const opts=CSV_FIELDS.map(o=>'<option value="'+o.v+'"'+(o.v===guess?' selected':'')+'>'+o.l+'</option>').join('');
    html.push('<tr>'
      +'<td class="up-map-col">'+esc(h)+'</td>'
      +'<td class="up-map-sample">'+(samples?esc(samples):'(empty)')+'</td>'
      +'<td><select data-col="'+esc(h)+'" class="up-map-sel" onchange="csvBalToggle()">'+opts+'</select></td>'
      +'</tr>');
  });
  tbody.innerHTML=html.join('');
  if(typeof csvBalToggle==='function')csvBalToggle();
}

// ── PREVIEW ──────────────────────────────────────────────────
// The file's account column, as a Bank Accounts id (ACCOUNTS) when its text matches an
// account's name or id, ignoring case. Before, the text was saved as it was, so
// Transactions couldn't show the account. Text that matches none is kept as written.
function csvAccountFor(v){
  const txt=String(v||'').trim();
  if(!txt)return '';
  const low=txt.toLowerCase();
  const list=(typeof ACCOUNTS!=='undefined'&&ACCOUNTS)||[];
  const hit=list.find(a=>String(a.name||'').trim().toLowerCase()===low)||list.find(a=>String(a.id||'').toLowerCase()===low);
  return hit?hit.id:txt;
}
function csvPreview(){
  // Collect mapping
  const map={},colMap={};
  document.querySelectorAll('#csv-map-body select').forEach(sel=>{if(sel.value){map[sel.value]=sel.dataset.col;colMap[sel.dataset.col]=sel.value;}});
  if(!map.date){toast('⚠️ Please map a Date column');return;}
  if(!map.amount&&!map.debit&&!map.credit){toast('⚠️ Please map an Amount, Debit or Credit column');return;}
  csvRememberMapping(colMap,csvPosIsSpend());

  // Only a single Amount column is flipped; Debit/Credit columns carry their own direction
  const flip=!!map.amount&&csvPosIsSpend();
  _csvDateOrder=csvDateOrder(_csvRaw.map(row=>row[map.date]));
  if(_csvDateOrder==='mdy')toast('Dates in this file are month first (e.g. 3/14/2026), so they’re read that way');
  _csvParsed=_csvRaw.map((row,idx)=>{
    const r={_idx:idx,_err:null,_dup:false};

    // Date
    r.date=csvRowDate(row[map.date]);
    if(!r.date)r._err='Invalid date';

    // Amount
    let amt=NaN;
    if(map.amount){amt=csvDollar(row[map.amount]);if(flip)amt=-amt;}
    else{
      const d=csvDollar(row[map.debit]||'0');
      const c=csvDollar(row[map.credit]||'0');
      amt=(isNaN(c)?0:c)-(isNaN(d)?0:Math.abs(d));
    }
    // Balance files: read the amount the way the balance check does (CR/DR suffixes),
    // so imported rows carry the same sign the running balance proves
    if(map.balance&&typeof BalanceSync!=='undefined'){
      const bc=BalanceSync.buildRows([row],map,csvRowDate,{posSpend:flip})[0].amountCents;
      if(bc!==null)amt=bc/100;
    }
    if(isNaN(amt)){r._err=r._err||'Invalid amount';amt=0;}

    // Type
    if(map.type){
      const tv=(row[map.type]||'').toLowerCase();
      r.type=/credit|income|deposit/.test(tv)?'income':'expense';
    }else{r.type=amt>=0?'income':'expense';}
    r.amount=Math.abs(amt);

    // Merchant name
    r.name=map.name?(row[map.name]||'').trim():'';
    // Account
    r.account=map.account?csvAccountFor(row[map.account]):'';
    // Description / Notes
    r.description=map.desc?(row[map.desc]||'').trim():'';
    // Category and subcategory — use AutoCat if available, fall back to legacy guesser
    var _acResult = (typeof AutoCat !== 'undefined')
      ? AutoCat.categorise(r.name, r.description, r.amount, r.type)
      : null;
    var csvGuessed = _acResult
      ? { cat: (function(){ var c=LCATS.find(function(x){return x.id===_acResult.catId;}); return c?c.name:'Other'; })(), subcat: _acResult.subcat||'' }
      : csvCatGuess(r.description, r.name);
    if(map.cat){
      const cv=(row[map.cat]||'').trim();
      // Try to match against LCATS names
      const matchedCat=LCATS.find(function(c){return c.name.toLowerCase()===cv.toLowerCase();});
      r.category=matchedCat?matchedCat.name:(cv||csvGuessed.cat);
      r.catId=matchedCat?matchedCat.id:catIdFor(r.category);
    }else{
      r.category=csvGuessed.cat;
      r.catId=_acResult?_acResult.catId:catIdFor(r.category);
    }
    // Subcategory — explicit mapping takes priority, then guessed
    if(map.subcat){
      r.subcat=(row[map.subcat]||'').trim()||csvGuessed.subcat;
    }else{
      r.subcat=csvGuessed.subcat;
    }
    if(!r.category)r.category='Other';

    // Duplicate check
    r._dup = (typeof AutoCat !== 'undefined')
      ? AutoCat.isDuplicate(r.date, r.amount, r.name, TX, r.description)
      : TX.some(t=>t.date===r.date&&Math.abs(Number(t.amount)-r.amount)<0.01&&(t.description||'').toLowerCase()===(r.description||'').toLowerCase());

    return r;
  });

  // Balance sync runs after dedupe, so already-imported rows can't create a false gap
  if(typeof bsPrepare==='function'&&!bsPrepare(map,_csvFileName))return;
  csvRefreshPreview();
  csvGoStep(3);
  if(typeof bsRenderPanel==='function')bsRenderPanel();
}

function csvRefreshPreview(){
  const skip=document.getElementById('csv-skip-dupes')?.checked;
  const tbody=document.getElementById('csv-prev-body');
  // Build the rows as one string: appending with innerHTML+= re-parses the whole
  // table per row, which is quadratic and runs iOS Safari out of memory on a
  // typical bank export (~1,000+ rows).
  const html=[];
  let total=0,dupes=0,errs=0,willImport=0;

  _csvParsed.forEach(r=>{
    total++;
    const isErr=!!r._err||r.amount===0;
    const isDup=r._dup;
    if(isDup)dupes++;if(isErr)errs++;
    const skipped=(isDup&&skip)||isErr;
    if(!skipped)willImport++;

    let status=isErr?'<span class="tag-err">'+ICON('alert-triangle')+' '+esc(r._err||'Zero amount')+'</span>':
      isDup?`<span class="tag-dup">Duplicate</span>`:`<span class="tag-ok">${ICON('check')} Ready</span>`;

    const cls=isErr?'row-err':isDup?'row-dup':'';
    const subcatBadge=r.subcat?'<span class="up-subcat">'+esc(r.subcat)+'</span>':'—';
    html.push('<tr class="'+cls+(skipped?' row-skip':'') + '">'
      +'<td>'+esc(r.date||'—')+'</td>'
      +'<td><span class="badge '+(r.type==='income'?'b-income':'b-expense')+'">'+r.type+'</span></td>'
      +'<td class="up-td-name">'+(r.name?esc(r.name):'—')+'</td>'
      +'<td class="up-td-cat">'+(r.category?esc(r.category):'—')+'</td>'
      +'<td>'+subcatBadge+'</td>'
      +'<td class="up-td-desc">'+(r.description?esc(r.description):'—')+'</td>'
      +'<td class="up-td-amt '+(r.type==='income'?'tone-green':'tone-pink')+'">'+  (r.type==='income'?'+':'-')+fmt(r.amount)+'</td>'
      +'<td>'+status+'</td>'
      +'</tr>');
  });
  tbody.innerHTML=html.join('');

  document.getElementById('csv-imp-stats').innerHTML=`
    <div class="imp-stat imp-stat--total"><div class="isn">${total}</div><div class="isl">Total rows</div></div>
    <div class="imp-stat imp-stat--ok"><div class="isn tone-green">${willImport}</div><div class="isl">Will import</div></div>
    <div class="imp-stat imp-stat--dup"><div class="isn tone-amber">${dupes}</div><div class="isl">Duplicates</div></div>
    <div class="imp-stat imp-stat--err"><div class="isn tone-danger">${errs}</div><div class="isl">Errors</div></div>`;
}

// ── CONFIRM IMPORT ───────────────────────────────────────────
function csvConfirmImport(){
  var count;
  try { count = csvCommitRows(); }
  catch(e) { toast('⚠️ Import not saved. This browser’s storage for Kelda may be full, so nothing was added. Back up, then try again', 6000); return; }
  csvFinishImport(count);
}

// Adds the previewed rows to TX and saves. opts.account (an ACCOUNTS id) overrides the
// file's account column and opts.batch tags each row; both are set by balance sync only.
function csvCommitRows(opts){
  const skip=document.getElementById('csv-skip-dupes')?.checked;
  const presetAcct=csvPresetAccount();   // the account onboarding was told this file is from
  let count=0;
  const before=TX.length;
  _csvParsed.forEach(r=>{
    if(r._err||r.amount===0)return;
    if(r._dup&&skip)return;
    var catObj=LCATS.find(function(c){return c.name===r.category;});
    var t={id:Date.now()+Math.random(),date:r.date,type:r.type,
      category:r.category,catId:r.catId||(catObj?catObj.id:'other'),
      subcat:r.subcat||'',name:r.name||'',account:(opts&&opts.account)||presetAcct||r.account||'',
      description:r.description||'',amount:r.amount,person:activeProfile,_imported:true};
    if(opts&&opts.batch)t._batch=opts.batch;
    TX.unshift(t);
    count++;
  });
  // If the write doesn't land, take the rows back out so the screen matches what's saved.
  // Before, a plain import said "Imported" even when nothing was saved. Balance sync
  // also rolls back its own writes when this throws.
  if(!saveChecked(K.tx,TX)){TX.splice(0,TX.length-before);throw new Error('Could not save transactions');}
  // Record the CSV-import timestamp (after auto-categorisation, which runs at
  // parse time) for the data-health insight cards.
  try { save(K.lastCsvImport, today()); } catch(e) {}
  // And one entry in the import history, per account, with the dates the file covers
  try {
    if (count > 0 && typeof kcRecordImport === 'function') {
      var added = TX.slice(0, TX.length - before), byAcct = {};
      added.forEach(function(t){ var a = t.account || ''; var e = byAcct[a] || (byAcct[a] = { from: t.date, to: t.date, count: 0 });
        if (t.date < e.from) e.from = t.date; if (t.date > e.to) e.to = t.date; e.count++; });
      Object.keys(byAcct).forEach(function(a){ kcRecordImport({ account: a, from: byAcct[a].from, to: byAcct[a].to, count: byAcct[a].count, source: opts ? 'bank file with balances' : 'file' }); });
    }
  } catch(e) { console.warn('import log', e); }
  return count;
}

function csvFinishImport(count){
  const pre=csvPresetFor();   // before csvReset forgets the file name
  _csvPreset=null;
  csvReset();
  renderTx();renderDashboard();
  closeCsvModal();
  if (typeof go === 'function') go(pre&&pre.page||'transactions'); // show the imported rows (Home after onboarding)
  let msg=null;
  if(pre&&typeof pre.done==='function'){try{msg=pre.done(count);}catch(e){msg=null;}}
  toast(msg||`✅ Imported ${count} transaction${count!==1?'s':''}!`);
  if (count > 0 && typeof kfBackupNudge === 'function') setTimeout(kfBackupNudge, 2600);
  // Auto re-categorise every transaction against the current rules/engine so the
  // newly imported rows pick up any learned rules that parse-time didn't apply.
  if (count > 0 && typeof AutoCat !== 'undefined' && AutoCat.reprocess) {
    AutoCat.reprocess(null, function(changed) {
      renderTx(); if (typeof renderDashboard === 'function') renderDashboard();
      if (changed > 0) toast('🤖 ' + changed + ' transaction' + (changed !== 1 ? 's' : '') + ' re-categorised');
    });
  }
}

// ── TEMPLATE DOWNLOAD ────────────────────────────────────────
// For typing transactions in by hand. Bank files don't need it: they import as they are.
// Same shape as a bank export: day-first dates, one signed Amount (negative = spending),
// no Type column. Category and Subcategory are optional; blank ones are auto-filled.
// Category names come from the user's own categories so they always match.
function csvTemplateRows(){
  const cat=(id,fallback)=>{const c=(typeof LCATS!=='undefined'?LCATS:[]).find(x=>x.id===id);return c?c.name:fallback;};
  return[
    ['Date','Merchant','Description','Amount','Category','Subcategory'],
    ['14/03/2026','Woolworths','Weekly shop','-127.50',cat('food_eating_out','Food & Eating Out'),'Groceries'],
    ['15/03/2026','Employer Pty Ltd','Salary','3200.00',cat('salary','Salary'),'Regular Pay'],
    ['16/03/2026','AGL','Electricity','-180.00','',''],
    ['18/03/2026','Netflix','Subscription','-18.99','',''],
    ['21/03/2026','Ampol','Fuel','-90.00',cat('car_transport','Car & Transport'),'Petrol'],
  ];
}
function csvCell(v){v=String(v);return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;}
function csvDownloadTemplate(){
  const rows=csvTemplateRows();
  const blob=new Blob([rows.map(r=>r.map(csvCell).join(',')).join('\n')],{type:'text/csv'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);
  a.download='kelda-finance-template.csv';a.click();
  toast('📄 Template downloaded!');
}




// ══════════════════════════════════════════════════════════════
// EXPORT / IMPORT DATA
// ══════════════════════════════════════════════════════════════

function renderExportPage() {
  renderExportSectionList();
  renderExportDataSummary();
}

// ── Helper: trigger file download ────────────────────────────
function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 300);
}

// ── Filename helper ───────────────────────────────────────────
function exportFilename(prefix, ext) {
  const d = new Date().toISOString().slice(0, 10);
  return 'kelda-finance-' + prefix + '-' + d + '.' + ext;
}

// ── Backup scope ──────────────────────────────────────────────
// A full backup captures EVERY key the app owns (see appKeys() in storage.js),
// including the Investment Property module's data and the Borrowing Power
// scenario, so new features are included without editing a list. Skipped: state
// that belongs to this device/session and must not travel with a backup.
const BACKUP_SKIP   = ['cff_cat_version', 'cff_app_version', 'kf_pin_lock_until', 'kf_restore_toast'];
// Never removed by a restore, so restoring can't send an existing user back through setup.
const BACKUP_KEEP   = ['kelda_wizard_complete', 'kf_onboarding_complete'];
// v2 backups held these as top-level fields. v3 still writes them there (not in
// `storage`) so an older build can read a newer backup.
const BACKUP_LEGACY = {
  transactions: K.tx, budgets: K.budgets, goals: K.goals, bills: K.bills,
  billAliases: K.billAliases, billsDismissed: K.billsDismissed, mortgage: K.mortgage,
  cashTracker: K.ct, cashConfig: K.ctcfg, insurance: K.ins, super: K.superdata, pins: K.pins,
};

function isBackupKey(k) {
  return isAppKey(k) && BACKUP_SKIP.indexOf(k) === -1;
}
// Backed-up keys other than the legacy top-level ones.
function backupStorageKeys() {
  const legacy = Object.values(BACKUP_LEGACY);
  return appKeys().filter(k => isBackupKey(k) && legacy.indexOf(k) === -1).sort();
}

// ── 1. FULL JSON BACKUP ───────────────────────────────────────
function buildFullBackup() {
  const payload = {
    _app:      getAppName(),
    _version:  3,
    _exported: new Date().toISOString(),
    transactions: TX,
    budgets:      BUDGETS,
    goals:        GOALS,
    bills:        BILLS,
    billAliases:  BILL_ALIASES,
    billsDismissed: BILLS_DISMISSED,
    mortgage:     MORTGAGE,
    cashTracker:  CT,
    cashConfig:   CTCFG,
    insurance:    INS,
    super:        SUPER,
    pins:         PINS,
    storage:      {},   // every other key, as its raw stored string
  };
  backupStorageKeys().forEach(k => {
    const v = localStorage.getItem(k);
    if (v !== null) payload.storage[k] = v;
  });
  return payload;
}

// After an import, suggest a backup when the last one is more than a week old, or never.
// The offer waits for the import toast, and shows once per session.
var _kfNudged = false;
function kfBackupNudge() {
  if (_kfNudged || typeof showUndoToast !== 'function') return;
  var last = load(K.lastFullBackup);
  var days = last ? Math.floor((new Date(today() + 'T00:00:00') - new Date(last + 'T00:00:00')) / 86400000) : null;
  if (days !== null && days < 7) return;
  _kfNudged = true;
  showUndoToast(days === null ? 'You haven’t backed up Kelda yet' : 'Last backup was ' + days + ' days ago', 10000, exportFullBackup);
  var b = document.querySelector && document.querySelector('#undo-toast .undo-toast-btn');
  if (b) b.textContent = 'Back up';
}

// ── Password-protected backups ───────────────────────────────
// A backup file is the one copy of Kelda's data that leaves the device, so it can be
// locked with a password. The file is AES-GCM encrypted with a key made from the
// password by PBKDF2 (SHA-256, 600,000 rounds, random salt). Kelda never stores the
// password, so a forgotten one can't be recovered, and the file can't be opened.
// Plain (older) backups still restore as before.
var KF_BACKUP_FORMAT = 'kelda-protected-backup';
var KF_BACKUP_ITER = 600000;
var KF_BACKUP_MIN_PW = 8;

function kfB64(buf) {
  var b = new Uint8Array(buf), s = '';
  for (var i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}
function kfUnb64(str) {
  var s = atob(String(str || '')), b = new Uint8Array(s.length);
  for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}
function kfCryptoReady() {
  return typeof crypto !== 'undefined' && crypto && crypto.subtle && typeof crypto.getRandomValues === 'function';
}
function kfBackupKey(password, salt, iterations) {
  return crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
    .then(function(base) {
      return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: iterations },
        base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
}
function kfIsProtectedBackup(d) {
  return !!d && typeof d === 'object' && d._format === KF_BACKUP_FORMAT;
}
// payload → the protected file's object. Only the format, date and crypto settings are
// left readable; the household's name and every figure are inside the encrypted part.
function kfEncryptBackup(payload, password) {
  var salt = crypto.getRandomValues(new Uint8Array(16));
  var iv = crypto.getRandomValues(new Uint8Array(12));
  var plain = new TextEncoder().encode(JSON.stringify(payload));
  return kfBackupKey(password, salt, KF_BACKUP_ITER).then(function(key) {
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, plain);
  }).then(function(ct) {
    return {
      _format: KF_BACKUP_FORMAT, _formatVersion: 1,
      _exported: payload && payload._exported || new Date().toISOString(),
      kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: KF_BACKUP_ITER, salt: kfB64(salt) },
      cipher: { name: 'AES-GCM', iv: kfB64(iv) },
      data: kfB64(ct),
    };
  });
}
// The protected file's object → the backup payload. Rejects with code 'wrong-password'
// when the password doesn't open it (AES-GCM also catches a damaged file).
function kfDecryptBackup(env, password) {
  if (!kfIsProtectedBackup(env) || !env.kdf || !env.cipher || !env.data) return Promise.reject(new Error('Not a Kelda protected backup'));
  var iter = Number(env.kdf.iterations);
  if (!(iter >= 100000 && iter <= 10000000)) return Promise.reject(new Error('This backup uses settings Kelda doesn’t recognise'));
  return kfBackupKey(password, kfUnb64(env.kdf.salt), iter).then(function(key) {
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: kfUnb64(env.cipher.iv) }, key, kfUnb64(env.data));
  }).then(function(plain) {
    return JSON.parse(new TextDecoder().decode(plain));
  }, function() {
    var e = new Error('That password doesn’t open this backup'); e.code = 'wrong-password'; throw e;
  });
}

// A small sheet, built on demand, for the export and restore password prompts.
function kfBackupSheet(html) {
  var old = document.getElementById('kf-backup-sheet');
  if (old) { try { old.close(); } catch (e) {} old.remove(); }
  var d = document.createElement('dialog');
  d.id = 'kf-backup-sheet';
  d.className = 'c-sheet calm';
  d.setAttribute('aria-labelledby', 'kf-bk-title');
  d.innerHTML = '<div class="c-sheet-in">' + html + '</div>';
  d.addEventListener('close', function() { setTimeout(function() { d.remove(); }, 0); });
  document.body.appendChild(d);
  if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  return d;
}
function kfBackupSheetClose() {
  var d = document.getElementById('kf-backup-sheet');
  if (d) { try { d.close(); } catch (e) { d.remove(); } }
}

function kfDownloadBackup(obj, protectedFile) {
  downloadFile(JSON.stringify(obj, null, 2), exportFilename(protectedFile ? 'backup-protected' : 'backup', 'json'), 'application/json');
  // Record the full-backup timestamp for the data-health insight cards.
  try { save(K.lastFullBackup, today()); } catch(e) {}
  toast(protectedFile ? '✅ Password-protected backup downloaded' : '✅ Full backup downloaded!');
  // Settings shows when the last backup was made, so redraw it if it's on screen.
  var sp = document.getElementById && document.getElementById('page-settings');
  if (sp && sp.classList && sp.classList.contains('active') && typeof renderSettings === 'function') renderSettings();
}

// Every "Back up" button comes here: it asks whether to protect the file first.
function exportFullBackup() {
  if (!kfCryptoReady() || typeof document === 'undefined' || !document.createElement) {
    kfDownloadBackup(buildFullBackup(), false);
    return;
  }
  kfBackupSheet(
    '<div class="c-sheet-hd"><h2 id="kf-bk-title">Back up Kelda</h2>'
    + '<button class="c-link" type="button" onclick="kfBackupSheetClose()">Cancel</button></div>'
    + '<p>A backup holds all your figures. A password keeps the file private if it ends up in email, cloud storage or someone else’s hands.</p>'
    + '<div class="c-field"><label for="kf-bk-pw">Backup password</label>'
    + '<input id="kf-bk-pw" type="password" autocomplete="new-password" minlength="' + KF_BACKUP_MIN_PW + '"></div>'
    + '<div class="c-field"><label for="kf-bk-pw2">Type it again</label>'
    + '<input id="kf-bk-pw2" type="password" autocomplete="new-password"></div>'
    + '<p class="tone-amber"><strong>If you forget this password, the backup can’t be opened.</strong> Kelda doesn’t keep it and can’t recover it. Store it somewhere safe, like a password manager. It’s separate from your PIN.</p>'
    + '<p id="kf-bk-msg" role="status"></p>'
    + '<div class="c-actions"><button class="btn btn-primary" type="button" id="kf-bk-go" onclick="kfExportProtected()">Download protected backup</button>'
    + '<button class="btn btn-ghost" type="button" onclick="kfExportPlain()">Download without a password</button></div>'
  );
  var f = document.getElementById('kf-bk-pw'); if (f) f.focus();
}
function kfExportPlain() {
  kfBackupSheetClose();
  kfDownloadBackup(buildFullBackup(), false);
}
function kfExportProtected() {
  var pw = (document.getElementById('kf-bk-pw') || {}).value || '';
  var pw2 = (document.getElementById('kf-bk-pw2') || {}).value || '';
  var msg = document.getElementById('kf-bk-msg');
  var say = function(t) { if (msg) msg.textContent = t; };
  if (pw.length < KF_BACKUP_MIN_PW) { say('Use at least ' + KF_BACKUP_MIN_PW + ' characters. A short phrase is easy to remember and hard to guess.'); return; }
  if (pw !== pw2) { say('The two passwords don’t match.'); return; }
  var btn = document.getElementById('kf-bk-go'); if (btn) btn.disabled = true;
  say('Protecting your backup…');
  kfEncryptBackup(buildFullBackup(), pw).then(function(env) {
    kfBackupSheetClose();
    kfDownloadBackup(env, true);
  }, function(err) {
    if (btn) btn.disabled = false;
    say('Kelda couldn’t protect the backup: ' + (err && err.message || 'unknown error'));
  });
}

// Restore: ask for the password of a protected backup. onOk(payload) gets the
// decrypted backup; the sheet stays open on a wrong password so they can try again.
function kfAskBackupPassword(env, onOk, onCancel) {
  if (!kfCryptoReady()) { onCancel && onCancel('This browser can’t open password-protected backups.'); return; }
  var when = env._exported ? new Date(env._exported).toLocaleString('en-AU') : '';
  kfBackupSheet(
    '<div class="c-sheet-hd"><h2 id="kf-bk-title">Open protected backup</h2>'
    + '<button class="c-link" type="button" id="kf-bk-cancel">Cancel</button></div>'
    + '<p>This backup' + (when ? ' from ' + esc(when) : '') + ' is locked with a password. Type the password you chose when you made it.</p>'
    + '<div class="c-field"><label for="kf-bk-open">Backup password</label>'
    + '<input id="kf-bk-open" type="password" autocomplete="current-password"></div>'
    + '<p id="kf-bk-msg" role="status"></p>'
    + '<div class="c-actions"><button class="btn btn-primary" type="button" id="kf-bk-go">Open backup</button></div>'
  );
  var cancelled = true;
  var d = document.getElementById('kf-backup-sheet');
  var go = document.getElementById('kf-bk-go'), input = document.getElementById('kf-bk-open'), msg = document.getElementById('kf-bk-msg');
  var tries = 0;
  function attempt() {
    var pw = input.value;
    if (!pw) { msg.textContent = 'Type the backup password.'; return; }
    go.disabled = true; msg.textContent = 'Opening…';
    kfDecryptBackup(env, pw).then(function(payload) {
      cancelled = false; kfBackupSheetClose(); onOk(payload);
    }, function(err) {
      go.disabled = false; tries++;
      msg.textContent = err && err.code === 'wrong-password'
        ? 'That password doesn’t open this backup.' + (tries >= 3 ? ' Kelda can’t recover a forgotten backup password, so only the person who made the file can open it.' : '')
        : (err && err.message || 'Kelda couldn’t open this backup.');
      input.select();
    });
  }
  go.onclick = attempt;
  input.addEventListener('keydown', function(e) { if (e.key === 'Enter') attempt(); });
  document.getElementById('kf-bk-cancel').onclick = function() { kfBackupSheetClose(); };
  d.addEventListener('close', function() { if (cancelled && onCancel) onCancel('Restore cancelled.'); });
  input.focus();
}

// ── 2. RESTORE FROM JSON BACKUP ──────────────────────────────
// Writes a backup into storage. The caller reloads the app afterwards so every
// page (and the embedded Investment Property module) starts from the restored
// data rather than half-updated in-memory state.
function applyBackup(d) {
  Object.keys(BACKUP_LEGACY).forEach(field => {
    if (d[field]) save(BACKUP_LEGACY[field], d[field]);
  });
  if (!d.storage || typeof d.storage !== 'object') return;   // v2: legacy fields only
  // v3 is a complete snapshot: drop app keys the backup doesn't have, so data
  // added since it was taken (say, a new investment property) doesn't linger.
  backupStorageKeys().forEach(k => {
    if (BACKUP_KEEP.indexOf(k) === -1 && !Object.prototype.hasOwnProperty.call(d.storage, k)) {
      localStorage.removeItem(k);
    }
  });
  const legacy = Object.values(BACKUP_LEGACY);
  Object.keys(d.storage).forEach(k => {
    if (!isBackupKey(k) || legacy.indexOf(k) !== -1) return;
    const v = d.storage[k];
    localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  });
}

// Read a backup file, confirm, write it and reload. `report(text, isError)` shows
// progress where the restore was started. Used by the Export page and by the
// welcome screen's "Restore from backup" link (setupDone: true), where restoring
// replaces setting up — so the setup-complete flags are set even if an older
// backup doesn't carry them.
function restoreBackupFile(file, report, opts) {
  opts = opts || {};
  report('Reading file…', false);
  const reader = new FileReader();
  reader.onload = e => {
    let d;
    try {
      d = JSON.parse(e.target.result);
      if (!kfIsProtectedBackup(d) && (!d._version || !d._app)) throw new Error('Not a valid backup file');
    } catch (err) {
      report('Invalid file: ' + err.message, true);
      return;
    }
    if (kfIsProtectedBackup(d)) {
      report('This backup is password-protected.', false);
      kfAskBackupPassword(d, function(payload) {
        if (!payload || !payload._version || !payload._app) { report('Invalid file: Not a valid backup file', true); return; }
        kfRestoreParsed(payload, report, opts);
      }, function(why) { report(why, false); });
      return;
    }
    kfRestoreParsed(d, report, opts);
  };
  reader.onerror = () => report('Could not read that file.', true);
  reader.readAsText(file);
}

// The confirm, write and reload half of a restore, once the backup is readable.
function kfRestoreParsed(d, report, opts) {
  opts = opts || {};
  const question = opts.setupDone
    ? 'Restore this backup?\n\nAnything already set up on this device will be replaced.'
    : '⚠️ This will REPLACE all your current data with the backup.\n\nAre you sure?';
  if (!confirm(question)) {
    report('Restore cancelled.', false);
    return;
  }

  const exportedDate = d._exported ? new Date(d._exported).toLocaleString('en-AU') : 'unknown date';
  let msg = '✅ Restored backup from ' + exportedDate;
  try {
    applyBackup(d);
    if (opts.setupDone) {
      localStorage.setItem('kf_onboarding_complete', 'true');
      localStorage.setItem('kelda_wizard_complete', 'true');
    }
  } catch (err) { msg = '⚠️ Restore incomplete: ' + err.message; }   // e.g. storage full
  // Reload even after a partial restore, so nothing stale in memory is saved over it.
  try { localStorage.setItem('kf_restore_toast', msg); } catch(e) {}
  report('Restored — reloading…', false);
  location.reload();
}

function restoreBackup(event) {
  const file = event.target.files[0];
  event.target.value = '';   // lets the same file be picked again
  if (!file) return;
  const statusEl = document.getElementById('restore-status');
  restoreBackupFile(file, (text, isError) => {
    statusEl.innerHTML = isError
      ? '<span class="tone-danger">' + ICON('x') + ' ' + esc(text) + '</span>'
      : esc(text);
  });
}

// ── 3. TRANSACTIONS CSV ───────────────────────────────────────
function exportTransactionsCSV() {
  if (!TX.length) { toast('⚠️ No transactions to export'); return; }
  const headers = ['Date', 'Type', 'Person', 'Account', 'Name', 'Category', 'Subcategory', 'Description', 'Amount (AUD)'];
  const rows = [...TX]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(t => [
      t.date,
      t.type,
      t.person || 'joint',
      t.account || '',
      '"' + (t.name || '').replace(/"/g, '""') + '"',
      t.category || '',
      t.subcat || '',
      '"' + (t.description || '').replace(/"/g, '""') + '"',
      (t.type === 'expense' ? '-' : '') + Number(t.amount).toFixed(2),
    ].join(','));
  downloadFile([headers.join(','), ...rows].join('\n'), exportFilename('transactions', 'csv'), 'text/csv');
  toast('✅ Transactions exported (' + TX.length + ' rows)');
}

// ── 4. MONTHLY SUMMARY CSV ────────────────────────────────────
function exportSummaryCSV() {
  if (!TX.length) { toast('⚠️ No transactions to summarise'); return; }
  // Transfers between your own accounts aren't income or spending: the same rule as
  // Home and Budget (core.js kcIsTransferTx). Before, every transfer counted.
  // Every profile is kept, since the file has a column per person.
  const list = TX.filter(t => !(typeof kcIsTransferTx === 'function' ? kcIsTransferTx(t) : isTransfer(t)));

  // Gather all unique months
  const monthsSet = new Set(list.map(t => t.date.slice(0, 7)));
  const months = [...monthsSet].sort();

  // Gather all unique categories
  const catsSet = new Set(list.filter(t => t.type === 'expense').map(t => t.category));
  const cats = [...catsSet].sort();

  const headers = ['Month', getUserName('brenton')+' Income', getUserName('shelley')+' Income', 'Joint Income', 'Total Income', 'Total Expenses', 'Net', ...cats.map(c => c + ' (Expense)')];

  const rows = months.map(m => {
    const bInc  = list.filter(t => t.date.startsWith(m) && t.type === 'income'  && t.person === 'brenton').reduce((s,t) => s + Number(t.amount), 0);
    const sInc  = list.filter(t => t.date.startsWith(m) && t.type === 'income'  && t.person === 'shelley').reduce((s,t) => s + Number(t.amount), 0);
    const jInc  = list.filter(t => t.date.startsWith(m) && t.type === 'income'  && t.person === 'joint').reduce((s,t) => s + Number(t.amount), 0);
    const tInc  = bInc + sInc + jInc;
    const tExp  = list.filter(t => t.date.startsWith(m) && t.type === 'expense').reduce((s,t) => s + Number(t.amount), 0);
    const catAmts = cats.map(c => list.filter(t => t.date.startsWith(m) && t.type === 'expense' && t.category === c).reduce((s,t) => s + Number(t.amount), 0).toFixed(2));
    const mLabel = new Date(m + '-02').toLocaleString('en-AU', { month: 'long', year: 'numeric' });
    return [mLabel, bInc.toFixed(2), sInc.toFixed(2), jInc.toFixed(2), tInc.toFixed(2), tExp.toFixed(2), (tInc - tExp).toFixed(2), ...catAmts].join(',');
  });

  downloadFile([headers.join(','), ...rows].join('\n'), exportFilename('monthly-summary', 'csv'), 'text/csv');
  toast('✅ Monthly summary exported (' + months.length + ' months)');
}

// ── 5. SECTION-SPECIFIC EXPORTS ──────────────────────────────
const EXPORT_SECTIONS = [
  {
    key: 'transactions', label: 'Transactions', icon: 'credit-card',
    count: () => TX.length + ' transactions',
    exportJSON: () => { downloadFile(JSON.stringify({transactions: TX}, null, 2), exportFilename('transactions', 'json'), 'application/json'); },
    exportCSV:  () => exportTransactionsCSV(),
    clear: () => {
      if(confirm('Delete ALL transactions?\n\nNote: your auto-assignment rules will be KEPT so future imports are still auto-categorised. Only transaction records are deleted.')) {
        // Transfer pairs and suggestions only point at transactions, so they go too
        TX=[]; save(K.tx,TX);
        TRANSFERS=[]; save(K.transfers,TRANSFERS); TRANSFERS_PENDING=[]; save(K.transfersPending,TRANSFERS_PENDING);
        if(typeof kcInvalidatePairs==='function')kcInvalidatePairs();
        renderTx(); renderDashboard(); toast('🗑️ Transactions cleared — rules preserved'); renderExportPage();
      }
    }
  },
  {
    key: 'rules', label: 'Auto-Assignment Rules', icon: 'bolt',
    count: () => Object.keys(LRULES).length + ' rules',
    exportJSON: () => {
      downloadFile(JSON.stringify({rules: LRULES}, null, 2), exportFilename('rules', 'json'), 'application/json');
      toast('⚡ Rules exported (' + Object.keys(LRULES).length + ' rules)');
    },
    exportCSV: () => {
      var rows = Object.entries(LRULES).map(function(e) {
        var rule = ruleRead(e[0]);
        var cat  = LCATS.find(function(c) { return c.id === (rule ? rule.catId : e[1]); });
        var txCount = TX.filter(function(t) { return ruleKey(t) === e[0]; }).length;
        return '"' + e[0].replace(/"/g,'""') + '",'
          + (cat ? cat.name : (rule ? rule.catId : e[1])) + ','
          + (rule ? (rule.subcat || '') : '') + ','
          + txCount;
      });
      downloadFile(['Merchant,Category,Subcategory,Transactions Matched', ...rows].join('\n'), exportFilename('rules', 'csv'), 'text/csv');
      toast('⚡ Rules CSV exported');
    },
    importJSON: () => {
      var input = document.createElement('input');
      input.type = 'file'; input.accept = '.json';
      input.onchange = function(e) {
        var file = e.target.files[0]; if (!file) return;
        var reader = new FileReader();
        reader.onload = function(ev) {
          try {
            var d = JSON.parse(ev.target.result);
            if (!d.rules) throw new Error('Not a valid rules export');
            if (!confirm('Import ' + Object.keys(d.rules).length + ' rules? Existing rules with the same merchant will be overwritten.')) return;
            Object.assign(LRULES, d.rules);
            save(K.rules, LRULES);
            if (typeof renderRulesList === 'function') renderRulesList();
            renderExportPage();
            toast('⚡ ' + Object.keys(d.rules).length + ' rules imported');
          } catch(err) { toast('Invalid file: ' + err.message); }
        };
        reader.readAsText(file);
      };
      input.click();
    },
    clear: () => {
      if(confirm('Delete all auto-assignment rules? Transactions already categorised will keep their categories.')) {
        LRULES = {}; save(K.rules, LRULES);
        if (typeof renderRulesList === 'function') renderRulesList();
        toast('🗑️ Rules cleared'); renderExportPage();
      }
    }
  },
  {
    key: 'budgets', label: 'Budgets', icon: 'target',
    // Budget limits live in LBUDGETS ({ catId: monthly limit }), the store the Budget page uses.
    count: () => Object.keys(LBUDGETS).length + ' categories',
    exportJSON: () => { downloadFile(JSON.stringify({budgets: LBUDGETS}, null, 2), exportFilename('budgets', 'json'), 'application/json'); },
    exportCSV:  () => {
      const rows = Object.entries(LBUDGETS).map(([id, lim]) => '"' + catNameFor(id).replace(/"/g, '""') + '",' + lim);
      downloadFile(['Category,Monthly Limit', ...rows].join('\n'), exportFilename('budgets', 'csv'), 'text/csv');
      toast('✅ Budgets exported');
    },
    clear: () => {
      if(confirm('Clear all budget limits?')) {
        // Also drop any limits left in the pre-ledger store so nothing lingers.
        LBUDGETS = {}; save(K.lbudgets, LBUDGETS);
        save(K.budgetsV2, {}); if (typeof kcResetBudgetCache === 'function') kcResetBudgetCache();
        BUDGETS = {};  save(K.budgets, BUDGETS);
        if (typeof renderBVA === 'function') renderBVA();
        toast('🗑️ Budgets cleared'); renderExportPage();
      }
    }
  },
  {
    key: 'goals', label: 'Savings Goals', icon: '⭐',
    count: () => GOALS.length + ' goals',
    exportJSON: () => { downloadFile(JSON.stringify({goals: GOALS}, null, 2), exportFilename('goals', 'json'), 'application/json'); },
    exportCSV:  () => {
      const ctx = goalCtx();
      const rows = GOALS.map(g => '"' + String(g.name || '').replace(/"/g, '""') + '",' + goalTarget(g) + ',' + goalCurrent(g, ctx)
        + ',' + (g.type || 'save') + ',' + (g.owner || 'joint') + ',' + goalStatus(g, ctx) + ',' + (g.contributions || []).length);
      downloadFile(['Name,Target,Saved,Type,Owner,Status,Contributions', ...rows].join('\n'), exportFilename('goals', 'csv'), 'text/csv');
      toast('✅ Goals exported');
    },
    clear: () => { if(confirm('Delete all savings goals?')) { GOALS=[]; save(K.goals,GOALS); renderGoals(); toast('🗑️ Goals cleared'); renderExportPage(); } }
  },
  {
    key: 'bills', label: 'Bills', icon: 'calendar',
    count: () => BILLS.length + ' bills',
    exportJSON: () => { downloadFile(JSON.stringify({bills: BILLS}, null, 2), exportFilename('bills', 'json'), 'application/json'); },
    exportCSV:  () => {
      const rows = BILLS.map(b => '"'+(b.displayName||'')+'",'+b.amount+','+(b.frequency||'')+','+(b.nextDueDate||'')+','+(b.billType||'')+','+(b.status||''));
      downloadFile(['Name,Amount,Frequency,Next Due,Type,Status', ...rows].join('\n'), exportFilename('bills', 'csv'), 'text/csv');
      toast('✅ Bills exported');
    },
    clear: () => { if(confirm('Delete all bills?')) { BILLS=[]; BILL_ALIASES={}; BILLS_DISMISSED=[]; save(K.bills,BILLS); save(K.billAliases,BILL_ALIASES); save(K.billsDismissed,BILLS_DISMISSED); renderBills(); toast('🗑️ Bills cleared'); renderExportPage(); } }
  },
  {
    key: 'mortgage', label: 'Mortgage', icon: 'home-2',
    count: () => MORTGAGE.balance ? 'Balance: ' + fmt(MORTGAGE.balance) : 'Not set',
    exportJSON: () => { downloadFile(JSON.stringify({mortgage: MORTGAGE}, null, 2), exportFilename('mortgage', 'json'), 'application/json'); },
    exportCSV:  () => {
      const rows = Object.entries(MORTGAGE).map(([k,v]) => k + ',' + v);
      downloadFile(['Field,Value', ...rows].join('\n'), exportFilename('mortgage', 'csv'), 'text/csv');
      toast('✅ Mortgage exported');
    },
    clear: () => { if(confirm('Clear mortgage details?')) { nwForgetProperties(); MORTGAGE={}; save(K.mortgage,MORTGAGE); renderMortgage(); toast('🗑️ Mortgage cleared'); renderExportPage(); } }
  },
  {
    key: 'cash', label: 'Cash Tracker', icon: 'building-bank',
    count: () => {
      const mos = [...new Set(Object.values(CT).flatMap(d => Object.keys(d||{})))];
      return mos.length + ' months × 4 accounts';
    },
    exportJSON: () => { downloadFile(JSON.stringify({cashTracker: CT, cashConfig: CTCFG}, null, 2), exportFilename('cash-tracker', 'json'), 'application/json'); },
    exportCSV:  () => ctExportCSV(),
    clear: () => { if(confirm('Clear all cash tracker balances?')) { CT={}; save(K.ct,CT); renderCashTracker(); toast('🗑️ Cash tracker cleared'); renderExportPage(); } }
  },
  {
    key: 'insurance', label: 'Insurance', icon: 'shield-check',
    count: () => INS.length + ' policies',
    exportJSON: () => { downloadFile(JSON.stringify({insurance: INS}, null, 2), exportFilename('insurance', 'json'), 'application/json'); },
    exportCSV:  () => {
      const headers = 'Name,Type,Provider,Premium,Frequency,Annual Cost,Renewal Date,Covered,Sum Insured,Notes';
      const freq = {monthly:12,annual:1,quarterly:4,fortnightly:26};
      const rows = INS.map(p => [
        '"'+p.name+'"', p.type, p.prov||'', p.prem, p.freq,
        ((p.prem||0)*(freq[p.freq]||1)).toFixed(2),
        p.renewal||'', p.covered||'joint', p.cover||0, '"'+(p.notes||'')+'"'
      ].join(','));
      downloadFile([headers, ...rows].join('\n'), exportFilename('insurance', 'csv'), 'text/csv');
      toast('✅ Insurance exported');
    },
    clear: () => { if(confirm('Delete all insurance policies?')) { INS=[]; save(K.ins,INS); renderInsurance(); toast('🗑️ Insurance cleared'); renderExportPage(); } }
  },
  {
    key: 'super', label: 'Superannuation', icon: 'briefcase',
    count: () => {
      const b = SUPER.b?.balance ? 'B: ' + fmt(SUPER.b.balance) : '';
      const s = SUPER.s?.balance ? 'S: ' + fmt(SUPER.s.balance) : '';
      return [b, s].filter(Boolean).join(' · ') || 'Not set';
    },
    exportJSON: () => { downloadFile(JSON.stringify({super: SUPER}, null, 2), exportFilename('super', 'json'), 'application/json'); },
    exportCSV:  () => {
      const rows = ['person,balance,age,retirement_age,salary,sgc_rate,extra_contributions,inflation'];
      ['b','s'].forEach(p => {
        const d = SUPER[p];
        if (!d) return;
        rows.push([p==='b'?getUserName('brenton'):getUserName('shelley'), d.balance||0, d.age||0, d.retire||67, d.salary||0, d.sgc||11.5, d.extra||0, d.inflation||2.5].join(','));
      });
      downloadFile(rows.join('\n'), exportFilename('super', 'csv'), 'text/csv');
      toast('✅ Super exported');
    },
    clear: () => { if(confirm('Clear all super data?')) { SUPER={}; save(K.superdata,SUPER); renderSuperPage(); toast('🗑️ Super cleared'); renderExportPage(); } }
  },
];

function renderExportSectionList() {
  const el = document.getElementById('export-section-list');
  if (!el) return;
  el.innerHTML = EXPORT_SECTIONS.map(s => {
    var importBtn = s.importJSON
      ? '<button class="btn btn-ghost btn-sm" onclick="EXPORT_SECTIONS.find(x=>x.key===\'' + s.key + '\').importJSON()">' + ICON('download') + ' Import</button>'
      : '';
    return '<div class="export-section-row">'
      + '<div class="export-section-info">'
      + '<div class="export-section-name">' + iconTag(s.icon) + ' ' + s.label + '</div>'
      + '<div class="export-section-count">' + s.count() + '</div>'
      + '</div>'
      + '<div class="export-section-btns">'
      + importBtn
      + '<button class="btn btn-ghost btn-sm" onclick="EXPORT_SECTIONS.find(x=>x.key===\'' + s.key + '\').exportCSV()">CSV</button>'
      + '<button class="btn btn-ghost btn-sm" onclick="EXPORT_SECTIONS.find(x=>x.key===\'' + s.key + '\').exportJSON()">JSON</button>'
      + '</div>'
      + '</div>';
  }).join('');
}

function renderExportDataSummary() {
  const sumEl = document.getElementById('export-data-summary');
  const clearEl = document.getElementById('export-clear-btns');
  if (!sumEl || !clearEl) return;

  // Everything a full backup contains
  const totalSize = backupStorageKeys().concat(Object.values(BACKUP_LEGACY)).reduce((s, k) => {
    const v = localStorage.getItem(k);
    return s + (v ? v.length : 0);
  }, 0);
  const sizeKB = (totalSize / 1024).toFixed(1);
  const ipProps = load('kf_ip_properties') || [];

  sumEl.innerHTML = [
    [ICON('credit-card') + ' Transactions',     TX.length + ' records'],
    [ICON('bolt') + ' Auto-Assignment Rules', Object.keys(LRULES).length + ' rules'],
    [ICON('target') + ' Budget Categories', Object.keys(LBUDGETS).length + ' limits'],
    [ICON('star') + ' Savings Goals',     GOALS.length + ' goals'],
    [ICON('calendar') + ' Bills',             BILLS.length + ' bills'],
    [ICON('shield-check') + ' Insurance Policies', INS.length + ' policies'],
    [ICON('building-bank') + ' Cash Tracker Months', [...new Set(Object.values(CT).flatMap(d => Object.keys(d||{})))].length + ' months'],
    [ICON('briefcase') + ' Super Profiles',    ([SUPER.b?.balance, SUPER.s?.balance].filter(Boolean).length) + ' / 2 set'],
    [ICON('building-community') + ' Investment Properties', ipProps.length + (ipProps.length === 1 ? ' property' : ' properties')],
    [ICON('device-floppy') + ' Total Data Size',   sizeKB + ' KB'],
  ].map(([k, v]) => '<div class="dr"><span class="dr-k">' + k + '</span><span class="dr-v">' + v + '</span></div>').join('');

  clearEl.innerHTML = EXPORT_SECTIONS.map(s => {
    return '<button class="btn btn-danger btn-sm" onclick="EXPORT_SECTIONS.find(x=>x.key===\'' + s.key + '\').clear()" title="Clear ' + s.label + '">'
      + iconTag(s.icon) + ' ' + s.label + '</button>';
  }).join('');
}


// ══════════════════════════════════════════════════════════════
