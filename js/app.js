'use strict';

// ── Constants ──
var REGIONS={china:{label:'China',short:'CN',cls:'b-cn',color:'#1e40af'},mexico:{label:'Mexico',short:'MX',cls:'b-mx',color:'#14532d'},north_america:{label:'N. America',short:'NA',cls:'b-na',color:'#78350f'},others:{label:'Others',short:'OT',cls:'b-ot',color:'#581c87'}};
var STAGES={exploring:{label:'Exploring',cls:'b-exploring'},active:{label:'Active',cls:'b-active'},ready:{label:'Ready',cls:'b-ready'}};
var PRIORITY={high:{label:'High',dot:'dot-h'},medium:{label:'Medium',dot:'dot-m'},low:{label:'Low',dot:'dot-l'}};
var MATCH_ST={suggested:'Suggested',introduced:'Introduced',in_progress:'In Progress',closed:'Closed'};
var CTYPES=['Manufacturer','Distributor','Importer','Exporter','Service Provider','Investor','Platform','Brand','Consultant','Media','Agency','Other'];
var SECTORS=['Manufacturing','Logistics','Legal / Tax','Customs','E-commerce','Industrial Park','Distribution','Automotive','Electronics','Food & Beverage','Medical Devices','Energy / Solar','Consulting','Finance','Real Estate','Media & Content','Technology','Retail','Other'];
var INTENTS=['Sell into market','Buy / Source','Find partners','Invest','Provide service','Explore / Research','Hire / Talent'];
var RELATIONSHIPS=['New contact','In conversation','Active relationship','Strategic partner','Closed / Inactive'];
var LANGUAGES=['Mandarin','English','Spanish','Portuguese','Bilingual CN-EN','Bilingual CN-ES','Other'];
var MARKET_INTERESTS=['Mexico Entry','US / NA Market','China Sourcing','LATAM Expansion','Manufacturing Setup','E-commerce','Distribution','Logistics','USMCA / Compliance','Investment / M&A','Nearshoring'];
var NEXT_ACTIONS=['Follow up','Send intro','Schedule meeting','Send proposal','Awaiting response','Nurturing','No action needed'];
var BUDGETS=['Unknown','< $50K','$50K - $500K','$500K - $5M','$5M+'];
var SCALES=['Unknown','Solo / Freelancer','Startup (< 20)','SME (20-200)','Mid-size (200-2000)','Large (2000+)'];
var SOURCES=[
  '— Chinese Platforms —','Douyin','Xiaohongshu (RED)','WeChat','WeChat Group','Weibo','Bilibili','Zhihu',
  '— International Platforms —','LinkedIn','Twitter / X','Instagram','Facebook','TikTok','YouTube','WhatsApp Group','Telegram','Reddit',
  '— Other —','Referral','Event / Conference','Cold Outreach','Email Campaign','Other'
];

// Map AI-extracted values onto the edit form's options ('Buy/Source' → 'Buy / Source')
// and keep sectors in the single `sector` list the CRM reads.
function canonOpt(v,opts){var k=String(v||'').replace(/\s+/g,'').toLowerCase();for(var i=0;i<opts.length;i++){if(opts[i].replace(/\s+/g,'').toLowerCase()===k)return opts[i]}return v}
function normalizeParsed(c){
  var secs=[].concat(c.sector||[],c.sectors||[]).filter(Boolean).map(function(x){return canonOpt(x,SECTORS)});
  var out=Object.assign({offers:[],needs:[]},c,{sector:secs.filter(function(x,i){return secs.indexOf(x)===i})});
  delete out.sectors;
  if(out.intent)out.intent=canonOpt(out.intent,INTENTS);
  if(out.relationship)out.relationship=canonOpt(out.relationship,RELATIONSHIPS);
  if(out.scale)out.scale=canonOpt(out.scale,SCALES);
  if(Array.isArray(out.marketInterest))out.marketInterest=out.marketInterest.map(function(x){return canonOpt(x,MARKET_INTERESTS)});
  return out;
}

var PARSE_SYS=`Extract ALL business contacts. Return ONLY valid JSON. SKIP anyone named Yang Xiang, 向阳, or Yang.

Schema: {"contacts":[{
  "name":"","title":"job title/role","company":"","companyType":"Manufacturer|Distributor|Importer|Exporter|Service Provider|Investor|Platform|Brand|Consultant|Media|Agency|Other",
  "website":"","region":"china|mexico|north_america|others",
  "sector":["Manufacturing","Logistics","Legal / Tax","Customs","E-commerce","Industrial Park","Distribution","Automotive","Electronics","Food & Beverage","Medical Devices","Energy / Solar","Consulting","Finance","Real Estate","Media & Content","Technology","Retail","Other"],
  "stage":"exploring|active|ready","priority":"high|medium|low",
  "intent":"Sell into market|Buy / Source|Find partners|Invest|Provide service|Explore / Research|Hire / Talent",
  "relationship":"New contact|In conversation|Active relationship|Strategic partner|Closed / Inactive",
  "language":"Mandarin|English|Spanish|Portuguese|Bilingual CN-EN|Bilingual CN-ES|Other",
  "marketInterest":["Mexico Entry|US / NA Market|China Sourcing|LATAM Expansion|Manufacturing Setup|E-commerce|Distribution|Logistics|USMCA / Compliance|Investment / M&A|Nearshoring"],
  "nextAction":"Follow up|Send intro|Schedule meeting|Send proposal|Awaiting response|Nurturing|No action needed",
  "wechat":"WeChat ID","whatsapp":"","email":"","phone":"","linkedin":"","otherContact":"",
  "offers":["short phrases of what they provide"],"needs":["short phrases of what they want"],
  "budget":"Unknown|< $50K|$50K - $500K|$500K - $5M|$5M+",
  "scale":"Unknown|Solo / Freelancer|Startup (< 20)|SME (20-200)|Mid-size (200-2000)|Large (2000+)",
  "source":"Douyin|Xiaohongshu (RED)|WeChat|WeChat Group|Weibo|Bilibili|Zhihu|LinkedIn|Twitter / X|Instagram|Facebook|TikTok|YouTube|WhatsApp Group|Telegram|Reddit|Referral|Event / Conference|Cold Outreach|Other",
  "description":"2-3 sentence summary: who they are, what they do, what they want"
}]}

Extract ALL contacts. Infer intent, relationship stage, and language from context. Be thorough with contact details.
LANGUAGE RULE: If the source text is primarily in Chinese or the contact is Chinese, write the "description" and "notes" fields in Chinese (中文). All other fields (names, emails, etc.) remain as-is. For mixed or English text, use English.`;

var MATCH_SYS=`Expert business matchmaker for cross-border trade (China, Mexico, N. America, others). Match ALL contacts — any direction works. Return ONLY JSON.
{"matches":[{"idA":"exact_id_from_contact_data","idB":"exact_id_from_contact_data","score":8,"reason":"2-3 sentences in English: specific value this connection creates"}]}
CRITICAL: idA and idB must be the EXACT id values from the contact data. Do not modify or generate new IDs.
Score 1-10 (only 6+). Max 20. Sort by score descending. Consider: complementary offers/needs, sector fit, stage compatibility, budget alignment.`;

var SMART_SYS=`Expert business matchmaker. Based on user's specific request, find BEST matches from ALL contacts. Return ONLY JSON.
{"matches":[{"idA":"exact_id_from_contact_data","idB":"exact_id_from_contact_data","score":9,"reason":"2-3 sentences in English tied to user's specific request"}]}
CRITICAL: idA and idB must be the EXACT id values from the contact data provided. Do not modify or generate new IDs.
If anchor contact given, use their exact id as idA. Score 1-10 (only 6+). Max 8. Sort descending.`;

// ── State ──
var S={
  authed:false,session:null,
  contacts:[],matches:[],
  tab:'contacts',
  filters:{q:'',region:'all',sector:'all',stage:'all',priority:'all'},
  mFilter:'all',
  loading:true,loadError:'',
  projects:[],
  parsing:false,matching:false,smartMatching:false,genIntroId:null,genStrategyId:null,
  projExpanded:{},
  parsed:null,parseRaw:'',parseMode:'text',pendingFile:null,
  editing:null,expanded:{},mExpanded:{},introText:{},smartResults:null,
  exportOpen:false,enrichTarget:null,enrichData:null,
};

// ── Auth ──
function loadSession(){
  var raw=localStorage.getItem('ss-session');
  if(!raw)return false;
  try{var s=JSON.parse(raw);if(s.token&&s.expires>Date.now()){S.session=s.token;S.authed=true;return true}}catch(e){}
  return false;
}
function storeSession(token){
  var s={token:token,expires:Date.now()+30*24*3600*1000};
  localStorage.setItem('ss-session',JSON.stringify(s));
  S.session=token;S.authed=true;
}

// ── DB / API ──
async function api(path,method,body){
  var opts={method:method||'GET',headers:{'Content-Type':'application/json'}};
  if(S.session&&S.session!=='open')opts.headers['Authorization']='Bearer '+S.session;
  if(body)opts.body=JSON.stringify(body);
  var res=await fetch('/api/'+path,opts);
  if(res.status===401&&path!=='auth'){
    // Session missing or expired: back to the sign-in screen
    localStorage.removeItem('ss-session');S.authed=false;S.session=null;S.loading=false;renderAuth();
    var authErr=new Error('Please sign in again');authErr.authRequired=true;throw authErr;
  }
  if(!res.ok){var e=await res.json().catch(function(){return{error:res.statusText}});var errMsg=typeof e.error==='string'?e.error:(e.error&&e.error.message)?e.error.message:(e.message||JSON.stringify(e));throw new Error(errMsg||res.statusText)}
  return res.json().catch(function(){return null});
}

async function callClaude(sys,userContent,maxTok){
  var messages;
  if(typeof userContent==='string'){messages=[{role:'user',content:userContent}];}
  else{messages=[{role:'user',content:userContent}];}
  var d=await api('claude','POST',{max_tokens:maxTok||1000,system:sys,messages:messages});
  if(d.error){var em=typeof d.error==='string'?d.error:(d.error&&d.error.message)?d.error.message:JSON.stringify(d.error);throw new Error(em);}
  var txt=(d.content||[]).filter(function(b){return b.type==='text'}).map(function(b){return b.text}).join('');
  txt=txt.replace(/```json\s*/gi,'').replace(/```\s*/g,'').trim();
  // Try 1: direct parse
  try{return JSON.parse(txt)}catch(e1){}
  // Try 2: balanced brace extraction
  var depth=0,bS=-1,bE=-1;
  for(var ci=0;ci<txt.length;ci++){
    if(txt[ci]==='{'){if(depth===0)bS=ci;depth++;}
    else if(txt[ci]==='}'){depth--;if(depth===0){bE=ci;break;}}
  }
  if(bS!==-1&&bE!==-1){try{return JSON.parse(txt.slice(bS,bE+1))}catch(e2){}}
  // Try 3: array fallback
  var aS=txt.indexOf('['),aE=txt.lastIndexOf(']');
  if(aS!==-1&&aE>aS){
    try{return{contacts:JSON.parse(txt.slice(aS,aE+1))}}catch(e3){}
    try{return{matches:JSON.parse(txt.slice(aS,aE+1))}}catch(e4){}
  }
  // Try 4: strip trailing commas
  var fc=txt.replace(/,(\s*[}\]])/g,'$1');
  try{return JSON.parse(fc)}catch(e5){}
  var fcS=fc.indexOf('{'),fcE=fc.lastIndexOf('}');
  if(fcS!==-1&&fcE>fcS){try{return JSON.parse(fc.slice(fcS,fcE+1))}catch(e6){}}
  console.error('Raw AI response:',txt.slice(0,300));
  throw new Error('AI returned unexpected format. Try again or paste less text.');
}

function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,5)}

// ── Notifications ──
var _tt;
function toast(msg,dur){var el=document.getElementById('toast');if(!el)return;el.textContent=msg;el.style.display='block';clearTimeout(_tt);_tt=setTimeout(function(){el.style.display='none'},dur||2800)}
var _si;
function showSaved(){var el=document.getElementById('save-ind');if(!el)return;el.style.display='flex';clearTimeout(_si);_si=setTimeout(function(){el.style.display='none'},2200)}
function flashCopied(text){
  try{navigator.clipboard.writeText(text)}catch(e){}
  var el=document.createElement('div');el.className='copied-flash';el.textContent='Copied: '+text.slice(0,38)+(text.length>38?'...':'');
  document.body.appendChild(el);setTimeout(function(){el.remove()},1700);
}

// ── HTML helpers ──
function h(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
function hq(s){return String(s||'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')}
function rb(r){var x=REGIONS[r]||{label:r,cls:''};return'<span class="badge '+x.cls+'">'+h(x.short||x.label)+'</span>'}
function sb(st){var x=STAGES[st]||{label:st,cls:''};return'<span class="badge '+x.cls+'">'+h(x.label)+'</span>'}
function pb(pr){var x=PRIORITY[pr]||PRIORITY.low;return'<span class="dot '+x.dot+'" style="margin-right:5px"></span>'}

// ── Init ──
async function init(){
  if(loadSession()){await loadData();return}
  // Try open access
  try{
    var r=await api('auth','POST',{password:''});
    if(r.success){storeSession(r.token);await loadData();return}
  }catch(e){}
  S.loading=false;S.authed=false;renderAuth();
}

async function loadData(){
  S.loading=true;renderLoading();
  try{
    var results=await Promise.all([api('contacts'),api('matches'),api('projects')]);
    S.contacts=results[0]||[];S.matches=results[1]||[];S.projects=results[2]||[];
    S.loading=false;checkMigration();render();
    if(typeof loadMeetings==='function')loadMeetings();
  }catch(e){if(e.authRequired)return;S.loadError=e.message;S.loading=false;renderError()}
}

function checkMigration(){
  var oldK=['gw4-c','gw3-c','gwcrm2-c','gateway-crm-contacts'];
  for(var i=0;i<oldK.length;i++){
    var raw=localStorage.getItem(oldK[i]);
    if(raw&&S.contacts.length===0){
      try{
        var old=JSON.parse(raw);
        if(old&&old.length>0&&confirm('Found '+old.length+' contacts from a previous version. Import them now?')){
          importOldData(old);return;
        }
      }catch(e){}
    }
  }
}

async function importOldData(contacts){
  toast('Importing '+contacts.length+' contacts...',5000);
  try{
    await api('contacts','POST',{action:'import',contacts:contacts});
    var mRaw=localStorage.getItem('gw4-m')||localStorage.getItem('gw3-m');
    if(mRaw){var ms=JSON.parse(mRaw);if(ms&&ms.length)await api('matches','POST',{action:'import',matches:ms})}
    var res=await Promise.all([api('contacts'),api('matches')]);
    S.contacts=res[0]||[];S.matches=res[1]||[];render();toast('Import complete!');
  }catch(e){toast('Import error: '+e.message)}
}

// ── Auth render ──
function renderAuth(){
  document.getElementById('app').innerHTML='<div class="auth-screen"><div class="auth-card">'
    +'<div class="auth-logo">Syner<em>Sage</em></div>'
    +'<p class="auth-tagline">China &middot; Mexico &middot; North America Business Network</p>'
    +'<label class="auth-label">Password</label>'
    +'<input class="auth-input" id="auth-pw" type="password" placeholder="Enter access password" onkeydown="if(event.key===\'Enter\')doLogin()"/>'
    +'<button class="auth-btn" onclick="doLogin()">Access CRM</button>'
    +'<div id="auth-err" class="auth-error"></div>'
    +'</div></div>';
  setTimeout(function(){var e=document.getElementById('auth-pw');if(e)e.focus()},80);
}

async function doLogin(){
  var pw=(document.getElementById('auth-pw')||{}).value||'';
  var btn=document.querySelector('.auth-btn');
  if(btn){btn.disabled=true;btn.textContent='Verifying...'}
  try{
    var r=await api('auth','POST',{password:pw});
    if(r.success){storeSession(r.token);await loadData()}
    else{showAuthErr('Incorrect password')}
  }catch(e){
    if(e.message.includes('401')||e.message.toLowerCase().includes('incorrect')){showAuthErr('Incorrect password')}
    else{showAuthErr(e.message)}
  }
  if(btn){btn.disabled=false;btn.textContent='Access CRM'}
}

function showAuthErr(msg){var e=document.getElementById('auth-err');if(e)e.textContent=msg}

// ── Loading / Error ──
function renderLoading(){
  document.getElementById('app').innerHTML='<div class="loading-screen">'
    +'<div class="loading-brand">Syner<em style="color:#5caa72;font-style:normal">Sage</em></div>'
    +'<div style="display:flex;align-items:center;gap:8px"><span class="spin spin-lg"></span></div>'
    +'<div class="loading-sub">Loading your network...</div>'
    +'</div>';
}
function renderError(){
  document.getElementById('app').innerHTML='<div class="loading-screen">'
    +'<div class="loading-brand">SynerSage</div>'
    +'<p style="font-size:12px;color:#64748b;max-width:320px;text-align:center;margin-top:12px">'+h(S.loadError)+'<br><br>Check environment variables: SUPABASE_URL, SUPABASE_SERVICE_KEY, ANTHROPIC_API_KEY</p>'
    +'<button class="auth-btn" style="max-width:200px;margin-top:20px" onclick="location.reload()">Retry</button>'
    +'</div>';
}

// ── Main render ──
function render(){
  if(S.loading){renderLoading();return}
  if(S.loadError){renderError();return}
  if(!S.authed){renderAuth();return}
  renderApp();
}

function getSectors(c){
  if(!c.sector)return[];
  if(Array.isArray(c.sector))return c.sector.filter(Boolean);
  return[c.sector];
}
function renderSectorChips(fieldId, currentSectors){
  var sel=Array.isArray(currentSectors)?currentSectors:(currentSectors?[currentSectors]:[]);
  return'<div class="sector-chips" id="'+fieldId+'">'+SECTORS.map(function(s){
    var on=sel.indexOf(s)!==-1;
    return'<span class="sector-chip'+(on?' sel':'')+'" onclick="toggleSectorChip(this,\''+fieldId+'\')">'+h(s)+'</span>';
  }).join('')+'</div>';
}
function toggleSectorChip(el, fieldId){
  el.classList.toggle('sel');
}
function getSelectedSectors(fieldId){
  var container=document.getElementById(fieldId);
  if(!container)return[];
  return Array.from(container.querySelectorAll('.sector-chip.sel')).map(function(el){return el.textContent.trim()});
}

function renderApp(){
  var activeM=S.matches.filter(function(m){return m.status!=='closed'}).length;
  document.getElementById('app').innerHTML='<div class="app">'
    +'<div class="topbar">'
    +'<div class="brand">Syner<em>Sage</em></div>'
    +'<div class="topbar-sep"></div>'
    +'<div class="tabs">'
    +'<button class="tab '+(S.tab==='contacts'?'on':'')+'" onclick="setTab(\'contacts\')">Contacts <span class="cnt">'+S.contacts.length+'</span></button>'
    +'<button class="tab '+(S.tab==='meetings'?'on':'')+'" onclick="setTab(\'meetings\')">Meetings <span class="cnt">'+(S.meetings||[]).length+'</span></button>'
    +'<button class="tab '+(S.tab==='matches'?'on':'')+'" onclick="setTab(\'matches\')">Matches <span class="cnt">'+activeM+'</span></button>'    +'<button class="tab '+(S.tab==='projects'?'on':'')+'" onclick="setTab(\'projects\')">Projects <span class="cnt">'+S.projects.length+'</span></button>'    +'<button class="tab '+(S.tab==='analytics'?'on':'')+'" onclick="setTab(\'analytics\')">Analytics</button>'
    +'</div>'
    +'<div class="sp"></div>'
    +(S.tab==='meetings'?'<button class="tbtn tbtn-outline" onclick="openAddMeeting()">+ Add Meeting</button>':'')
    +'<button class="tbtn tbtn-outline" onclick="openAdd()">+ Add Contact</button>'    +(S.tab==='projects'?'<button class="tbtn tbtn-outline" onclick="openNewProject()">+ New Project</button>':'')
    +'<button class="tbtn tbtn-purple" onclick="openSmartMatch()">&#10024; Smart Match</button>'
    +'<button class="tbtn tbtn-white" id="mbtn" onclick="startMatch()" '+(S.matching?'disabled':'')+'>'+(S.matching?'<span class="spin"></span> Matching...':'&#9965; Run Matchmaking')+'</button>'
    +'<div class="drop" id="exp-drop">'
    +'<button class="tbtn tbtn-green" onclick="toggleDropMenu()">&#8595; Export</button>'
    +'<div class="drop-menu" id="exp-menu">'
    +'<div class="drop-label">Download</div>'
    +'<div class="drop-item" onclick="downloadExcel()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>Excel (.xlsx) — All data</div>'
    +'<div class="drop-item" onclick="downloadJSON()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>Full Backup (JSON)</div>'
    +'<div class="drop-sep"></div>'
    +'<div class="drop-label">Import</div>'
    +'<div class="drop-item" onclick="triggerImport()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>Restore from JSON</div>'
    +'<input type="file" id="import-file" accept=".json" style="display:none" onchange="restoreJSON(this)"/>'
    +'<div class="drop-sep"></div>'
    +'<div class="drop-item" onclick="doLogout()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>Sign out</div>'
    +'</div></div>'
    +'</div>'
    +'<div id="followup-bar"></div>'    +'<div class="fbar" id="fbar"></div>'    +'<div class="content" id="content"></div>'
    +'</div>'
    +'<div class="overlay" id="overlay" style="display:none" onclick="overlayClick(event)"></div>';
  renderFilters();renderContent();
}

function doLogout(){localStorage.removeItem('ss-session');S.authed=false;S.session=null;renderAuth()}

// ── Filters ──
function renderFilters(){
  var fb=document.getElementById('fbar');if(!fb)return;
  if(S.tab==='contacts'){
    var rChips=['all','china','mexico','north_america','others'].map(function(r){var l=r==='all'?'All':REGIONS[r]?REGIONS[r].label:r;return'<button class="chip '+(S.filters.region===r?'on':'')+'" onclick="setF(\'region\',\''+r+'\')">'+l+'</button>'}).join('');
    var stChips=['all','exploring','active','ready'].map(function(s){var l=s==='all'?'All Stages':STAGES[s].label;return'<button class="chip '+(S.filters.stage===s?'on':'')+'" onclick="setF(\'stage\',\''+s+'\')">'+l+'</button>'}).join('');
    var prChips=['all','high','medium','low'].map(function(p){var l=p==='all'?'All Priority':PRIORITY[p]?PRIORITY[p].label:p;return'<button class="chip '+(S.filters.priority===p?'on':'')+'" onclick="setF(\'priority\',\''+p+'\')">'+l+'</button>'}).join('');
    var secOpts=SECTORS.map(function(s){return'<option value="'+hq(s)+'" '+(S.filters.sector===s?'selected':'')+'>'+h(s)+'</option>'}).join('');
    fb.innerHTML='<div class="srch"><svg class="srch-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="6.5" cy="6.5" r="4.5"/><path d="m10 10 3 3"/></svg><input type="text" placeholder="Search name, company, WeChat, email..." value="'+hq(S.filters.q)+'" oninput="setF(\'q\',this.value)"/></div>'
      +'<div class="chips">'+rChips+'</div>'
      +'<select class="fsel" onchange="setF(\'sector\',this.value)"><option value="all" '+(S.filters.sector==='all'?'selected':'')+'>All Sectors</option>'+secOpts+'</select>'
      +'<div class="chips">'+stChips+'</div>'
      +'<div class="chips">'+prChips+'</div>'
      +'<button class="btn btn-ghost btn-sm" style="margin-left:auto" onclick="clearF()">Clear filters</button>';
  } else if(S.tab==='meetings'){
    renderMeetingFilters(fb);
  } else if(S.tab==='projects'||S.tab==='analytics'){
    fb.innerHTML='';
  } else {
    fb.innerHTML='<div class="chips">'+['all','suggested','introduced','in_progress','closed'].map(function(s){var l=s==='all'?'All':s==='in_progress'?'In Progress':s.charAt(0).toUpperCase()+s.slice(1);return'<button class="chip '+(S.mFilter===s?'on':'')+'" onclick="setMF(\''+s+'\')">'+l+'</button>'}).join('')+'</div>';
  }
}

function filteredC(){
  return S.contacts.filter(function(c){
    var q=S.filters.q.toLowerCase();
    if(q&&![c.name,c.company,c.title,c.wechat,c.whatsapp,c.email,c.phone,c.description,c.intent,(c.marketInterest||[]).join(' ')].join(' ').toLowerCase().includes(q))return false;
    if(S.filters.region!=='all'&&c.region!==S.filters.region)return false;
    if(S.filters.sector!=='all'){var secs=getSectors(c);if(secs.indexOf(S.filters.sector)===-1)return false;}
    if(S.filters.stage!=='all'&&c.stage!==S.filters.stage)return false;
    if(S.filters.priority!=='all'&&(c.priority||'low')!==S.filters.priority)return false;
    return true;
  });
}

function renderContent(){
  var ct=document.getElementById('content');if(!ct)return;
  renderFollowUpBar();
  if(S.tab==='contacts')renderContacts(ct);
  else if(S.tab==='meetings')renderMeetings(ct);
  else if(S.tab==='matches')renderMatches(ct);
  else if(S.tab==='projects')renderProjects(ct);
  else if(S.tab==='analytics')renderAnalytics(ct);
}

// ── Contacts ──
function count(r){return S.contacts.filter(function(c){return c.region===r}).length}

function renderContacts(ct){
  var cs=filteredC();
  var stats='<div class="stats">'
    +'<div class="stat"><span class="sn">'+S.contacts.length+'</span><span class="sl">Total</span></div>'
    +'<div class="stat"><span class="sn" style="color:#1e40af">'+count('china')+'</span><span class="sl">China</span></div>'
    +'<div class="stat"><span class="sn" style="color:#14532d">'+count('mexico')+'</span><span class="sl">Mexico</span></div>'
    +'<div class="stat"><span class="sn" style="color:#78350f">'+count('north_america')+'</span><span class="sl">N. America</span></div>'
    +'<div class="stat"><span class="sn" style="color:#581c87">'+count('others')+'</span><span class="sl">Others</span></div>'
    +'<div class="stat"><span class="sn" style="color:#dc2626">'+S.contacts.filter(function(c){return c.priority==='high'}).length+'</span><span class="sl">High Priority</span></div>'
    +'<div class="stat"><span class="sn" style="color:#15803d">'+S.contacts.filter(function(c){return c.stage==='ready'}).length+'</span><span class="sl">Ready</span></div>'
    +'</div>';
  if(!cs.length){ct.innerHTML=stats+'<div class="tw"><div class="empty"><h3>'+(S.contacts.length?'No results':'No contacts yet')+'</h3><p>'+(S.contacts.length?'Try adjusting filters.':'Click "+ Add Contact" to start building your network.')+'</p></div></div>';return}
  var rows=cs.map(function(c){return contactRow(c)+expandedRow(c)}).join('');
  ct.innerHTML=stats+'<div class="tw"><table><thead><tr>'
    +'<th style="width:16%">Name &amp; Company</th>'
    +'<th style="width:7%">Region</th>'
    +'<th style="width:8%">Sector</th>'
    +'<th style="width:7%">Stage</th>'
    +'<th style="width:17%">Contact Info</th>'
    +'<th style="width:10%">Intent / Focus</th>'
    +'<th style="width:18%">Description</th>'
    +'<th style="width:11%">Offers / Needs</th>'
    +'<th style="width:6%"></th>'
    +'</tr></thead><tbody>'+rows+'</tbody></table></div>';
}

function contactRow(c){
  var exp=S.expanded[c.id];
  var mCnt=S.matches.filter(function(m){return m.idA===c.id||m.idB===c.id}).length;
  var offers=(c.offers||[]).slice(0,2).map(function(o){return'<span class="tag">'+h(o)+'</span>'}).join('');
  var needs=(c.needs||[]).slice(0,2).map(function(n){return'<span class="tag tag-n">'+h(n)+'</span>'}).join('');
  var intentBadge=c.intent?'<span style="font-size:10px;color:var(--text2)">'+h(c.intent)+'</span>':'';
  var miBadges=(c.marketInterest||[]).slice(0,2).map(function(m){return'<span style="font-size:10px;display:block;color:var(--blue2);font-weight:500">'+h(m)+'</span>'}).join('');
  return'<tr onclick="toggleExp(\''+hq(c.id)+'\')">'
    +'<td><div class="nc">'+pb(c.priority||'low')+'<strong>'+h(c.name||'')+'</strong><div class="role">'+h(c.title||'')+'</div><div class="co">'+h(c.company||'')+'</div></div></td>'
    +'<td>'+rb(c.region)+'</td>'
    +'<td style="max-width:100px"><div class="sector-tags">'+getSectors(c).map(function(s){return'<span class="sector-tag">'+h(s)+'</span>'}).join('')+'</div></td>'
    +'<td>'+sb(c.stage)+'</td>'
    +'<td><div class="ci-row">'+contactIcons(c)+'</div></td>'
    +'<td style="max-width:110px">'+intentBadge+miBadges+'</td>'
    +'<td><div class="desc-cell">'+h(c.description||'')+'</div></td>'
    +'<td><div class="tags">'+offers+needs+'</div></td>'
    +'<td style="white-space:nowrap">'+(mCnt?'<span style="font-size:10px;color:var(--text3);margin-right:3px">'+mCnt+'m</span>':'')
    +'<button class="ibt" onclick="event.stopPropagation();editC(\''+hq(c.id)+'\')" title="Edit">&#9998;</button>'
    +'<button class="ibt" onclick="event.stopPropagation();delC(\''+hq(c.id)+'\')" title="Delete">&#215;</button>'
    +'<span style="color:var(--text3);font-size:10px;margin-left:1px">'+(exp?'&#9650;':'&#9660;')+'</span></td>'
    +'</tr>';
}

function contactIcons(c){
  var out='';
  if(c.wechat)out+='<span class="ci ci-wc" data-tip="'+hq(c.wechat)+'" onclick="event.stopPropagation();flashCopied(\''+hq(c.wechat)+'\')">W</span>';
  if(c.whatsapp)out+='<span class="ci ci-wa" data-tip="'+hq(c.whatsapp)+'" onclick="event.stopPropagation();flashCopied(\''+hq(c.whatsapp)+'\')">WA</span>';
  if(c.email)out+='<span class="ci ci-em" data-tip="'+hq(c.email)+'" onclick="event.stopPropagation();flashCopied(\''+hq(c.email)+'\')" style="max-width:120px;overflow:hidden;text-overflow:ellipsis">@</span>';
  if(c.phone)out+='<span class="ci ci-ph" data-tip="'+hq(c.phone)+'" onclick="event.stopPropagation();flashCopied(\''+hq(c.phone)+'\')">Tel</span>';
  if(c.linkedin)out+='<span class="ci ci-li" data-tip="LinkedIn" onclick="event.stopPropagation();flashCopied(\''+hq(c.linkedin)+'\')">in</span>';
  if(c.otherContact)out+='<span class="ci ci-ot" data-tip="'+hq(c.otherContact)+'" onclick="event.stopPropagation();flashCopied(\''+hq(c.otherContact)+'\')">+</span>';
  return out||'<span style="font-size:10px;color:var(--text3)">—</span>';
}

function expandedRow(c){
  if(!S.expanded[c.id])return'<tr class="exp-row" id="exp-'+c.id+'"><td colspan="9" style="padding:0;display:none"></td></tr>';
  var mCnt=S.matches.filter(function(m){return m.idA===c.id||m.idB===c.id}).length;
  function ecb(cls,label,val){if(!val)return'';return'<button class="ecb '+cls+'" onclick="flashCopied(\''+hq(val)+'\')" title="'+hq(val)+'">'+label+': '+h(val.length>30?val.slice(0,30)+'...':val)+'</button>'}
  var offers=(c.offers||[]).map(function(o){return'<span class="offer-tag">'+h(o)+'</span>'}).join('');
  var needs=(c.needs||[]).map(function(n){return'<span class="need-tag">'+h(n)+'</span>'}).join('');
  var mi=Array.isArray(c.marketInterest)?c.marketInterest:(c.marketInterest?[c.marketInterest]:[]);
  return'<tr class="exp-row" id="exp-'+hq(c.id)+'"><td colspan="9"><div class="exp-panel">'
    +(c.description?'<div class="exp-desc">'+h(c.description)+'</div>':'')
    +'<div class="exp-grid">'
    +'<div><div class="exp-col-title">Contact Details</div><div style="line-height:1.9">'
    +ecb('ecb-wc','WeChat',c.wechat)+ecb('ecb-wa','WhatsApp',c.whatsapp)+ecb('ecb-em','Email',c.email)
    +ecb('ecb-ph','Phone',c.phone)+ecb('ecb-li','LinkedIn',c.linkedin)+ecb('ecb-ot','Other',c.otherContact)
    +(c.website?'<div style="font-size:11px;color:var(--text2);margin-top:4px">Web: <a href="'+hq(c.website)+'" target="_blank" style="color:var(--blue)">'+h(c.website)+'</a></div>':'')
    +'</div></div>'
    +'<div><div class="exp-col-title">Classification</div>'
    +'<div class="exp-field"><span class="exp-lbl">Intent</span><span class="exp-val">'+h(c.intent||'—')+'</span></div>'
    +'<div class="exp-field"><span class="exp-lbl">Relation</span><span class="exp-val">'+h(c.relationship||'—')+'</span></div>'
    +'<div class="exp-field"><span class="exp-lbl">Language</span><span class="exp-val">'+h(c.language||'—')+'</span></div>'
    +'<div class="exp-field"><span class="exp-lbl">Markets</span><span class="exp-val">'+h(mi.join(', ')||'—')+'</span></div>'
    +'<div class="exp-field"><span class="exp-lbl">Next</span><span class="exp-val">'+h(c.nextAction||'—')+'</span></div>'
    +'</div>'
    +'<div><div class="exp-col-title">Business Profile</div>'
    +'<div class="exp-field"><span class="exp-lbl">Sectors</span><span class="exp-val"><div class="sector-tags">'+getSectors(c).map(function(s){return'<span class="sector-tag">'+h(s)+'</span>'}).join('')+'</div></span></div>'
    +'<div class="exp-field"><span class="exp-lbl">Type</span><span class="exp-val">'+h(c.companyType||'—')+'</span></div>'
    +'<div class="exp-field"><span class="exp-lbl">Budget</span><span class="exp-val">'+h(c.budget||'Unknown')+'</span></div>'
    +'<div class="exp-field"><span class="exp-lbl">Scale</span><span class="exp-val">'+h(c.scale||'Unknown')+'</span></div>'
    +'<div class="exp-field"><span class="exp-lbl">Source</span><span class="exp-val">'+h(c.source||'—')+'</span></div>'
    +'<div class="exp-field"><span class="exp-lbl">Added</span><span class="exp-val">'+h(c.dateAdded||'—')+'</span></div>'+'<div class="exp-field"><span class="exp-lbl">Last contact</span><span class="exp-val">'+h(c.lastContact||'—')+'</span></div>'+(c.followUpDate?'<div class="exp-field"><span class="exp-lbl">Follow-up</span><span class="exp-val" style="color:'+(c.followUpDate<=new Date().toISOString().slice(0,10)?'var(--red)':'var(--text)')+';font-weight:600">'+h(c.followUpDate)+(c.followUpNote?' — '+h(c.followUpNote):'')+'</span></div>':'')
    +(mCnt?'<div class="exp-field"><span class="exp-lbl">Matches</span><span class="exp-val"><button class="btn btn-ghost btn-sm" onclick="setTab(\'matches\')">'+mCnt+'</button></span></div>':'')
    +'</div>'
    +'</div>'
    +'<div style="margin-bottom:10px">'
    +(offers?'<div style="margin-bottom:6px"><div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--text3);margin-bottom:4px">Offers</div>'+offers+'</div>':'')
    +(needs?'<div><div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--text3);margin-bottom:4px">Needs</div>'+needs+'</div>':'')
    +'</div>'
    +(typeof contactMeetingsHtml==='function'?contactMeetingsHtml(c):'')
    +'<div class="exp-actions">'+'<button class="btn btn-sm" onclick="editC(\''+hq(c.id)+'\')">Edit</button>'+'<button class="btn btn-sm" style="color:var(--purple);border-color:var(--purple-border);background:var(--purple-bg)" onclick="openEnrich(\''+hq(c.id)+'\')">Enrich &uarr;</button>'+'<button class="btn btn-sm" style="color:#0369a1;border-color:#bae6fd;background:#f0f9ff" onclick="openFileEnrich(\''+hq(c.id)+'\')">Upload File</button>'+'<button class="btn btn-sm btn-danger" onclick="delC(\''+hq(c.id)+'\')">Delete</button>'+'</div>'
    +'</div></td></tr>';
}

function toggleExp(id){
  S.expanded[id]=!S.expanded[id];
  var row=document.getElementById('exp-'+id);
  if(row){var td=row.querySelector('td');if(td)td.style.display=S.expanded[id]?'':'none'}
  // Re-render the trigger row to update arrow
  renderContent();
}

// ── Matches ──
function renderMatches(ct){
  var ms=S.matches.filter(function(m){return S.mFilter==='all'||m.status===S.mFilter}).sort(function(a,b){return(b.score||0)-(a.score||0)});
  if(!S.matches.length){ct.innerHTML='<div class="tw"><div class="empty"><h3>No matches yet</h3><p>Use Smart Match for targeted introductions, or Run Matchmaking for automatic discovery across all contacts.</p></div></div>';return}
  if(!ms.length){ct.innerHTML='<div class="tw"><div class="empty"><h3>No matches for this filter.</h3></div></div>';return}
  var rows=ms.map(function(m){return matchRow(m)+matchExpRow(m)}).join('');
  ct.innerHTML='<div class="tw"><table><thead><tr>'
    +'<th style="width:40px">Score</th>'
    +'<th style="width:22%">Contact A</th>'
    +'<th style="width:22%">Contact B</th>'
    +'<th style="width:27%">Why this match</th>'
    +'<th style="width:10%">Status</th>'
    +'<th style="width:7%"></th>'
    +'</tr></thead><tbody>'+rows+'</tbody></table></div>';
}

function matchRow(m){
  var cA=S.contacts.find(function(c){return c.id===m.idA});
  var cB=S.contacts.find(function(c){return c.id===m.idB});
  if(!cA||!cB)return'';
  var sc=m.score>=8?'sc-hi':'sc-md';
  var stOpts=Object.keys(MATCH_ST).map(function(k){return'<option value="'+k+'" '+(m.status===k?'selected':'')+'>'+MATCH_ST[k]+'</option>'}).join('');
  function mp(c){
    var ct2=[c.wechat?'W:'+c.wechat:'',c.whatsapp?'WA:'+c.whatsapp:'',c.email||''].filter(Boolean).slice(0,1).join('');
    return'<div><div style="font-weight:600;font-size:12px;display:flex;align-items:center;gap:5px">'+rb(c.region)+' '+h(c.name||c.company||'')+(m.isSmartMatch&&c.id===m.idA?'<span class="badge b-smart" style="font-size:9px">Smart</span>':'')+'</div>'
      +'<div style="font-size:11px;color:var(--text2)">'+h(c.company||'')+(c.title?' &middot; '+h(c.title):'')+'</div>'
      +(ct2?'<div style="font-size:10px;color:var(--text3)">'+h(ct2)+'</div>':'')+'</div>';
  }
  return'<tr onclick="toggleMExp(\''+hq(m.id)+'\')">'
    +'<td style="padding-left:13px"><div class="score '+sc+'">'+m.score+'</div></td>'
    +'<td>'+mp(cA)+'</td><td>'+mp(cB)+'</td>'
    +'<td style="font-size:11px;color:var(--text2);line-height:1.45;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;max-width:220px">'+h(m.reason||'')+'</td>'
    +'<td><select class="status-sel" onchange="event.stopPropagation();updMStatus(\''+hq(m.id)+'\',this.value)">'+stOpts+'</select></td>'
    +'<td><button class="ibt" onclick="event.stopPropagation();delM(\''+hq(m.id)+'\')" title="Remove">&#215;</button><span style="color:var(--text3);font-size:10px;margin-left:1px">'+(S.mExpanded[m.id]?'&#9650;':'&#9660;')+'</span></td>'
    +'</tr>';
}

function matchExpRow(m){
  if(!S.mExpanded[m.id])return'<tr class="exp-row" id="mexp-'+m.id+'"><td colspan="6" style="display:none"></td></tr>';
  var cA=S.contacts.find(function(c){return c.id===m.idA});
  var cB=S.contacts.find(function(c){return c.id===m.idB});
  if(!cA||!cB)return'';
  function sHtml(c){
    var rg=REGIONS[c.region]||{label:c.region||'',cls:'',short:''};
    function ctLine(label,val,color){if(!val)return'';return'<div style="display:flex;gap:5px;align-items:center;margin:3px 0"><span style="font-size:10px;color:var(--text3);width:55px;flex-shrink:0;font-weight:600">'+label+'</span><button style="font-size:11px;padding:2px 8px;border-radius:4px;background:'+color+';color:#fff;border:none;cursor:pointer;font-weight:600;max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" onclick="flashCopied(\''+hq(val)+'\')" title="'+hq(val)+'">'+h(val.length>22?val.slice(0,22)+'...':val)+'</button></div>'}
    return'<div class="mx-side"><h5><span class="badge '+rg.cls+'" style="margin-right:5px">'+rg.short+'</span>'+h(c.name||'')+'</h5>'
      +'<div style="font-size:12px;font-weight:700;margin-bottom:2px">'+h(c.company||'')+'</div>'
      +(c.title?'<div style="font-size:11px;color:var(--text2);margin-bottom:10px">'+h(c.title)+'</div>':'')
      +ctLine('WeChat',c.wechat,'#07c160')+ctLine('WhatsApp',c.whatsapp,'#25d366')
      +ctLine('Email',c.email,'#2563eb')+ctLine('Phone',c.phone,'#4f46e5')
      +ctLine('LinkedIn',c.linkedin,'#0a66c2')+ctLine('Other',c.otherContact,'#64748b')
      +(c.intent?'<div style="font-size:10px;color:var(--text3);margin-top:8px;font-weight:700;text-transform:uppercase;letter-spacing:.06em">Intent</div><div style="font-size:11px;margin-top:2px">'+h(c.intent)+'</div>':'')
      +(c.budget&&c.budget!=='Unknown'?'<div style="font-size:10px;color:var(--text3);margin-top:6px">Budget: '+h(c.budget)+'</div>':'')
      +(c.offers&&c.offers.length?'<div style="font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.06em;margin-top:9px;margin-bottom:3px">Offers</div><div>'+(c.offers||[]).map(function(o){return'<span class="offer-tag">'+h(o)+'</span>'}).join('')+'</div>':'')
      +(c.needs&&c.needs.length?'<div style="font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.06em;margin-top:6px;margin-bottom:3px">Needs</div><div>'+(c.needs||[]).map(function(n){return'<span class="need-tag">'+h(n)+'</span>'}).join('')+'</div>':'')
      +'</div>';
  }
  var intro=S.introText[m.id]||'';
  return'<tr class="exp-row" id="mexp-'+hq(m.id)+'"><td colspan="6"><div class="mx-panel">'
    +'<div class="mx-grid">'+sHtml(cA)+'<div class="mx-arrow">&#8594;</div>'+sHtml(cB)+'</div>'
    +'<div class="mx-reason"><strong>Why introduce:</strong> '+h(m.reason||'')+'</div>'
    
    +matchNotesHtml(m)+(intro?'<div class="intro-box">'+h(intro)+'</div><button class="btn btn-sm" style="margin-top:8px" onclick="flashCopied(\''+hq(intro)+'\')">Copy message</button>':'')
    +strategyHtml(m)
    +'<div class="mx-actions" style="margin-top:12px">'
    +'<button class="btn btn-primary btn-sm" onclick="genIntro(\''+hq(m.id)+'\')" '+(S.genIntroId===m.id?'disabled':'')+'>'+(S.genIntroId===m.id?'<span class="spin"></span> Generating...':'Generate intro message')+'</button>'
    +(S.genStrategyId===m.id?'':'<button class="btn btn-sm" style="color:#92400e;border-color:#fde68a;background:#fffbf0" onclick="genStrategy(\''+hq(m.id)+'\')">'+(m.strategy?'Refresh Strategy':'Generate Strategy')+'</button>')
    +'<button class="btn btn-sm btn-danger" onclick="delM(\''+hq(m.id)+'\')">Remove match</button>'
    +'</div></div></td></tr>';
}

function strategyHtml(m){
  if(S.genStrategyId===m.id){
    return'<div class="strategy-box"><h4>Strategy</h4><div style="font-size:12px;color:var(--text2);display:flex;align-items:center;gap:8px"><span class="spin spin-d"></span> Generating your monetization strategy...</div></div>';
  }
  if(!m.strategy)return'';
  var s=m.strategy;
  var sections='';
  if(s.opportunity){
    sections+='<div class="strategy-section"><div class="strategy-section-title">Opportunity</div><div class="strategy-section-body">'+h(s.opportunity)+'</div></div>';
  }
  if(s.recommendedModel){
    sections+='<div class="strategy-section"><div class="strategy-section-title" style="color:#7c3aed">Recommended Model</div><div class="strategy-section-body" style="color:#4c1d95;font-weight:500">'+h(s.recommendedModel)+'</div></div>';
  }
  if(s.yourRole){
    sections+='<div class="strategy-section"><div class="strategy-section-title">Your Role</div><div class="strategy-section-body">'+h(s.yourRole)+'</div></div>';
  }
  if(s.feeStructure&&s.feeStructure.length){
    var fees=s.feeStructure.map(function(f){return'<span class="strategy-fee">'+h(f)+'</span>'}).join('');
    sections+='<div class="strategy-section"><div class="strategy-section-title">Fee Options</div><div>'+fees+'</div></div>';
  }
  if(s.estimatedValue){
    sections+='<div class="strategy-section"><div class="strategy-section-title">Estimated Earnings (6-12 months)</div><div class="strategy-section-body" style="font-weight:700;color:#15803d;font-size:13px">'+h(s.estimatedValue)+'</div></div>';
  }
  if(s.actions&&s.actions.length){
    var acts=s.actions.map(function(a,i){return'<div class="strategy-action"><div class="strategy-action-num">'+(i+1)+'</div><div style="font-size:12px;line-height:1.5"><strong>'+h(a.step)+'</strong>'+(a.detail?'<div style="color:var(--text2);margin-top:1px">'+h(a.detail)+'</div>':'')+'</div></div>'}).join('');
    sections+='<div class="strategy-section"><div class="strategy-section-title">Action Plan</div>'+acts+'</div>';
  }
  if(s.watchOut){
    sections+='<div class="strategy-section"><div class="strategy-section-title" style="color:#b91c1c">Watch Out</div><div class="strategy-section-body" style="color:#b91c1c">'+h(s.watchOut)+'</div></div>';
  }
  return'<div class="strategy-box"><h4>Monetization Strategy</h4>'+sections+'</div>';
}

function genStrategy(matchId){
  // Open context dialog first
  var m=S.matches.find(function(x){return x.id===matchId});
  if(!m)return;
  var cA=S.contacts.find(function(c){return c.id===m.idA});
  var cB=S.contacts.find(function(c){return c.id===m.idB});
  if(!cA||!cB){toast('Cannot find contact data for this match.');return}

  var existing=m.strategy?'<div style="font-size:11px;color:var(--text2);margin-bottom:12px;padding:8px 10px;background:var(--bg2);border-radius:var(--r)">A strategy already exists. Generating will replace it.</div>':'';

  showModal('<div class="modal" onclick="event.stopPropagation()">'
    +'<div class="mhd"><h2>Generate Monetization Strategy</h2>'
    +'<div class="sub">'+h(cA.name||cA.company||'')+' &harr; '+h(cB.name||cB.company||'')+'</div>'
    +'<button class="ibt" onclick="closeModal()" style="font-size:18px">&#215;</button></div>'
    +'<div class="mbody">'
    +existing
    +'<div class="fg">'
    +'<label class="fl">Your notes on this match (optional)</label>'
    +'<textarea class="fta" id="strat-ctx" style="min-height:110px" placeholder="Tell me how you want to approach this:\n\n\u2022 I want to be a paid consultant here, not just an introducer\n\u2022 I think there is equity opportunity if the deal is big\n\u2022 I already spoke to Contact A, they are open to paying a retainer\n\u2022 This should be a quick intro fee deal, keep it simple\n\u2022 I want to organize an event to bring these two together\n\u2022 These two could become anchor sponsors for my media channel\n\u2022 Contact B mentioned they need ongoing market intelligence\n\nLeave blank for AI to assess the best approach from scratch."></textarea>'
    +'<p class="tip">The more context you give, the more tailored the strategy. Or leave empty for a full AI assessment.</p>'
    +'</div>'
    +'</div>'
    +'<div class="mfoot">'
    +'<button class="btn" onclick="closeModal()">Cancel</button>'
    +'<button class="btn btn-primary" onclick="S._pendingStrategyId=\''+hq(matchId)+'\';runGenStrategy()">Generate Strategy</button>'
    +'</div></div>');
  setTimeout(function(){var ta=document.getElementById('strat-ctx');if(ta)ta.focus()},80);
}

async function runGenStrategy(matchId){
  matchId=matchId||S._pendingStrategyId||'';
  var ctx=(document.getElementById('strat-ctx')||{}).value||'';
  var m=S.matches.find(function(x){return x.id===matchId});
  if(!m)return;
  var cA=S.contacts.find(function(c){return c.id===m.idA});
  var cB=S.contacts.find(function(c){return c.id===m.idB});
  if(!cA||!cB)return;
  closeModal();
  S.genStrategyId=matchId;renderContent();

  var STRATEGY_SYS='You are an expert business strategist for a China-LATAM business connector who has multiple ways to monetize relationships. Your job is to find the BEST monetization model for this specific match — not defaulting to referral, but thinking about what truly fits.\n\n'
    +'POSSIBLE MONETIZATION MODELS (choose what fits best, can combine):\n'
    +'1. Introduction/Referral Fee — one-time payment for making the intro ($200-5,000 depending on deal size)\n'
    +'2. Success Fee / Commission — % of deal value if intro leads to a transaction (2-10%)\n'
    +'3. Retainer Consulting — monthly fee to guide one party through market entry or partnership ($1,000-5,000/mo)\n'
    +'4. Market Entry Package — fixed consulting project fee to help one side enter the market ($3,000-20,000)\n'
    +'5. Category Exclusivity Sponsorship — one party pays to be the exclusive partner in their category in your media/network ($500-3,000/mo)\n'
    +'6. Media/Content Partnership — one or both parties sponsor your Douyin/Xiaohongshu content or newsletter ($500-2,000/episode)\n'
    +'7. Event Facilitation — organize a dinner, roundtable, or trip bringing parties together, charge participation fee ($300-1,500/person)\n'
    +'8. Concierge / Deal Room — you actively manage the deal process (due diligence, translation, negotiation) for a project fee ($2,000-10,000)\n'
    +'9. Equity / Co-investment — take a small equity stake instead of cash if both parties agree and deal is large\n'
    +'10. Market Intelligence Retainer — one party pays for ongoing reports, contacts, and market updates ($500-2,000/mo)\n'
    +'11. Matchmaking Platform Listing — charge both sides a listing/membership fee for the network access\n'
    +'12. Joint Venture — co-build something with one or both parties, share economics\n\n'
    +'CONNECTOR BACKGROUND: Based in Mexico, fluent in Mandarin and English, runs Chinese-language media channels (Douyin, Xiaohongshu) with Chinese business audience, has on-the-ground Mexico knowledge and partner network.\n\n'
    +'INSTRUCTIONS:\n'
    +'- Analyze the specific profiles, sectors, budgets, and intents of both contacts\n'
    +'- Recommend the 1-2 models that fit best for THIS specific match\n'
    +'- Do NOT default to referral if a better model exists\n'
    +'- Be concrete: state actual dollar amounts, timelines, and conditions\n'
    +'- Factor in the connector notes if provided\n'
    +'- Return ONLY valid JSON:\n\n'
    +'{"opportunity":"2 sentences: what this connection unlocks and why it matters now","yourRole":"1-2 sentences: exact positioning for the connector in this deal","recommendedModel":"name of the 1-2 best monetization models for this match and WHY they fit better than alternatives","feeStructure":["specific fee option 1 with dollar amount","specific fee option 2","optional third option"],"estimatedValue":"realistic total earning range from this connection over 6-12 months","actions":[{"step":"Action 1 title","detail":"specific how-to"},{"step":"Action 2 title","detail":"specific how-to"},{"step":"Action 3 title","detail":"specific how-to"}],"watchOut":"1 sentence: main risk or thing to watch"}';

  try{
    var user='Match reason: '+m.reason+'\n\n'
      +'Contact A: '+JSON.stringify({name:cA.name,title:cA.title,company:cA.company,region:cA.region,sector:cA.sector,companyType:cA.companyType,offers:cA.offers,needs:cA.needs,budget:cA.budget,intent:cA.intent,stage:cA.stage})+'\n\n'
      +'Contact B: '+JSON.stringify({name:cB.name,title:cB.title,company:cB.company,region:cB.region,sector:cB.sector,companyType:cB.companyType,offers:cB.offers,needs:cB.needs,budget:cB.budget,intent:cB.intent,stage:cB.stage})
      +(ctx?'\n\nConnector notes: '+ctx:'');
    var r=await callClaude(STRATEGY_SYS,user,1000);
    m.strategy=r;
    try{await api('matches','POST',{action:'upsert',match:m})}catch(e2){console.warn('Strategy save:',e2)}
    showSaved();
  }catch(e){toast('Strategy error: '+e.message)}
  S.genStrategyId=null;renderContent();
}


function toggleMExp(id){
  S.mExpanded[id]=!S.mExpanded[id];
  var row=document.getElementById('mexp-'+id);
  if(row){var td=row.querySelector('td');if(td)td.style.display=S.mExpanded[id]?'':'none'}
  renderContent();
  // If strategy exists, show immediately. If not, let user click the button (don't auto-open modal)
  // Auto-generate only if they opened it before (strategy was wiped), not on first open
}

async function genIntro(matchId){
  var m=S.matches.find(function(x){return x.id===matchId});if(!m)return;
  var cA=S.contacts.find(function(c){return c.id===m.idA});
  var cB=S.contacts.find(function(c){return c.id===m.idB});
  if(!cA||!cB)return;
  S.genIntroId=matchId;renderContent();
  try{
    var sys='Write a short professional introduction message for a business connector introducing two parties. Write in English. If one party is Chinese (region=china), also add a Chinese (Mandarin) version below. Keep concise — 3-4 sentences max per version. Be specific about why they should connect.';
    var user='A: '+cA.name+', '+(cA.title||'')+(cA.company?' at '+cA.company:'')+' ('+cA.region+'). Offers: '+(cA.offers||[]).join(', ')+'. Needs: '+(cA.needs||[]).join(', ')+'.\nB: '+cB.name+', '+(cB.title||'')+(cB.company?' at '+cB.company:'')+' ('+cB.region+'). Offers: '+(cB.offers||[]).join(', ')+'. Needs: '+(cB.needs||[]).join(', ')+'.\nReason: '+m.reason+'\nA contact: '+(cA.wechat||cA.whatsapp||cA.email||'n/a')+'\nB contact: '+(cB.wechat||cB.whatsapp||cB.email||'n/a');
    var r=await api('claude','POST',{max_tokens:500,system:sys,messages:[{role:'user',content:user}]});
    if(r.error)throw new Error(r.error.message||JSON.stringify(r.error));
    S.introText[matchId]=(r.content||[]).filter(function(b){return b.type==='text'}).map(function(b){return b.text}).join('').trim();
  }catch(e){toast('Error: '+(e&&e.message?e.message:JSON.stringify(e)))}
  S.genIntroId=null;renderContent();
}

// ── Smart Match ──
function openSmartMatch(){
  var opts=S.contacts.map(function(c){return'<option value="'+hq(c.id)+'">'+h((c.name||c.company||'?')+' — '+(REGIONS[c.region]?REGIONS[c.region].label:c.region)+' — '+(c.company||''))+'</option>'}).join('');
  showModal('<div class="modal modal-lg" onclick="event.stopPropagation()">'
    +'<div class="mhd"><h2>&#10024; Smart Match</h2><div class="sub">Describe exactly what you need — AI finds the best connections</div><button class="ibt" onclick="closeModal()" style="font-size:18px">&#215;</button></div>'
    +'<div class="mbody">'
    +'<div class="sm-box"><label>What are you trying to accomplish?</label>'
    +'<textarea id="sm-prompt" placeholder="Examples:&#10;• Find the best Mexico customs broker for Wang Wei who imports electronics&#10;• Match US distributors to Chinese auto parts factories with $500K+ budgets&#10;• Who in my network can help set up a company in Monterrey?&#10;• Find contacts for USMCA compliance in automotive&#10;• Connect Mexican industrial parks with Chinese EV manufacturers ready to move"></textarea></div>'
    +'<div style="display:flex;gap:12px;align-items:flex-end;margin-bottom:14px">'
    +'<div class="fg" style="flex:1;margin:0"><label class="fl">Anchor to a specific contact (optional)</label>'
    +'<select class="fs" id="sm-anchor"><option value="">— Search across all contacts —</option>'+opts+'</select>'
    +'<p class="tip">If selected, AI will find the best matches specifically FOR this person</p></div>'
    +'<button class="btn btn-primary" id="sm-btn" onclick="runSmartMatch()" style="height:34px;flex-shrink:0">&#10024; Find Matches</button>'
    +'</div>'
    +'<div id="sm-results"></div>'
    +'</div></div>');
  setTimeout(function(){var ta=document.getElementById('sm-prompt');if(ta)ta.focus()},80);
}

async function runSmartMatch(){
  var prompt=(document.getElementById('sm-prompt')||{}).value||'';
  var anchorId=(document.getElementById('sm-anchor')||{}).value||'';
  if(!prompt.trim()){toast('Describe what you\'re looking for first.');return}
  if(S.contacts.length<2){toast('Need at least 2 contacts to match.');return}
  var btn=document.getElementById('sm-btn');
  if(btn){btn.disabled=true;btn.innerHTML='<span class="spin spin-d"></span> Thinking...'}
  var res=document.getElementById('sm-results');
  if(res)res.innerHTML='<div style="text-align:center;padding:24px;color:var(--text2);font-size:12px;display:flex;align-items:center;justify-content:center;gap:8px"><span class="spin spin-d"></span> Analyzing your contacts...</div>';
  try{
    var anchor=anchorId?S.contacts.find(function(c){return c.id===anchorId}):null;
    var slim=S.contacts.map(function(c){return{id:c.id,name:c.name,title:c.title,company:c.company,companyType:c.companyType,region:c.region,sector:c.sector,offers:c.offers,needs:c.needs,stage:c.stage,priority:c.priority,budget:c.budget,intent:c.intent,marketInterest:c.marketInterest,description:c.description}});
    var userMsg='User request: "'+prompt+'"';
    if(anchor)userMsg+='\n\nAnchor (find matches FOR this person):\n'+JSON.stringify({id:anchor.id,name:anchor.name,company:anchor.company,region:anchor.region,sector:anchor.sector,offers:anchor.offers,needs:anchor.needs,intent:anchor.intent});
    userMsg+='\n\nAll contacts:\n'+JSON.stringify(slim);
    var r=await callClaude(SMART_SYS,userMsg,1600);
    var rawMatches=(r.matches||[]);
    // Build contact lookup by id AND by name (fallback if AI returns wrong id)
    var cById={};S.contacts.forEach(function(c){cById[c.id]=c});
    var cByName={};S.contacts.forEach(function(c){if(c.name)cById[c.name.toLowerCase().trim()]=c;if(c.company)cById[c.company.toLowerCase().trim()]=c});
    function findContact(idOrName){
      if(!idOrName)return null;
      if(cById[idOrName])return cById[idOrName];
      // Fuzzy: try lowercase name/company match
      var key=String(idOrName).toLowerCase().trim();
      return cById[key]||null;
    }
    var newMatches=rawMatches.map(function(m){return Object.assign({},m,{id:uid(),status:'suggested',date:new Date().toISOString().slice(0,10),isSmartMatch:true,smartPrompt:prompt})});
    S.smartResults=newMatches;
    if(!newMatches.length){
      if(res)res.innerHTML='<div style="text-align:center;padding:24px;color:var(--text2);font-size:12px">No strong matches found for your criteria. Try rephrasing.</div>';
    } else {
      var validMatches=[];
      var cards=newMatches.map(function(m,i){
        var cA=findContact(m.idA);
        var cB=findContact(m.idB);
        if(!cA||!cB){
          // Last resort: try partial name match
          cA=cA||S.contacts.find(function(c){return m.idA&&(String(c.id).includes(m.idA)||String(m.idA).includes(c.id))});
          cB=cB||S.contacts.find(function(c){return m.idB&&(String(c.id).includes(m.idB)||String(m.idB).includes(c.id))});
        }
        if(!cA||!cB)return'';
        validMatches.push(i);
        // Update idA/idB to real ids in case AI returned wrong values
        m.idA=cA.id;m.idB=cB.id;
        var sc=m.score>=8?'sc-hi':'sc-md';
        return'<div class="sm-card"><div class="sm-card-top"><div><div class="sm-card-names">'+rb(cA.region)+' '+h(cA.name||cA.company||'')+' &nbsp;&#8594;&nbsp; '+rb(cB.region)+' '+h(cB.name||cB.company||'')+'</div><div class="sm-card-cos" style="margin-top:2px">'+h(cA.company||'')+(cA.company&&cB.company?' &middot; ':'')+h(cB.company||'')+'</div></div><div class="score '+sc+'">'+m.score+'</div></div><div class="sm-card-reason">'+h(m.reason||'')+'</div><div style="margin-top:9px;display:flex;align-items:center;gap:7px"><input type="checkbox" id="smr-'+i+'" checked style="width:13px;height:13px;cursor:pointer"><label for="smr-'+i+'" style="font-size:11px;color:var(--text2);cursor:pointer">Save to matches</label></div></div>';
      }).join('');
      var displayCount=validMatches.length;
      if(displayCount===0){
        // All IDs failed — show error with detail
        if(res)res.innerHTML='<div style="color:var(--red);font-size:12px;padding:12px;background:var(--red-bg);border-radius:var(--r)">AI returned '+newMatches.length+' matches but could not link them to your contacts. Try clicking Find Matches again.</div>';
      } else {
        if(res)res.innerHTML='<p style="font-size:12px;color:var(--text2);margin-bottom:12px">Found <strong>'+displayCount+'</strong> match'+(displayCount!==1?'es':'')+' for your request:</p>'+cards+'<div style="display:flex;gap:8px;margin-top:16px;padding-top:14px;border-top:1px solid var(--border)"><button class="btn btn-primary" onclick="saveSmartMatches()">Save Selected</button><button class="btn" onclick="closeModal()">Cancel</button></div>';
      }
    }
  }catch(e){if(res)res.innerHTML='<div style="color:var(--red);font-size:12px;padding:12px;background:var(--red-bg);border-radius:var(--r)">Error: '+h(e.message)+'</div>'}
  if(btn){btn.disabled=false;btn.innerHTML='&#10024; Find Matches'}
}

async function saveSmartMatches(){
  var newMatches=S.smartResults||[];
  var toSave=newMatches.filter(function(m,i){var cb=document.getElementById('smr-'+i);return cb&&cb.checked});
  var existing=new Set(S.matches.map(function(m){return m.idA+'__'+m.idB}));
  toSave=toSave.filter(function(m){return!existing.has(m.idA+'__'+m.idB)});
  if(!toSave.length){toast('No new matches to save.');return}
  try{
    await api('matches','POST',{action:'upsert',matches:toSave});
    S.matches=S.matches.concat(toSave);
    closeModal();toast(toSave.length+' match'+(toSave.length!==1?'es':'')+' saved!');
    S.tab='matches';renderApp();
  }catch(e){toast('Save error: '+e.message)}
}

// ── Matchmaking ──
async function startMatch(){
  if(S.matching||S.contacts.length<2){toast('Need at least 2 contacts.');return}
  S.matching=true;renderApp();
  try{
    var slim=S.contacts.map(function(c){return{id:c.id,name:c.name,company:c.company,title:c.title,region:c.region,sector:c.sector,companyType:c.companyType,offers:c.offers,needs:c.needs,stage:c.stage,priority:c.priority,budget:c.budget,intent:c.intent,marketInterest:c.marketInterest}});
    var r=await callClaude(MATCH_SYS,'All contacts:\n'+JSON.stringify(slim),1600);
    var ex=new Set(S.matches.map(function(m){return m.idA+'__'+m.idB}));
    var newM=(r.matches||[]).filter(function(m){return!ex.has(m.idA+'__'+m.idB)}).map(function(m){return Object.assign({},m,{id:uid(),status:'suggested',date:new Date().toISOString().slice(0,10)})});
    if(newM.length){await api('matches','POST',{action:'upsert',matches:newM});S.matches=S.matches.concat(newM);toast(newM.length+' new matches found!');S.tab='matches'}
    else toast('No new matches found.');
  }catch(e){toast('Error: '+(e&&e.message?e.message:JSON.stringify(e)))}
  S.matching=false;renderApp();
}

// ── Add Contact Modal ──
function openAdd(){
  S.parsed=null;S.parseRaw='';S.parseMode='text';S.pendingFiles=[];S.pendingFile=null;
  showModal(addHtml());
  setTimeout(function(){var e=document.getElementById('pta');if(e)e.focus()},80);
}
function addHtml(){
  return'<div class="modal" onclick="event.stopPropagation()">'
    +'<div class="mhd"><h2>Add Contact</h2><div class="sub">Paste text, upload a file, or enter manually</div><button class="ibt" onclick="closeModal()" style="font-size:18px">&#215;</button></div>'
    +'<div class="mbody" id="mcontent">'+addInner()+'</div></div>';
}

function addInner(){
  if(S.parsed)return parsedReview();
  var secOpts=SECTORS.map(function(s){return'<option value="'+hq(s)+'">'+h(s)+'</option>'}).join('');
  var ctOpts=CTYPES.map(function(s){return'<option value="'+hq(s)+'">'+h(s)+'</option>'}).join('');
  var srcOpts=SOURCES.map(function(s){
    if(s.startsWith('—'))return'<option value="" disabled>'+h(s)+'</option>';
    return'<option value="'+hq(s)+'">'+h(s)+'</option>';
  }).join('');
  var budOpts=BUDGETS.map(function(s){return'<option value="'+hq(s)+'">'+h(s)+'</option>'}).join('');
  var scaOpts=SCALES.map(function(s){return'<option value="'+hq(s)+'">'+h(s)+'</option>'}).join('');
  var intOpts=INTENTS.map(function(s){return'<option value="'+hq(s)+'">'+h(s)+'</option>'}).join('');
  var relOpts=RELATIONSHIPS.map(function(s){return'<option value="'+hq(s)+'">'+h(s)+'</option>'}).join('');
  var langOpts=LANGUAGES.map(function(s){return'<option value="'+hq(s)+'">'+h(s)+'</option>'}).join('');
  var naOpts=NEXT_ACTIONS.map(function(s){return'<option value="'+hq(s)+'">'+h(s)+'</option>'}).join('');

  var textTab='<div class="fg"><label class="fl">Paste any text — WeChat chat, meeting notes, email, voice note transcript</label>'
    +'<textarea class="fta" id="pta" style="min-height:110px" placeholder="Paste anything about a contact and AI extracts all details — name, company, WeChat, email, offers, needs, budget, intent automatically..." oninput="S.parseRaw=this.value"></textarea>'
    +'<p class="tip">Cmd+Enter to extract &bull; Works with Chinese and English text</p></div>'
    +'<button class="btn btn-primary" id="ext-btn" onclick="doExtract()">Extract from text &rarr;</button>';

  var fileTab='<div class="drop-zone" id="drop-zone" onclick="document.getElementById(\'file-input\').click()" ondragover="event.preventDefault();this.classList.add(\'drag\')" ondragleave="this.classList.remove(\'drag\')" ondrop="handleFileDrop(event)">'
    +'<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="color:var(--text3);margin-bottom:10px"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>'
    +'<h4>Drop a file here or click to browse</h4>'
    +'<p>Supports: PDF, JPG, PNG, WEBP &bull; Max 4MB per file &bull; Multiple files OK</p>'
    +'</div>'
    +'<input type="file" id="file-input" accept=".pdf,image/*" multiple style="display:none" onchange="handleFileSelect(this)"/>'
    +'<div id="file-preview"></div>'
    +'<button class="btn btn-primary" id="file-ext-btn" style="display:none" onclick="doExtractFile()">Extract from file &rarr;</button>';

  return'<div class="upload-tabs">'
    +'<button class="utab '+(S.parseMode==='text'?'on':'')+'" onclick="setParseMode(\'text\')">Paste Text</button>'
    +'<button class="utab '+(S.parseMode==='file'?'on':'')+'" onclick="setParseMode(\'file\')">Upload File</button>'
    +'<button class="utab '+(S.parseMode==='manual'?'on':'')+'" onclick="setParseMode(\'manual\')">Manual Entry</button>'
    +'</div>'
    +(S.parseMode==='text'?textTab:S.parseMode==='file'?fileTab:'')
    +(S.parseMode!=='manual'?'<div class="divider">or add manually below</div>':'')
    +'<div class="fsec">Identity</div>'
    +'<div class="frow"><div class="fg"><label class="fl">Name *</label><input class="fi" id="mn" placeholder="Full name"/></div><div class="fg"><label class="fl">Title / Role</label><input class="fi" id="mt" placeholder="CEO, Sales Director..."/></div></div>'
    +'<div class="frow"><div class="fg"><label class="fl">Company *</label><input class="fi" id="mc" placeholder="Company name"/></div><div class="fg"><label class="fl">Company Type</label><select class="fs" id="mct"><option value="">Select...</option>'+ctOpts+'</select></div><div class="fg"><label class="fl">Website</label><input class="fi" id="mw" placeholder="https://..."/></div></div>'
    +'<div class="fsec">Classification</div>'
    +'<div class="frow"><div class="fg"><label class="fl">Region *</label><select class="fs" id="mr"><option value="china">China</option><option value="mexico">Mexico</option><option value="north_america">North America</option><option value="others">Others</option></select></div></div>'    +'<div class="fg"><label class="fl">Sector (select all that apply)</label>'+renderSectorChips('ms-chips',[])+'</div>'    +'<div class="frow"><div class="fg" style="display:none"><label class="fl">Sector</label><select class="fs" id="ms"></select></div><div class="fg"><label class="fl">Stage</label><select class="fs" id="mst"><option value="exploring">Exploring</option><option value="active">Active</option><option value="ready">Ready</option></select></div><div class="fg"><label class="fl">Priority</label><select class="fs" id="mpr"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></div></div>'
    +'<div class="frow"><div class="fg"><label class="fl">Intent</label><select class="fs" id="mint"><option value="">Select...</option>'+intOpts+'</select></div><div class="fg"><label class="fl">Relationship</label><select class="fs" id="mrel"><option value="">Select...</option>'+relOpts+'</select></div><div class="fg"><label class="fl">Language</label><select class="fs" id="mlng"><option value="">Select...</option>'+langOpts+'</select></div></div>'
    +'<div class="frow"><div class="fg"><label class="fl">Budget</label><select class="fs" id="mbu"><option value="">Unknown</option>'+budOpts+'</select></div><div class="fg"><label class="fl">Scale</label><select class="fs" id="msc"><option value="">Unknown</option>'+scaOpts+'</select></div><div class="fg"><label class="fl">Source</label><select class="fs" id="msrc"><option value="">Select...</option>'+srcOpts+'</select></div></div>'
    +'<div class="frow"><div class="fg"><label class="fl">Next Action</label><select class="fs" id="mna"><option value="">Select...</option>'+naOpts+'</select></div><div class="fg"><label class="fl">Market Interest (comma separated)</label><input class="fi" id="mmi" placeholder="Mexico Entry, USMCA, E-commerce..."/></div></div>'
    +'<div class="fsec">Contact Info</div>'
    +'<div class="frow"><div class="fg"><label class="fl">WeChat</label><input class="fi" id="mwc" placeholder="WeChat ID / 微信号"/></div><div class="fg"><label class="fl">WhatsApp</label><input class="fi" id="mwa" placeholder="+1 555 000 0000"/></div></div>'
    +'<div class="frow"><div class="fg"><label class="fl">Email</label><input class="fi" id="mem" placeholder="email@company.com"/></div><div class="fg"><label class="fl">Phone</label><input class="fi" id="mph" placeholder="+86 / +52..."/></div></div>'
    +'<div class="frow"><div class="fg"><label class="fl">LinkedIn</label><input class="fi" id="mli" placeholder="linkedin.com/in/..."/></div><div class="fg"><label class="fl">Other Contact</label><input class="fi" id="mot" placeholder="Telegram, Line, etc."/></div></div>'
    +'<div class="fsec">Business Details</div>'
    +'<div class="fg"><label class="fl">Description / Notes</label><textarea class="fta" id="md" style="min-height:55px" placeholder="Who are they, what they want, context..."></textarea></div>'
    +'<div class="frow"><div class="fg"><label class="fl">Offers (comma separated)</label><input class="fi" id="mof" placeholder="Auto parts, CNC machining..."/></div><div class="fg"><label class="fl">Needs (comma separated)</label><input class="fi" id="mnd" placeholder="Mexico distributor, Customs broker..."/></div></div>'
    +'<div class="mfoot" style="padding:13px 0 0;border-top:1px solid var(--border);margin-top:10px;display:flex;gap:8px;justify-content:flex-end">'
    +'<button class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="saveManual()">Save Contact</button></div>';
}

function setParseMode(mode){
  S.parseMode=mode;
  var mc=document.getElementById('mcontent');if(mc)mc.innerHTML=addInner();
  if(mode==='text'){setTimeout(function(){var ta=document.getElementById('pta');if(ta){ta.focus();if(S.parseRaw)ta.value=S.parseRaw}},30)}
}

// ── File handling ──
function handleFileDrop(e){
  e.preventDefault();
  document.getElementById('drop-zone').classList.remove('drag');
  var file=e.dataTransfer.files[0];
  if(file)processFile(file);
}
function handleFileSelect(input){var file=input.files[0];if(file)processFile(file)}
function processFile(file){
  if(file.size>4*1024*1024){toast('File too large. Max 4MB.');return}
  S.pendingFile=file;
  var prev=document.getElementById('file-preview');
  if(prev)prev.innerHTML='<div class="file-preview"><span style="font-size:18px">'+(file.type==='application/pdf'?'📄':'🖼️')+'</span><span class="fn">'+h(file.name)+'</span><span class="fs2">'+Math.round(file.size/1024)+'KB</span><button class="btn btn-ghost btn-sm" onclick="S.pendingFile=null;document.getElementById(\'file-preview\').innerHTML=\'\';document.getElementById(\'file-ext-btn\').style.display=\'none\'">&#215;</button></div>';
  var btn=document.getElementById('file-ext-btn');
  if(btn)btn.style.display='inline-flex';
}

async function doExtractFile(){
  var filesToProcess=(S.pendingFiles&&S.pendingFiles.length)?S.pendingFiles:(S.pendingFile?[S.pendingFile]:null);
  if(!filesToProcess||!filesToProcess.length){toast('Select a file first.');return}
  var btn=document.getElementById('file-ext-btn');
  if(btn){btn.disabled=true;btn.innerHTML='<span class="spin spin-d"></span> Extracting...'}
  try{
    var reader=new FileReader();
    reader.onload=async function(e){
      var base64=e.target.result.split(',')[1];
      var mediaType=S.pendingFile.type;
      var content;
      if(mediaType==='application/pdf'){
        content=[{type:'document',source:{type:'base64',media_type:'application/pdf',data:base64}},{type:'text',text:PARSE_SYS+'\n\nExtract all business contacts from this document.'}];
      } else {
        content=[{type:'image',source:{type:'base64',media_type:mediaType,data:base64}},{type:'text',text:PARSE_SYS+'\n\nExtract all business contacts visible in this image (business card, screenshot, document photo, etc.).'}];
      }
      var r=await api('claude','POST',{max_tokens:1200,messages:[{role:'user',content:content}]});
      if(r.error)throw new Error(r.error.message||JSON.stringify(r.error));
      var txt=(r.content||[]).filter(function(b){return b.type==='text'}).map(function(b){return b.text}).join('');
      txt=txt.replace(/```json|```/g,'').trim();
      var parsed;
      try{parsed=JSON.parse(txt)}catch(err){var s2=txt.indexOf('{'),en2=txt.lastIndexOf('}');if(s2!==-1&&en2>s2)parsed=JSON.parse(txt.slice(s2,en2+1));else throw new Error('Could not parse response')}
      S.parsed=(parsed.contacts||[]).map(function(c){
          return normalizeParsed(c);
        });
      var mc=document.getElementById('mcontent');if(mc)mc.innerHTML=addInner();
    };
    reader.onerror=function(){toast('Error reading file.');if(btn){btn.disabled=false;btn.innerHTML='Extract from file &rarr;'}};
    reader.readAsDataURL(S.pendingFile);
  }catch(e){toast('Error: '+(e&&e.message?e.message:JSON.stringify(e)));if(btn){btn.disabled=false;btn.innerHTML='Extract from file &rarr;'}}
}

async function doExtract(){
  var text=(document.getElementById('pta')||{}).value||S.parseRaw;text=text.trim();
  if(!text){toast('Paste some text first.');return}
  var btn=document.getElementById('ext-btn');
  if(btn){btn.disabled=true;btn.innerHTML='<span class="spin spin-d"></span> Extracting...'}
  try{
    var r=await callClaude(PARSE_SYS,text,2000);
    S.parsed=(r.contacts||[]).map(function(c){
      return normalizeParsed(c);
    });
    S.parseRaw=text;
    var mc=document.getElementById('mcontent');if(mc)mc.innerHTML=addInner();
  }catch(e){toast('Error: '+(e&&e.message?e.message:JSON.stringify(e)))}
  if(btn){btn.disabled=false;btn.innerHTML='Extract from text &rarr;'}
}

function parsedReview(){
  var cards=(S.parsed||[]).map(function(c,i){
    var rg=REGIONS[c.region]||{color:'#64748b'};
    var contacts=[c.wechat?'WeChat: '+c.wechat:'',c.whatsapp?'WA: '+c.whatsapp:'',c.email||'',c.phone||''].filter(Boolean).join(' &bull; ');
    var offers=(c.offers||[]).map(function(o){return'<span class="offer-tag">'+h(o)+'</span>'}).join('');
    var needs=(c.needs||[]).map(function(n){return'<span class="need-tag">'+h(n)+'</span>'}).join('');
    var mi=Array.isArray(c.marketInterest)?c.marketInterest.join(', '):(c.marketInterest||'');
    return'<div class="pc" style="border-left:3px solid '+rg.color+'">'
      +'<div class="pc-head"><div class="pc-name"><strong>'+h(c.name||'Unknown')+'</strong>'+(c.title?'<span style="color:var(--text2);font-size:12px"> &bull; '+h(c.title)+'</span>':'')+(c.company?'<div style="font-size:12px;color:var(--blue2);font-weight:600;margin-top:1px">'+h(c.company)+'</div>':'')+(getSectors(c).length?'<div class="sector-tags" style="margin-top:3px">'+getSectors(c).map(function(s){return'<span class="sector-tag">'+h(s)+'</span>'}).join('')+'</div>':'')+'</div>'
      +'<div class="pc-ctrls">'
      +'<select onchange="updP('+i+',\'region\',this.value)"><option value="china" '+(c.region==='china'?'selected':'')+'>China</option><option value="mexico" '+(c.region==='mexico'?'selected':'')+'>Mexico</option><option value="north_america" '+(c.region==='north_america'?'selected':'')+'>N. America</option><option value="others" '+(c.region==='others'?'selected':'')+'>Others</option></select>'
      +'<select onchange="updP('+i+',\'stage\',this.value)"><option value="exploring" '+(c.stage==='exploring'?'selected':'')+'>Exploring</option><option value="active" '+(c.stage==='active'?'selected':'')+'>Active</option><option value="ready" '+(c.stage==='ready'?'selected':'')+'>Ready</option></select>'
      +'<select onchange="updP('+i+',\'priority\',this.value)"><option value="low" '+(c.priority==='low'?'selected':'')+'>Low</option><option value="medium" '+(c.priority==='medium'?'selected':'')+'>Medium</option><option value="high" '+(c.priority==='high'?'selected':'')+'>High</option></select>'
      +'</div></div>'
      +(contacts?'<div class="pc-contacts">'+contacts+'</div>':'')
      +(c.description?'<div class="pc-desc">'+h(c.description)+'</div>':'')
      +(c.intent?'<div style="font-size:11px;color:var(--text2);margin-bottom:3px">Intent: <strong>'+h(c.intent)+'</strong>'+(mi?' &bull; Markets: '+h(mi):'')+'</div>':'')
      +(c.budget&&c.budget!=='Unknown'?'<div style="font-size:11px;color:var(--text3);margin-bottom:4px">Budget: '+h(c.budget)+' &bull; Scale: '+h(c.scale||'?')+'</div>':'')
      +(offers||needs?'<div style="margin-top:4px">'+offers+needs+'</div>':'')
      +'</div>';
  }).join('');
  return'<p style="font-size:12px;color:var(--text2);margin-bottom:12px">Found <strong>'+(S.parsed||[]).length+'</strong> contact'+(((S.parsed||[]).length!==1)?'s':'')+'. Review and confirm:</p>'
    +cards
    +'<div style="display:flex;gap:8px;margin-top:14px"><button class="btn btn-primary" onclick="confirmAdd()">Save All</button><button class="btn" onclick="S.parsed=null;setParseMode(S.parseMode)">Back</button></div>';
}

function updP(i,f,v){if(S.parsed&&S.parsed[i])S.parsed[i][f]=v}
function refreshAddContent(){var mc=document.getElementById('mcontent');if(mc)mc.innerHTML=addInner();setTimeout(function(){var ta=document.getElementById('pta');if(ta&&S.parseRaw)ta.value=S.parseRaw},30)}

async function confirmAdd(){
  if(!S.parsed||!S.parsed.length)return;
  var toAdd=S.parsed.map(function(c){return Object.assign({},c,{id:uid(),dateAdded:new Date().toISOString().slice(0,10)})});
  S.contacts=S.contacts.concat(toAdd);closeModal();renderApp();
  try{for(var i=0;i<toAdd.length;i++)await api('contacts','POST',{action:'upsert',contact:toAdd[i]});showSaved();}
  catch(e){var ids=new Set(toAdd.map(function(c){return c.id}));S.contacts=S.contacts.filter(function(c){return!ids.has(c.id)});toast('Save failed: '+e.message);renderApp()}
}

async function saveManual(){
  var name=(document.getElementById('mn')||{}).value||'';
  var co=(document.getElementById('mc')||{}).value||'';
  if(!name.trim()&&!co.trim()){toast('Enter a name or company.');return}
  var parse=function(s){return(s||'').split(',').map(function(x){return x.trim()}).filter(Boolean)};
  var mi=parse((document.getElementById('mmi')||{}).value);
  var c={id:uid(),name:name.trim(),title:(document.getElementById('mt')||{}).value||'',company:co.trim(),companyType:(document.getElementById('mct')||{}).value||'',website:(document.getElementById('mw')||{}).value||'',region:(document.getElementById('mr')||{}).value||'china',sector:getSelectedSectors('ms-chips'),stage:(document.getElementById('mst')||{}).value||'exploring',priority:(document.getElementById('mpr')||{}).value||'low',intent:(document.getElementById('mint')||{}).value||'',relationship:(document.getElementById('mrel')||{}).value||'',language:(document.getElementById('mlng')||{}).value||'',marketInterest:mi,nextAction:(document.getElementById('mna')||{}).value||'',budget:(document.getElementById('mbu')||{}).value||'Unknown',scale:(document.getElementById('msc')||{}).value||'Unknown',source:(document.getElementById('msrc')||{}).value||'',wechat:(document.getElementById('mwc')||{}).value||'',whatsapp:(document.getElementById('mwa')||{}).value||'',email:(document.getElementById('mem')||{}).value||'',phone:(document.getElementById('mph')||{}).value||'',linkedin:(document.getElementById('mli')||{}).value||'',otherContact:(document.getElementById('mot')||{}).value||'',description:(document.getElementById('md')||{}).value||'',offers:parse((document.getElementById('mof')||{}).value),needs:parse((document.getElementById('mnd')||{}).value),dateAdded:new Date().toISOString().slice(0,10),lastContact:'',followUpDate:'',followUpNote:''};
  S.contacts.push(c);closeModal();renderApp();
  try{await api('contacts','POST',{action:'upsert',contact:c});showSaved()}
  catch(e){S.contacts=S.contacts.filter(function(x){return x.id!==c.id});toast('Save failed: '+e.message);renderApp()}
}

// ── Edit ──
function editC(id){
  var c=S.contacts.find(function(x){return x.id===id});if(!c)return;S.editing=c;
  var mk=function(arr,cur){return arr.map(function(s){if(s.startsWith('—'))return'<option value="" disabled>'+h(s)+'</option>';return'<option value="'+hq(s)+'" '+(s===cur?'selected':'')+'>'+h(s)+'</option>'}).join('')};
  var secOpts=SECTORS.map(function(s){return'<option value="'+hq(s)+'" '+(c.sector===s?'selected':'')+'>'+h(s)+'</option>'}).join('');
  var ctOpts=CTYPES.map(function(s){return'<option value="'+hq(s)+'" '+(c.companyType===s?'selected':'')+'>'+h(s)+'</option>'}).join('');
  var mi=Array.isArray(c.marketInterest)?c.marketInterest.join(', '):(c.marketInterest||'');
  showModal('<div class="modal" onclick="event.stopPropagation()">'
    +'<div class="mhd"><h2>Edit Contact</h2><div class="sub">'+h(c.name||c.company||'')+'</div><button class="ibt" onclick="closeModal()" style="font-size:18px">&#215;</button></div>'
    +'<div class="mbody">'
    +'<div class="fsec">Identity</div>'
    +'<div class="frow"><div class="fg"><label class="fl">Name</label><input class="fi" id="en" value="'+hq(c.name||'')+'"/></div><div class="fg"><label class="fl">Title</label><input class="fi" id="et" value="'+hq(c.title||'')+'"/></div></div>'
    +'<div class="frow"><div class="fg"><label class="fl">Company</label><input class="fi" id="ec" value="'+hq(c.company||'')+'"/></div><div class="fg"><label class="fl">Type</label><select class="fs" id="ect"><option value="">Select...</option>'+ctOpts+'</select></div><div class="fg"><label class="fl">Website</label><input class="fi" id="ew" value="'+hq(c.website||'')+'"/></div></div>'
    +'<div class="fsec">Classification</div>'
    +'<div class="frow"><div class="fg"><label class="fl">Region</label><select class="fs" id="er"><option value="china" '+(c.region==='china'?'selected':'')+'>China</option><option value="mexico" '+(c.region==='mexico'?'selected':'')+'>Mexico</option><option value="north_america" '+(c.region==='north_america'?'selected':'')+'>N. America</option><option value="others" '+(c.region==='others'?'selected':'')+'>Others</option></select></div></div>'
    +'<div class="fg"><label class="fl">Sector (select all that apply)</label>'+renderSectorChips('es-chips', getSectors(c))+'</div>'
    +'<div class="frow"><div class="fg" style="display:none"><label class="fl">Sector</label><select class="fs" id="es"></select></div><div class="fg"><label class="fl">Stage</label><select class="fs" id="est"><option value="exploring" '+(c.stage==='exploring'?'selected':'')+'>Exploring</option><option value="active" '+(c.stage==='active'?'selected':'')+'>Active</option><option value="ready" '+(c.stage==='ready'?'selected':'')+'>Ready</option></select></div><div class="fg"><label class="fl">Priority</label><select class="fs" id="epr"><option value="low" '+(c.priority==='low'?'selected':'')+'>Low</option><option value="medium" '+(c.priority==='medium'?'selected':'')+'>Medium</option><option value="high" '+(c.priority==='high'?'selected':'')+'>High</option></select></div></div>'
    +'<div class="frow"><div class="fg"><label class="fl">Intent</label><select class="fs" id="eint"><option value="">Select...</option>'+mk(INTENTS,c.intent)+'</select></div><div class="fg"><label class="fl">Relationship</label><select class="fs" id="erel"><option value="">Select...</option>'+mk(RELATIONSHIPS,c.relationship)+'</select></div><div class="fg"><label class="fl">Language</label><select class="fs" id="elng"><option value="">Select...</option>'+mk(LANGUAGES,c.language)+'</select></div></div>'
    +'<div class="frow"><div class="fg"><label class="fl">Budget</label><select class="fs" id="ebu"><option value="">Unknown</option>'+BUDGETS.map(function(s){return'<option value="'+hq(s)+'" '+(c.budget===s?'selected':'')+'>'+h(s)+'</option>'}).join('')+'</select></div><div class="fg"><label class="fl">Scale</label><select class="fs" id="esc"><option value="">Unknown</option>'+SCALES.map(function(s){return'<option value="'+hq(s)+'" '+(c.scale===s?'selected':'')+'>'+h(s)+'</option>'}).join('')+'</select></div><div class="fg"><label class="fl">Source</label><select class="fs" id="esrc"><option value="">Select...</option>'+mk(SOURCES,c.source)+'</select></div></div>'
    +'<div class="frow"><div class="fg"><label class="fl">Next Action</label><select class="fs" id="ena"><option value="">Select...</option>'+mk(NEXT_ACTIONS,c.nextAction)+'</select></div><div class="fg"><label class="fl">Market Interest</label><input class="fi" id="emi" value="'+hq(mi)+'"/></div></div>'
    +followUpFieldsHtml(c)
    +'<div class="fsec">Contact Info</div>'
    +'<div class="frow"><div class="fg"><label class="fl">WeChat</label><input class="fi" id="ewc" value="'+hq(c.wechat||'')+'"/></div><div class="fg"><label class="fl">WhatsApp</label><input class="fi" id="ewa" value="'+hq(c.whatsapp||'')+'"/></div></div>'
    +'<div class="frow"><div class="fg"><label class="fl">Email</label><input class="fi" id="eem" value="'+hq(c.email||'')+'"/></div><div class="fg"><label class="fl">Phone</label><input class="fi" id="eph" value="'+hq(c.phone||'')+'"/></div></div>'
    +'<div class="frow"><div class="fg"><label class="fl">LinkedIn</label><input class="fi" id="eli" value="'+hq(c.linkedin||'')+'"/></div><div class="fg"><label class="fl">Other</label><input class="fi" id="eot" value="'+hq(c.otherContact||'')+'"/></div></div>'
    +'<div class="fsec">Business Details</div>'
    +'<div class="fg"><label class="fl">Description</label><textarea class="fta" id="ed" style="min-height:55px">'+h(c.description||'')+'</textarea></div>'
    +'<div class="frow"><div class="fg"><label class="fl">Offers</label><input class="fi" id="eof" value="'+hq((c.offers||[]).join(', '))+'"/></div><div class="fg"><label class="fl">Needs</label><input class="fi" id="end2" value="'+hq((c.needs||[]).join(', '))+'"/></div></div>'
    +'</div>'
    +'<div class="mfoot"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="saveEdit()">Save Changes</button></div></div>');
}

async function saveEdit(){
  var c=S.editing;if(!c)return;
  var parse=function(s){return(s||'').split(',').map(function(x){return x.trim()}).filter(Boolean)};
  function v(id){return(document.getElementById(id)||{}).value||''}
  var orig=Object.assign({},c);
  Object.assign(c,{name:v('en'),title:v('et'),company:v('ec'),companyType:v('ect'),website:v('ew'),region:v('er'),sector:getSelectedSectors('es-chips'),stage:v('est'),priority:v('epr'),intent:v('eint'),relationship:v('erel'),language:v('elng'),marketInterest:parse(v('emi')),nextAction:v('ena'),budget:v('ebu'),scale:v('esc'),source:v('esrc'),wechat:v('ewc'),whatsapp:v('ewa'),email:v('eem'),phone:v('eph'),linkedin:v('eli'),otherContact:v('eot'),description:v('ed'),offers:parse(v('eof')),needs:parse(v('end2')),lastContact:v('flc'),followUpDate:v('ffud'),followUpNote:v('ffun')});
  closeModal();renderApp();
  try{await api('contacts','POST',{action:'upsert',contact:c});showSaved()}
  catch(e){Object.assign(c,orig);toast('Save failed: '+e.message);renderApp()}
}

// ── Delete ──
async function delC(id){
  if(!confirm('Delete this contact and their matches?'))return;
  var prev=S.contacts.slice(),prevM=S.matches.slice();
  S.contacts=S.contacts.filter(function(c){return c.id!==id});
  S.matches=S.matches.filter(function(m){return m.idA!==id&&m.idB!==id});
  delete S.expanded[id];renderApp();
  try{await api('contacts','POST',{action:'delete',id:id});showSaved()}
  catch(e){S.contacts=prev;S.matches=prevM;toast('Delete failed: '+e.message);renderApp()}
}
async function delM(id){
  var prev=S.matches.slice();
  S.matches=S.matches.filter(function(m){return m.id!==id});
  delete S.mExpanded[id];renderContent();
  try{await api('matches','POST',{action:'delete',id:id});showSaved()}
  catch(e){S.matches=prev;toast('Delete failed: '+e.message);renderContent()}
}
async function updMStatus(id,status){
  var m=S.matches.find(function(x){return x.id===id});if(!m)return;
  var prev=m.status;m.status=status;
  try{await api('matches','POST',{action:'update_status',id:id,status:status});showSaved()}
  catch(e){m.status=prev;toast('Update failed: '+e.message)}
}

// ── Export ──
function toggleDropMenu(){
  S.exportOpen=!S.exportOpen;
  var m=document.getElementById('exp-menu');if(m)m.className='drop-menu'+(S.exportOpen?' open':'');
}
document.addEventListener('click',function(e){
  var drop=document.getElementById('exp-drop');
  if(drop&&!drop.contains(e.target)){S.exportOpen=false;var m=document.getElementById('exp-menu');if(m)m.className='drop-menu'}
});

async function downloadExcel(){
  S.exportOpen=false;var m=document.getElementById('exp-menu');if(m)m.className='drop-menu';
  toast('Generating Excel...',5000);
  try{
    var res=await fetch('/api/export',{headers:{'Authorization':'Bearer '+(S.session||'')}});
    if(!res.ok)throw new Error('Export failed: '+res.statusText);
    var blob=await res.blob();
    var url=URL.createObjectURL(blob);
    var a=document.createElement('a');a.href=url;a.download='synersage-crm-'+new Date().toISOString().slice(0,10)+'.xlsx';a.click();
    URL.revokeObjectURL(url);toast('Excel downloaded.');
  }catch(e){toast('Export error: '+e.message)}
}

function downloadJSON(){
  S.exportOpen=false;var m=document.getElementById('exp-menu');if(m)m.className='drop-menu';
  var data={version:3,app:'SynerSage CRM',exportedAt:new Date().toISOString(),contacts:S.contacts,matches:S.matches};
  var blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  var url=URL.createObjectURL(blob);
  var a=document.createElement('a');a.href=url;a.download='synersage-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();
  URL.revokeObjectURL(url);toast('Backup downloaded.');
}
function triggerImport(){S.exportOpen=false;document.getElementById('import-file').click()}
async function restoreJSON(input){
  var file=input.files[0];if(!file)return;
  var reader=new FileReader();
  reader.onload=async function(e){
    try{
      var data=JSON.parse(e.target.result);
      var contacts=data.contacts||[];var matches=data.matches||[];
      if(!confirm('Import '+contacts.length+' contacts and '+matches.length+' matches? (Merges, no overwrite)'))return;
      toast('Importing...',5000);
      await api('contacts','POST',{action:'import',contacts:contacts});
      await api('matches','POST',{action:'import',matches:matches});
      var results=await Promise.all([api('contacts'),api('matches')]);
      S.contacts=results[0]||[];S.matches=results[1]||[];
      renderApp();toast('Import complete!');
    }catch(err){toast('Error: '+(err&&err.message?err.message:JSON.stringify(err)))}
  };
  reader.readAsText(file);input.value='';
}

// ── Helpers ──
function count(r){return S.contacts.filter(function(c){return c.region===r}).length}
function setTab(t){S.tab=t;S.expanded={};S.mExpanded={};S.projExpanded={};renderApp()}
var _searchDebounce;
function setF(k,v){
  S.filters[k]=v;
  if(k==='q'){
    // For search: just update content, keep the input alive, debounce
    clearTimeout(_searchDebounce);
    _searchDebounce=setTimeout(function(){renderContent();},220);
    return;
  }
  renderFilters();renderContent();
}
function setMF(v){S.mFilter=v;renderFilters();renderContent()}
function clearF(){S.filters={q:'',region:'all',sector:'all',stage:'all',priority:'all'};renderFilters();renderContent()}
function showModal(html){var ov=document.getElementById('overlay');if(!ov)return;ov.innerHTML=html;ov.style.display='flex'}
function closeModal(){var ov=document.getElementById('overlay');if(ov){ov.style.display='none';ov.innerHTML=''}S.editing=null;S.parsed=null}
function overlayClick(e){if(e.target===document.getElementById('overlay'))closeModal()}
document.addEventListener('keydown',function(e){
  if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){var ta=document.getElementById('pta');if(ta&&document.activeElement===ta)doExtract()}
  if(e.key==='Escape')closeModal();
});


// ── Enrich Contact with Web Search ──
function openEnrich(id) {
  var contact = S.contacts.find(function(x){ return x.id === id; });
  if (!contact) return;
  S.enrichTarget = contact;

  var knownInfo = [
    contact.name, contact.title, contact.company,
    REGIONS[contact.region] ? REGIONS[contact.region].label : contact.region,
    contact.sector
  ].filter(Boolean).join(', ');

  showModal(
    '<div class="modal" onclick="event.stopPropagation()">'
    + '<div class="mhd"><h2>Enrich &uarr; Contact</h2>'
    + '<div class="sub">Web search to find more info on ' + h(contact.name || contact.company || '') + '</div>'
    + '<button class="ibt" onclick="closeModal()" style="font-size:18px">&#215;</button></div>'
    + '<div class="mbody">'
    + '<div style="background:var(--bg2);border:1px solid var(--border);border-radius:var(--r);padding:10px 12px;margin-bottom:16px;font-size:12px">'
    + '<div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--text3);margin-bottom:5px">Searching for</div>'
    + '<strong>' + h(contact.name || '') + '</strong>'
    + (contact.company ? ' &bull; ' + h(contact.company) : '')
    + (contact.title ? ' &bull; ' + h(contact.title) : '')
    + '</div>'
    + '<div class="fg"><label class="fl">Additional context to narrow the search</label>'
    + '<textarea class="fta" id="enrich-ctx" style="min-height:80px" placeholder="Examples:&#10;&#10;• Based in Shenzhen, automotive sector&#10;• She attended the Monterrey trade fair last November&#10;• Looking for his LinkedIn, he works in EV supply chain&#10;• This is the CEO not the sales rep&#10;• Founder of of a logistics startup in CDMX"></textarea>'
    + '<p class="tip">Be specific — the more context you add, the more accurate the search results</p></div>'
    + '</div>'
    + '<div class="mfoot">'
    + '<button class="btn" onclick="closeModal()">Cancel</button>'
    + '<button class="btn btn-primary" id="enrich-btn" onclick="runEnrich()">&#128269; Search &amp; Enrich</button>'
    + '</div></div>'
  );
  setTimeout(function(){ var ta = document.getElementById('enrich-ctx'); if(ta) ta.focus(); }, 80);
}

async function runEnrich() {
  var contact = S.enrichTarget;
  if (!contact) return;
  var ctx = (document.getElementById('enrich-ctx') || {}).value || '';
  var btn = document.getElementById('enrich-btn');
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin spin-d"></span> Searching...'; }

  var sys = 'You are enriching a business contact profile using web search. Search for this person and return factual information only. Return ONLY valid JSON.\n\nJSON schema:\n{"found":true,"confidence":"high|medium|low","enriched":{"title":"","company":"","website":"","linkedin":"","email":"","description":"2-3 sentences about who they are","companyType":"","sector":"","scale":"","offers":[""],"notes":"any additional context found"},"searchSummary":"1 sentence on what you found and from where"}\n\nOnly include fields where you found real information. Do not guess or fabricate. If you cannot find the person, set found=false.';

  var userMsg = 'Contact to enrich:\n'
    + 'Name: ' + (contact.name || '') + '\n'
    + 'Title: ' + (contact.title || '') + '\n'
    + 'Company: ' + (contact.company || '') + '\n'
    + 'Region: ' + (REGIONS[contact.region] ? REGIONS[contact.region].label : (contact.region || '')) + '\n'
    + 'Sector: ' + (contact.sector || '') + '\n'
    + (ctx ? '\nAdditional context: ' + ctx : '');

  try {
    var r = await api('claude', 'POST', {
      max_tokens: 1000,
      tools: [{ type: 'web_search_20250305', name: 'web_search' }],
      system: sys,
      messages: [{ role: 'user', content: userMsg }]
    });

    if (r.error) throw new Error(r.error.message || JSON.stringify(r.error));

    // Extract text from response (web search responses may have multiple content blocks)
    var txt = (r.content || []).filter(function(b){ return b.type === 'text'; }).map(function(b){ return b.text; }).join('');
    txt = txt.replace(/```json|```/g, '').trim();

    var parsed;
    try { parsed = JSON.parse(txt); }
    catch(e) {
      var s2 = txt.indexOf('{'), en2 = txt.lastIndexOf('}');
      if (s2 !== -1 && en2 > s2) parsed = JSON.parse(txt.slice(s2, en2+1));
      else throw new Error('Could not parse response');
    }

    if (!parsed.found) {
      if (btn) { btn.disabled = false; btn.innerHTML = '&#128269; Search &amp; Enrich'; }
      // Show not found in modal
      var mc = document.querySelector('.mbody');
      if (mc) {
        mc.innerHTML += '<div style="margin-top:14px;padding:12px;background:var(--amber-bg);border:1px solid var(--amber-border);border-radius:var(--r);font-size:12px;color:var(--amber)">'
          + '<strong>Not found</strong> — Could not find clear information for this contact online. '
          + (parsed.searchSummary || '') + '</div>';
      }
      return;
    }

    // Show enrichment results
    showEnrichResults(contact, parsed);

  } catch(e) {
    if (btn) { btn.disabled = false; btn.innerHTML = '&#128269; Search &amp; Enrich'; }
    toast('Search error: ' + e.message);
  }
}

function showEnrichResults(contact, parsed) {
  var enriched = parsed.enriched || {};
  var fields = [
    { key: 'title',       label: 'Title / Role',   current: contact.title },
    { key: 'company',     label: 'Company',        current: contact.company },
    { key: 'website',     label: 'Website',        current: contact.website },
    { key: 'linkedin',    label: 'LinkedIn',       current: contact.linkedin },
    { key: 'email',       label: 'Email',          current: contact.email },
    { key: 'companyType', label: 'Company Type',   current: contact.companyType },
    { key: 'sector',      label: 'Sector',         current: contact.sector },
    { key: 'scale',       label: 'Scale',          current: contact.scale },
    { key: 'description', label: 'Description',    current: contact.description },
  ];

  var rows = fields
    .filter(function(f){ return enriched[f.key] && enriched[f.key] !== f.current; })
    .map(function(f, i){
      return '<div style="display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-bottom:1px solid var(--border)">'
        + '<input type="checkbox" id="ef-' + i + '" data-key="' + f.key + '" checked style="margin-top:2px;width:13px;height:13px;cursor:pointer;flex-shrink:0"/>'
        + '<div style="flex:1;min-width:0">'
        + '<div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--text3);margin-bottom:2px">' + h(f.label) + '</div>'
        + (f.current ? '<div style="font-size:11px;color:var(--text3);margin-bottom:2px;text-decoration:line-through">' + h(f.current) + '</div>' : '')
        + '<div style="font-size:12px;font-weight:600;color:var(--text)">' + h(enriched[f.key]) + '</div>'
        + '</div></div>';
    });

  // Offers
  var offerRows = '';
  if (enriched.offers && enriched.offers.length) {
    offerRows = '<div style="display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-bottom:1px solid var(--border)">'
      + '<input type="checkbox" id="ef-offers" checked style="margin-top:2px;width:13px;height:13px;cursor:pointer;flex-shrink:0"/>'
      + '<div><div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--text3);margin-bottom:3px">Offers (add to existing)</div>'
      + '<div>' + enriched.offers.map(function(o){ return '<span class="offer-tag">' + h(o) + '</span>'; }).join('') + '</div>'
      + '</div></div>';
  }

  // Notes
  var notesRow = '';
  if (enriched.notes) {
    notesRow = '<div style="margin-top:10px;padding:8px 10px;background:var(--bg2);border-radius:var(--r);font-size:12px;color:var(--text2)">'
      + '<strong>Notes from search: </strong>' + h(enriched.notes) + '</div>';
  }

  var content = (rows.length || offerRows)
    ? '<div style="margin-bottom:6px;font-size:12px;color:var(--text2)">Found <strong>' + (rows.length + (offerRows ? 1 : 0)) + '</strong> field(s) to update. Uncheck any you want to skip:</div>'
      + rows.join('') + offerRows + notesRow
      + '<div style="display:flex;gap:8px;margin-top:16px">'
      + '<button class="btn btn-primary" onclick=\"applyEnrichment()\">'
      + '<button class="btn" onclick="closeModal()">Cancel</button></div>'
    : '<div style="padding:14px;background:var(--bg2);border-radius:var(--r);font-size:12px;color:var(--text2)">Search completed but no new fields found beyond what you already have.</div>'
      + (notesRow || '')
      + '<div style="margin-top:12px"><button class="btn" onclick="closeModal()">Close</button></div>';

  showModal(
    '<div class="modal" onclick="event.stopPropagation()">'
    + '<div class="mhd"><h2>Enrich &uarr;ment Results</h2>'
    + '<div class="sub">' + h(parsed.searchSummary || '') + ' &bull; Confidence: ' + h(parsed.confidence || '') + '</div>'
    + '<button class="ibt" onclick="closeModal()" style="font-size:18px">&#215;</button></div>'
    + '<div class="mbody">' + content + '</div></div>'
  );

  // Store enriched data for applyEnrichment
  S.enrichData = enriched;
  S.enrichFields = fields;
}

async function applyEnrichment() {
  var enriched = S.enrichData || {};
  var contact = S.enrichTarget;
  if (!contact) return;

  // Apply checked fields
  var allFields = ['title','company','website','linkedin','email','companyType','sector','scale','description'];
  allFields.forEach(function(key, i) {
    var cb = document.getElementById('ef-' + i);
    if (cb && cb.checked && enriched[key]) {
      contact[key] = enriched[key];
    }
  });

  // Offers — merge with existing
  var offersCb = document.getElementById('ef-offers');
  if (offersCb && offersCb.checked && enriched.offers && enriched.offers.length) {
    var existing = new Set(contact.offers || []);
    enriched.offers.forEach(function(o){ existing.add(o); });
    contact.offers = Array.from(existing);
  }

  closeModal();
  renderApp();
  try {
    await api('contacts', 'POST', { action: 'upsert', contact: contact });
    showSaved();
    toast('Contact enriched!');
  } catch(e) {
    toast('Save failed: ' + e.message);
  }
}

// ══════════════════════════════════════════════
// FOLLOW-UP BAR
// ══════════════════════════════════════════════
function renderFollowUpBar(){
  var bar=document.getElementById('followup-bar');
  if(!bar)return;
  if(S.tab!=='contacts'&&S.tab!=='matches'){bar.innerHTML='';return}
  var today=new Date().toISOString().slice(0,10);
  var due=S.contacts.filter(function(c){
    return c.followUpDate&&c.followUpDate<=today;
  });
  if(!due.length){bar.innerHTML='';return}
  var items=due.slice(0,5).map(function(c){
    return'<span class="followup-item" onclick="scrollToContact(\''+c.id+'\')">'+h(c.name||c.company||'?')+'</span>';
  }).join('');
  var more=due.length>5?'<span style="font-size:11px;color:#c2410c"> +'+( due.length-5)+' more</span>':'';
  bar.innerHTML='<div class="followup-bar"><strong>Follow-up today ('+due.length+'):</strong> '+items+more+'<button class="btn btn-ghost btn-sm" style="margin-left:auto;font-size:11px" onclick="dismissFollowUps()">Dismiss all</button></div>';
}

function scrollToContact(id){
  setTab('contacts');
  S.expanded[id]=true;
  setTimeout(function(){
    var el=document.getElementById('exp-'+id);
    if(el)el.scrollIntoView({behavior:'smooth',block:'center'});
  },300);
}

function dismissFollowUps(){
  var today=new Date().toISOString().slice(0,10);
  var toUpdate=S.contacts.filter(function(c){return c.followUpDate&&c.followUpDate<=today});
  toUpdate.forEach(function(c){c.followUpDate='';});
  Promise.all(toUpdate.map(function(c){return api('contacts','POST',{action:'upsert',contact:c})}))
    .then(function(){renderFollowUpBar();}).catch(function(){});
}

// ══════════════════════════════════════════════
// MATCH NOTES
// ══════════════════════════════════════════════
function matchNotesHtml(m){
  var notes=m.notes||[];
  var noteList=notes.length?'<div class="notes-list">'+notes.map(function(n){
    return'<div class="note-item"><div class="note-text">'+h(n.text)+'</div>'
      +'<div class="note-meta"><span>'+h((n.date||'').slice(0,10))+'</span>'
      +'<button class="btn btn-ghost btn-sm" style="font-size:10px;padding:1px 6px;color:var(--red)" onclick="deleteMatchNote(\''+hq(m.id)+'\',\''+hq(n.id||'')+'\')">Delete</button></div></div>';
  }).join('')+'</div>':'';
  return'<div style="margin-top:12px;border-top:1px solid var(--border);padding-top:12px">'
    +'<div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:var(--text3);margin-bottom:8px">Notes</div>'
    +noteList
    +'<div class="note-input-row">'
    +'<textarea id="note-input-'+hq(m.id)+'" placeholder="Record progress, agreements, next steps..." onkeydown="if((event.metaKey||event.ctrlKey)&&event.key===\'Enter\'){addMatchNote(\''+hq(m.id)+'\');event.preventDefault()}"></textarea>'
    +'<button class="btn btn-primary btn-sm" onclick="addMatchNote(\''+hq(m.id)+'\')">Add</button>'
    +'</div>'
    +'<p class="tip">Cmd+Enter to save</p>'
    +'</div>';
}

async function addMatchNote(matchId){
  var m=S.matches.find(function(x){return x.id===matchId});if(!m)return;
  var input=document.getElementById('note-input-'+matchId);
  var text=input?input.value.trim():'';
  if(!text)return;
  var note={id:Date.now().toString(36),text:text,date:new Date().toISOString()};
  m.notes=m.notes||[];
  m.notes.unshift(note);
  input.value='';
  renderContent();
  try{await api('matches','POST',{action:'upsert',match:m});showSaved();}
  catch(e){toast('Save error: '+e.message)}
}

async function deleteMatchNote(matchId,noteId){
  var m=S.matches.find(function(x){return x.id===matchId});if(!m)return;
  m.notes=(m.notes||[]).filter(function(n){return n.id!==noteId});
  renderContent();
  try{await api('matches','POST',{action:'upsert',match:m});showSaved();}
  catch(e){toast('Error: '+(e&&e.message?e.message:JSON.stringify(e)))}
}

// ══════════════════════════════════════════════
// ANALYTICS TAB
// ══════════════════════════════════════════════
function renderAnalytics(ct){
  var contacts=S.contacts;
  var matches=S.matches;

  // Source breakdown
  var sources={};
  contacts.forEach(function(c){var s=c.source||'Unknown';sources[s]=(sources[s]||0)+1});
  var srcEntries=Object.entries(sources).sort(function(a,b){return b[1]-a[1]}).slice(0,10);
  var srcMax=srcEntries.length?srcEntries[0][1]:1;
  var srcBars=srcEntries.map(function(e){
    return'<div class="bar-row"><span class="bar-label">'+h(e[0])+'</span>'
      +'<div class="bar-track"><div class="bar-fill" style="width:'+(e[1]/srcMax*100)+'%"></div></div>'
      +'<span class="bar-count">'+e[1]+'</span></div>';
  }).join('');

  // Stage breakdown
  var stages={exploring:0,active:0,ready:0};
  contacts.forEach(function(c){if(stages[c.stage]!==undefined)stages[c.stage]++});
  var stageMax=Math.max(stages.exploring,stages.active,stages.ready,1);
  var stageBars=['exploring','active','ready'].map(function(s){
    var label=s.charAt(0).toUpperCase()+s.slice(1);
    return'<div class="bar-row"><span class="bar-label">'+label+'</span>'
      +'<div class="bar-track"><div class="bar-fill" style="width:'+(stages[s]/stageMax*100)+'%;background:'+(s==='ready'?'var(--green)':s==='active'?'var(--blue)':'var(--text3)')+'"></div></div>'
      +'<span class="bar-count">'+stages[s]+'</span></div>';
  }).join('');

  // Region breakdown
  var regions={};
  contacts.forEach(function(c){var r=REGIONS[c.region]?REGIONS[c.region].label:(c.region||'Unknown');regions[r]=(regions[r]||0)+1});
  var regEntries=Object.entries(regions).sort(function(a,b){return b[1]-a[1]});
  var regMax=regEntries.length?regEntries[0][1]:1;
  var regBars=regEntries.map(function(e){
    return'<div class="bar-row"><span class="bar-label">'+h(e[0])+'</span>'
      +'<div class="bar-track"><div class="bar-fill" style="width:'+(e[1]/regMax*100)+'%"></div></div>'
      +'<span class="bar-count">'+e[1]+'</span></div>';
  }).join('');

  // Match status breakdown
  var mStatus={suggested:0,introduced:0,in_progress:0,closed:0};
  matches.forEach(function(m){if(mStatus[m.status]!==undefined)mStatus[m.status]++});
  var mMax=Math.max.apply(null,Object.values(mStatus).concat([1]));
  var mBars=Object.entries(MATCH_ST).map(function(e){
    var k=e[0],l=e[1];
    return'<div class="bar-row"><span class="bar-label">'+h(l)+'</span>'
      +'<div class="bar-track"><div class="bar-fill" style="width:'+(mStatus[k]/mMax*100)+'%"></div></div>'
      +'<span class="bar-count">'+mStatus[k]+'</span></div>';
  }).join('');

  // Priority breakdown
  var highC=contacts.filter(function(c){return c.priority==='high'}).length;
  var readyC=contacts.filter(function(c){return c.stage==='ready'}).length;
  var followUpDue=contacts.filter(function(c){return c.followUpDate&&c.followUpDate<=new Date().toISOString().slice(0,10)}).length;

  ct.innerHTML='<div class="stats">'
    +'<div class="stat"><span class="sn">'+contacts.length+'</span><span class="sl">Total Contacts</span></div>'
    +'<div class="stat"><span class="sn">'+matches.length+'</span><span class="sl">Total Matches</span></div>'
    +'<div class="stat"><span class="sn" style="color:var(--red)">'+highC+'</span><span class="sl">High Priority</span></div>'
    +'<div class="stat"><span class="sn" style="color:var(--green)">'+readyC+'</span><span class="sl">Ready to Move</span></div>'
    +'<div class="stat"><span class="sn" style="color:#c2410c">'+followUpDue+'</span><span class="sl">Follow-up Due</span></div>'
    +'<div class="stat"><span class="sn">'+S.projects.length+'</span><span class="sl">Projects</span></div>'
    +'</div>'
    +'<div class="analytics-grid">'
    +'<div class="analytics-card"><h4>Contact Source</h4>'+srcBars+'</div>'
    +'<div class="analytics-card"><h4>By Stage</h4>'+stageBars+'<h4 style="margin-top:14px">By Region</h4>'+regBars+'</div>'
    +'<div class="analytics-card"><h4>Match Status</h4>'+mBars+'</div>'
    +'</div>';
}

// ══════════════════════════════════════════════
// PROJECTS TAB
// ══════════════════════════════════════════════
var PROJECT_STATUSES=['planning','active','completed','paused'];
var PS_LABELS={planning:'Planning',active:'Active',completed:'Completed',paused:'Paused'};
var PS_CLS={planning:'ps-planning',active:'ps-active',completed:'ps-completed',paused:'ps-paused'};

function renderProjects(ct){
  var stats='<div class="stats">'
    +'<div class="stat"><span class="sn">'+S.projects.length+'</span><span class="sl">Total</span></div>'
    +'<div class="stat"><span class="sn" style="color:var(--green)">'+S.projects.filter(function(p){return p.status==='active'}).length+'</span><span class="sl">Active</span></div>'
    +'<div class="stat"><span class="sn" style="color:#0369a1">'+S.projects.filter(function(p){return p.status==='planning'}).length+'</span><span class="sl">Planning</span></div>'
    +'</div>';

  if(!S.projects.length){
    ct.innerHTML=stats+'<div class="tw"><div class="empty"><h3>No projects yet</h3><p>Create a project to group contacts and matches into a single workflow — perfect for 1-to-many deals.</p></div></div>';
    return;
  }

  var cards=S.projects.map(function(p){return projectCard(p)}).join('');
  ct.innerHTML=stats+'<div>'+cards+'</div>';
}

function projectCard(p){
  var exp=S.projExpanded[p.id];
  var contactNames=(p.contactIds||[]).map(function(id){
    var c=S.contacts.find(function(x){return x.id===id});
    return c?h(c.name||c.company||'?'):'?';
  });
  var matchCount=(p.matchIds||[]).length;
  var noteCount=(p.notes||[]).length;

  var body='';
  if(exp){
    // Contacts section
    var memberList=(p.contactIds||[]).map(function(id){
      var c=S.contacts.find(function(x){return x.id===id});
      if(!c)return'';
      return'<span class="proj-member">'+rb(c.region)+' '+h(c.name||c.company||'')
        +'<span class="rm" onclick="event.stopPropagation();removeFromProject(\''+hq(p.id)+'\',\'contact\',\''+hq(id)+'\')">&#215;</span></span>';
    }).filter(Boolean).join('');

    // Add contact selector
    var contactOpts=S.contacts.map(function(c){
      var already=(p.contactIds||[]).indexOf(c.id)!==-1;
      if(already)return'';
      return'<option value="'+hq(c.id)+'">'+h((c.name||c.company||'?')+' — '+(REGIONS[c.region]?REGIONS[c.region].label:c.region||''))+'</option>';
    }).filter(Boolean).join('');

    // Matches section
    var matchList=(p.matchIds||[]).map(function(id){
      var m=S.matches.find(function(x){return x.id===id});
      if(!m)return'';
      var cA=S.contacts.find(function(c){return c.id===m.idA});
      var cB=S.contacts.find(function(c){return c.id===m.idB});
      return'<span class="proj-member">'+h((cA?cA.name||cA.company:'?')+' → '+(cB?cB.name||cB.company:'?'))
        +'<span class="rm" onclick="event.stopPropagation();removeFromProject(\''+hq(p.id)+'\',\'match\',\''+hq(id)+'\')">&#215;</span></span>';
    }).filter(Boolean).join('');

    // Match selector - show un-added matches
    var matchOpts=S.matches.map(function(m){
      var already=(p.matchIds||[]).indexOf(m.id)!==-1;
      if(already)return'';
      var cA=S.contacts.find(function(c){return c.id===m.idA});
      var cB=S.contacts.find(function(c){return c.id===m.idB});
      return'<option value="'+hq(m.id)+'">'+h((cA?cA.name||cA.company:'?')+' → '+(cB?cB.name||cB.company:'?'))+'</option>';
    }).filter(Boolean).join('');

    // Notes
    var noteList=(p.notes||[]).length?'<div class="notes-list" style="max-height:160px">'+
      (p.notes||[]).map(function(n){
        return'<div class="note-item"><div class="note-text">'+h(n.text)+'</div>'
          +'<div class="note-meta"><span>'+h((n.date||'').slice(0,10))+'</span>'
          +'<button class="btn btn-ghost btn-sm" style="font-size:10px;padding:1px 6px;color:var(--red)" onclick="deleteProjectNote(\''+hq(p.id)+'\',\''+hq(n.id||'')+'\')">Delete</button></div></div>';
      }).join('')+'</div>':'';

    body='<div class="proj-body open" onclick="event.stopPropagation()">'
      +(p.description?'<div style="font-size:12px;color:var(--text2);line-height:1.5;margin-bottom:12px;padding:8px 10px;background:var(--bg2);border-radius:var(--r)">'+h(p.description)+'</div>':'')
      +'<div class="proj-section"><div class="proj-section-title">Contacts ('+( p.contactIds||[]).length+')</div>'
      +'<div class="proj-members">'+memberList+'</div>'
      +(contactOpts?'<div style="display:flex;gap:7px;align-items:center"><select class="fsel" id="add-c-'+hq(p.id)+'"><option value="">Add contact...</option>'+contactOpts+'</select><button class="btn btn-sm" onclick="addToProject(\''+hq(p.id)+'\',\'contact\')">Add</button></div>':'')
      +'</div>'
      +'<div class="proj-section"><div class="proj-section-title">Matches ('+matchCount+')</div>'
      +'<div class="proj-members">'+matchList+'</div>'
      +(matchOpts?'<div style="display:flex;gap:7px;align-items:center"><select class="fsel" id="add-m-'+hq(p.id)+'"><option value="">Add match...</option>'+matchOpts+'</select><button class="btn btn-sm" onclick="addToProject(\''+hq(p.id)+'\',\'match\')">Add</button></div>':'')
      +'</div>'
      +'<div class="proj-section"><div class="proj-section-title">Notes</div>'
      +noteList
      +'<div class="note-input-row">'
      +'<textarea id="proj-note-'+hq(p.id)+'" placeholder="Record progress, decisions, next steps..." onkeydown="if((event.metaKey||event.ctrlKey)&&event.key===\'Enter\'){addProjectNote(\''+hq(p.id)+'\');event.preventDefault()}"></textarea>'
      +'<button class="btn btn-primary btn-sm" onclick="addProjectNote(\''+hq(p.id)+'\')">Add</button>'
      +'</div><p class="tip">Cmd+Enter to save</p>'
      +'</div>'
      +'<div class="exp-actions" style="border-top:1px solid var(--border);padding-top:10px;margin-top:4px">'
      +'<button class="btn btn-sm" onclick="event.stopPropagation();editProject(\''+hq(p.id)+'\')">Edit</button>'
      +'<button class="btn btn-sm btn-danger" onclick="event.stopPropagation();deleteProject(\''+hq(p.id)+'\')">Delete</button>'
      +'</div>'
      +'</div>';
  }

  return'<div class="proj-card'+(exp?' expanded':'')+'" onclick="toggleProj(\''+hq(p.id)+'\')">'
    +'<div class="proj-header">'
    +'<div><div class="proj-title">'+h(p.name||'Untitled Project')+'</div>'
    +'<div class="proj-meta">'+(p.contactIds||[]).length+' contacts &bull; '+matchCount+' matches &bull; '+noteCount+' notes'+(p.role?' &bull; Your role: <strong>'+h(p.role)+'</strong>':'')+'</div></div>'
    +'<div class="proj-badges">'
    +'<span class="proj-status '+PS_CLS[p.status||'planning']+'">'+PS_LABELS[p.status||'planning']+'</span>'
    +'<span style="color:var(--text3);font-size:11px;margin-left:5px">'+(exp?'&#9650;':'&#9660;')+'</span>'
    +'</div></div>'
    +(contactNames.length?'<div class="proj-members" style="margin-top:6px">'+contactNames.slice(0,4).map(function(n){return'<span style="font-size:11px;color:var(--text2)">'+n+'</span>'}).join(' &bull; ')+(contactNames.length>4?' <span style="font-size:11px;color:var(--text3)">+'+( contactNames.length-4)+' more</span>':'')+'</div>':'')
    +body
    +'</div>';
}

function toggleProj(id){S.projExpanded[id]=!S.projExpanded[id];renderContent()}

function openNewProject(){
  try{
    var html='<div class="modal" onclick="event.stopPropagation()">'
      +'<div class="mhd"><h2>New Project</h2>'
      +'<button class="ibt" onclick="closeModal()" style="font-size:18px">&#215;</button></div>'
      +'<div class="mbody">'
      +'<div class="fg"><label class="fl">Project Name *</label>'
      +'<input class="fi" id="pn-name" placeholder="e.g. Wang Wei Mexico Entry"/></div>'
      +'<div class="fg"><label class="fl">Description</label>'
      +'<textarea class="fta" id="pn-desc" style="min-height:60px" placeholder="What is this project about?"></textarea></div>'
      +'<div class="frow">'
      +'<div class="fg"><label class="fl">Status</label>'
      +'<select class="fs" id="pn-status">'
      +'<option value="planning">Planning</option>'
      +'<option value="active">Active</option>'
      +'</select></div>'
      +'<div class="fg"><label class="fl">Your Role</label>'
      +'<input class="fi" id="pn-role" placeholder="Consultant, Introducer..."/></div>'
      +'</div>'
      +'</div>'
      +'<div class="mfoot">'
      +'<button class="btn" onclick="closeModal()">Cancel</button>'
      +'<button class="btn btn-primary" onclick="saveNewProject()">Create Project</button>'
      +'</div></div>';
    showModal(html);
    setTimeout(function(){var e=document.getElementById('pn-name');if(e)e.focus();},100);
  }catch(err){console.error('openNewProject:',err);toast('Error: '+(err&&err.message?err.message:JSON.stringify(err)));}
}

async function saveNewProject(){
  try{
  var name=(document.getElementById('pn-name')||{}).value||'';
  if(!name.trim()){toast('Enter a project name.');return}
  var proj={
    id:uid(),name:name.trim(),
    description:(document.getElementById('pn-desc')||{}).value||'',
    status:(document.getElementById('pn-status')||{}).value||'planning',
    role:(document.getElementById('pn-role')||{}).value||'',
    contactIds:[],matchIds:[],notes:[],
    createdAt:new Date().toISOString().slice(0,10)
  };
  S.projects.push(proj);
  S.projExpanded[proj.id]=true;
  closeModal();renderApp();
  try{await api('projects','POST',{action:'upsert',project:proj});showSaved()}
  catch(e){S.projects=S.projects.filter(function(p){return p.id!==proj.id});toast('Error: '+(e&&e.message?e.message:JSON.stringify(e)));renderApp()}
  }catch(outerErr){console.error('saveNewProject:',outerErr);toast('Error: '+outerErr.message);}
}

function editProject(id){
  var p=S.projects.find(function(x){return x.id===id});if(!p)return;
  showModal('<div class="modal" onclick="event.stopPropagation()">'
    +'<div class="mhd"><h2>Edit Project</h2><button class="ibt" onclick="closeModal()" style="font-size:18px">&#215;</button></div>'
    +'<div class="mbody">'
    +'<div class="fg"><label class="fl">Name</label><input class="fi" id="ep-name" value="'+hq(p.name||'')+'"/></div>'
    +'<div class="fg"><label class="fl">Description</label><textarea class="fta" id="ep-desc" style="min-height:65px">'+h(p.description||'')+'</textarea></div>'
    +'<div class="frow"><div class="fg"><label class="fl">Status</label><select class="fs" id="ep-status">'+PROJECT_STATUSES.map(function(s){return'<option value="'+s+'" '+(p.status===s?'selected':'')+'>'+PS_LABELS[s]+'</option>'}).join('')+'</select></div>'
    +'<div class="fg"><label class="fl">Your Role</label><input class="fi" id="ep-role" value="'+hq(p.role||'')+'"/></div></div>'
    +'</div>'
    +'<div class="mfoot"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="saveEditProject(\''+hq(id)+'\')">Save</button></div>'
    +'</div>');
}

async function saveEditProject(id){
  var p=S.projects.find(function(x){return x.id===id});if(!p)return;
  p.name=(document.getElementById('ep-name')||{}).value||p.name;
  p.description=(document.getElementById('ep-desc')||{}).value||'';
  p.status=(document.getElementById('ep-status')||{}).value||p.status;
  p.role=(document.getElementById('ep-role')||{}).value||'';
  closeModal();renderApp();
  try{await api('projects','POST',{action:'upsert',project:p});showSaved()}
  catch(e){toast('Error: '+(e&&e.message?e.message:JSON.stringify(e)))}
}

async function deleteProject(id){
  if(!confirm('Delete this project? Contacts and matches are not deleted.'))return;
  S.projects=S.projects.filter(function(p){return p.id!==id});
  delete S.projExpanded[id];
  renderApp();
  try{await api('projects','POST',{action:'delete',id:id});showSaved()}
  catch(e){toast('Error: '+(e&&e.message?e.message:JSON.stringify(e)))}
}

async function addToProject(projId,type){
  var p=S.projects.find(function(x){return x.id===projId});if(!p)return;
  var selId=type==='contact'
    ?(document.getElementById('add-c-'+projId)||{}).value||''
    :(document.getElementById('add-m-'+projId)||{}).value||'';
  if(!selId)return;
  if(type==='contact'){p.contactIds=p.contactIds||[];if(p.contactIds.indexOf(selId)===-1)p.contactIds.push(selId)}
  else{p.matchIds=p.matchIds||[];if(p.matchIds.indexOf(selId)===-1)p.matchIds.push(selId)}
  renderContent();
  try{await api('projects','POST',{action:'upsert',project:p});showSaved()}
  catch(e){toast('Error: '+(e&&e.message?e.message:JSON.stringify(e)))}
}

async function removeFromProject(projId,type,itemId){
  var p=S.projects.find(function(x){return x.id===projId});if(!p)return;
  if(type==='contact')p.contactIds=(p.contactIds||[]).filter(function(id){return id!==itemId});
  else p.matchIds=(p.matchIds||[]).filter(function(id){return id!==itemId});
  renderContent();
  try{await api('projects','POST',{action:'upsert',project:p});showSaved()}
  catch(e){toast('Error: '+(e&&e.message?e.message:JSON.stringify(e)))}
}

async function addProjectNote(projId){
  var p=S.projects.find(function(x){return x.id===projId});if(!p)return;
  var input=document.getElementById('proj-note-'+projId);
  var text=input?input.value.trim():'';
  if(!text)return;
  var note={id:Date.now().toString(36),text:text,date:new Date().toISOString()};
  p.notes=p.notes||[];p.notes.unshift(note);
  if(input)input.value='';
  renderContent();
  try{await api('projects','POST',{action:'upsert',project:p});showSaved()}
  catch(e){toast('Error: '+(e&&e.message?e.message:JSON.stringify(e)))}
}

async function deleteProjectNote(projId,noteId){
  var p=S.projects.find(function(x){return x.id===projId});if(!p)return;
  p.notes=(p.notes||[]).filter(function(n){return n.id!==noteId});
  renderContent();
  try{await api('projects','POST',{action:'upsert',project:p});showSaved()}
  catch(e){toast('Error: '+(e&&e.message?e.message:JSON.stringify(e)))}
}

// ══════════════════════════════════════════════
// FOLLOW-UP FIELDS IN EDIT FORM
// ══════════════════════════════════════════════
function followUpFieldsHtml(c){
  return'<div class="fsec">Follow-up</div>'
    +'<div class="frow">'
    +'<div class="fg"><label class="fl">Last Contact Date</label><input class="fi" type="date" id="flc" value="'+hq(c.lastContact||'')+'"/></div>'
    +'<div class="fg"><label class="fl">Next Follow-up Date</label><input class="fi" type="date" id="ffud" value="'+hq(c.followUpDate||'')+'"/></div>'
    +'<div class="fg"><label class="fl">Follow-up Note</label><input class="fi" id="ffun" value="'+hq(c.followUpNote||'')+'" placeholder="What to discuss..."/></div>'
    +'</div>';
}


// Make all onclick-callable functions explicitly global
window.openEnrich = openEnrich;
window.applyEnrichment = applyEnrichment;
window.showEnrichResults = showEnrichResults;
window.runEnrich = runEnrich;
window.openSmartMatch = openSmartMatch;
window.runSmartMatch = runSmartMatch;
window.saveSmartMatches = saveSmartMatches;
window.openAdd = openAdd;
window.doExtract = doExtract;
window.confirmAdd = confirmAdd;
window.saveManual = saveManual;
window.updP = updP;
window.setParseMode = setParseMode;
window.handleFileDrop = handleFileDrop;
window.handleFileSelect = handleFileSelect;
window.doExtractFile = doExtractFile;
window.startMatch = startMatch;
window.editC = editC;
window.saveEdit = saveEdit;
window.delC = delC;
window.delM = delM;
window.updMStatus = updMStatus;
window.toggleExp = toggleExp;
window.toggleMExp = toggleMExp;
window.genIntro = genIntro;
window.genStrategy = genStrategy;
window.runGenStrategy = runGenStrategy;
window.setTab = setTab;
window.setF = setF;
window.setMF = setMF;
window.clearF = clearF;
window.toggleDropMenu = toggleDropMenu;
window.downloadExcel = downloadExcel;
window.downloadJSON = downloadJSON;
window.triggerImport = triggerImport;
window.restoreJSON = restoreJSON;
window.closeModal = closeModal;
window.overlayClick = overlayClick;
window.doLogin = doLogin;
window.doLogout = doLogout;
window.flashCopied = flashCopied;
window.toggleSectorChip = toggleSectorChip;
window.getSectors = getSectors;
window.scrollToContact = scrollToContact;
window.dismissFollowUps = dismissFollowUps;
window.addMatchNote = addMatchNote;
window.deleteMatchNote = deleteMatchNote;
window.openNewProject = openNewProject;
window.saveNewProject = saveNewProject;
window.editProject = editProject;
window.saveEditProject = saveEditProject;
window.deleteProject = deleteProject;
window.addToProject = addToProject;
window.removeFromProject = removeFromProject;
window.addProjectNote = addProjectNote;
window.deleteProjectNote = deleteProjectNote;
window.toggleProj = toggleProj;


init();
