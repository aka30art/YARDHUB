(()=> {
'use strict';

/* BATCH 2 (H2/H5/H4): shared in-app confirm / alert / prompt + plain-language
   wording map + back-gesture registry. First definition on a page wins. */
if(!window.yardhubConfirm){
window.YARDHUB_WORDING={
 'MODULE_DISABLED':'This part of the app is switched off for this company. Ask your administrator to switch it back on.',
 'MODULE_NOT_LOADED':'That part of the app has not loaded yet. Tap REFRESH and try again.',
 'GATELOG_VIEW':'You can look at GATELOG, but your role does not let you open it. Ask your manager.',
 'TRAFFIC_EDIT_VISIT':'Only a Gateman or Manager can change visits. Ask your manager.',
 'TRAFFIC_MANAGE_DELETE':'Only a Manager can delete visits. Ask your manager.',
 'TRAFFIC_EDIT_DEPART':'Only a Gateman or Manager can mark a vehicle departed. Ask your manager.',
 'BOOKING_INPUT':'Only someone who can book skips can do this. Ask your manager.',
 'SKIPS_MANAGE':'Only a Manager can change skip counts. Ask your manager.',
 'OFFLINE_SAVE':'Not saved — this device is offline. Reconnect, then try again.',
 'ROLE_OFF':'OFF means this person cannot use this part of the app at all.',
 'ROLE_READ':'READ ONLY means this person can look, but cannot change anything.',
 'ROLE_INPUT':'INPUT means this person can add new things, but cannot change or delete what is already there.',
 'ROLE_EDIT':'EDIT means this person can add and change things, but cannot delete them or change who can do what.',
 'ROLE_MANAGE':'MANAGE means this person can do everything in this part of the app, including deleting things and changing who can do what.'
};
window.YARDHUB_MODAL_CLOSERS=[];
window.YARDHUB_MODAL_HISTORY={pushed:0,suppress:false,
 push(){if(this.suppress)return;try{history.pushState({yardhubModal:1},'');this.pushed++}catch(e){}},
 back(){if(this.pushed>0){this.pushed--;this.suppress=true;try{history.back()}catch(e){this.suppress=false}}}};
window.addEventListener('popstate',()=>{
 if(window.YARDHUB_MODAL_HISTORY.suppress){window.YARDHUB_MODAL_HISTORY.suppress=false;return}
 const closers=window.YARDHUB_MODAL_CLOSERS;
 for(let i=closers.length-1;i>=0;i--){try{if(closers[i]()){if(window.YARDHUB_MODAL_HISTORY.pushed>0)window.YARDHUB_MODAL_HISTORY.pushed--;return}}catch(e){}}
});
function yardhubConfirmDialog(opts){
 opts=opts||{};
 return new Promise(resolve=>{
  const back=document.createElement('div');back.className='yardhub-confirm-back';
  const box=document.createElement('div');box.className='yardhub-confirm-box';box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');
  const h=document.createElement('h2');h.textContent=opts.title||'Are you sure?';box.appendChild(h);
  if(opts.body){const p=document.createElement('p');p.textContent=opts.body;box.appendChild(p)}
  let input=null;
  if(opts.input||opts.typed){
   const lab=document.createElement('label');lab.className='yardhub-confirm-label';
   lab.textContent=opts.typed?('Type "'+opts.typed+'" exactly to confirm'):(opts.inputLabel||'Type here');
   input=document.createElement('input');input.type='text';input.placeholder=opts.typed?opts.typed:(opts.inputPlaceholder||'');input.value=opts.value||'';input.autocomplete='off';
   lab.appendChild(input);box.appendChild(lab);
  }
  const row=document.createElement('div');row.className='yardhub-confirm-actions';
  const ok=document.createElement('button');ok.type='button';ok.className='yardhub-confirm-btn'+(opts.danger?' yardhub-confirm-danger':' yardhub-confirm-ok');ok.textContent=opts.confirmLabel||'OK';
  if(!opts.hideCancel){
   const cancel=document.createElement('button');cancel.type='button';cancel.className='yardhub-confirm-btn yardhub-confirm-cancel';cancel.textContent=opts.cancelLabel||'CANCEL';
   cancel.onclick=()=>finish(opts.input||opts.typed?null:false);row.appendChild(cancel);
  }
  if(opts.typed){ok.disabled=true;input.addEventListener('input',()=>{ok.disabled=input.value.trim()!==opts.typed})}
  row.appendChild(ok);box.appendChild(row);back.appendChild(box);document.body.appendChild(back);
  let done=false,pushed=false;
  if(window.YARDHUB_MODAL_HISTORY){window.YARDHUB_MODAL_HISTORY.push();pushed=true}
  const closer=()=>{if(back.isConnected){finish(false,true);return true}return false};
  window.YARDHUB_MODAL_CLOSERS.push(closer);
  const finish=(v,viaBack)=>{
   if(done)return;done=true;document.removeEventListener('keydown',onKey,true);back.remove();
   if(pushed&&!viaBack)window.YARDHUB_MODAL_HISTORY.back();
   resolve(v)};
  const onKey=e=>{if(e.key==='Escape'){e.stopPropagation();finish(opts.input||opts.typed?null:false)}};
  document.addEventListener('keydown',onKey,true);
  back.addEventListener('click',e=>{if(e.target===back)finish(opts.input||opts.typed?null:false)});
  ok.onclick=()=>finish(opts.input?input.value:true);
  (opts.danger?row.querySelector('.yardhub-confirm-cancel')||ok:ok).focus();
 });
}
window.yardhubConfirm=function(opts){return yardhubConfirmDialog(opts)};
window.yardhubAlert=function(msg){return yardhubConfirmDialog({title:'Please note',body:String(msg),confirmLabel:'OK',hideCancel:true}).then(()=>{})};
window.yardhubPrompt=function(opts){return yardhubConfirmDialog(Object.assign({input:true},opts))};
window.yardhubTypedConfirm=function(opts){return yardhubConfirmDialog(Object.assign({typed:opts.expected},opts))};
}
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const api=(action,payload)=>window.GATELOG.call(action,payload);
const state=()=>window.GATELOG?.state;
const dateLabel=value=>new Date(value+'T12:00:00').toLocaleDateString('en-GB',{weekday:'long',day:'2-digit',month:'short',year:'numeric'});
function currentAssignmentIsLegacy(s){const current=String(s.selectedAssignment?.gateman_username||'').trim().toLowerCase();return !!current&&!(s.gatemen||[]).some(g=>String(g.staffName||'').trim().toLowerCase()===current)}
function addDays(value,days){const d=new Date(String(value)+'T00:00:00Z');if(!Number.isFinite(d.getTime()))return value;d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)}
function weekLabelText(s){const monday=s.selectedWeekStart||(s.dailyGatemen||[])[0]?.duty_date;if(!monday)return '';const f=x=>new Date(x+'T12:00:00').toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'});return f(monday)+' \u2013 '+f(addDays(monday,5))}
// Week navigation, mirroring Downtime's day-to-day: ‹ previous week /
// next week ›, no bounds, and the selected day becomes the Monday of
// the shown week (Downtime's selected=0). Only the day-to-day week
// changes — today's register, KPIs and statistics are untouched.
async function shiftWeek(days){const s=state();if(!s)return;const monday=s.selectedWeekStart||(s.dailyGatemen||[])[0]?.duty_date;if(!monday)return;const next=addDays(monday,days);s.selectedWeekStart=next;try{const data=await api('bootstrap',{weekStart:next});s.dailyGatemen=data.dailyGatemen||[];s.dayVisitCounts=data.dayVisitCounts||{};s.selectedWeekStart=data.weekStart||next;s.selectedDate=next;const result=await api('day-register',{dutyDate:next});s.selectedDayVisits=result.visits||[];s.selectedAssignment=result.assignment||null;s.register=s.selectedDayVisits;rerenderPreservingPanels();}catch(e){window.GATELOG.message(e.message,true)}}
function ensureDay(){const s=state();const host=document.querySelector('.gatelog-day-panel .gatelog-collapsible-body');if(!s||!host)return;if(host.dataset.gatelogDayEnhanced==='1')return;host.dataset.gatelogDayEnhanced='1';const days=s.dailyGatemen||[];if(!s.selectedDate){s.selectedDate=new Date().toLocaleDateString('en-CA',{timeZone:'Europe/London'});s.selectedAssignment=days.find(x=>x.duty_date===s.selectedDate)||null;}host.innerHTML='<div class="gatelog-weekbar"><button type="button" class="gatelog-week-nav" id="gatelogPrevWeek" aria-label="Previous week">\u2039</button><div class="gatelog-weeklabel" id="gatelogWeekLabel">'+esc(weekLabelText(s))+'</div><button type="button" class="gatelog-week-nav" id="gatelogNextWeek" aria-label="Next week">\u203a</button></div><div class="gatelog-day-picker">'+days.map(row=>{const d=new Date(row.duty_date+'T12:00:00');return '<button type="button" class="gatelog-day-card'+(s.selectedDate===row.duty_date?' is-selected':'')+'" data-gatelog-day="'+row.duty_date+'" aria-pressed="'+(s.selectedDate===row.duty_date)+'"><strong>'+d.toLocaleDateString('en-GB',{weekday:'short'}).toUpperCase()+'</strong><span>'+d.toLocaleDateString('en-GB')+'</span><small>'+(Number(s.dayVisitCounts?.[row.duty_date])||0)+' VISITS</small></button>'}).join('')+'</div><div class="gatelog-day-management"><div class="gatelog-gateman-summary"><span>GATEMAN · '+esc(s.selectedDate?dateLabel(s.selectedDate):'SELECT A DAY')+'</span><strong>'+esc(s.selectedAssignment?.gateman_name||'NOT ASSIGNED')+'</strong>'+(currentAssignmentIsLegacy(s)?'<small class="gatelog-legacy-assignment">LEGACY · NOT IN ACTIVE STAFF DIRECTORY</small>':'')+'<em>'+(s.selectedAssignment?.is_locked?'LOCKED FOR THE DAY':'NOT LOCKED')+'</em></div><div class="gatelog-day-tools"><button type="button" class="gatelog-icon-action" id="gatelogAssignGateman" aria-label="Assign Gateman" title="Assign Gateman" '+(s.canManageDailyGateman&&!s.selectedAssignment?.is_locked?'':'disabled')+'><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM20 8v6M17 11h6"/></svg></button><button type="button" class="gatelog-icon-action" id="gatelogLockGateman" aria-label="Lock daily Gateman assignment" title="Lock daily assignment" '+(s.canManageDailyGateman&&s.selectedAssignment?.gateman_username&&!s.selectedAssignment?.is_locked?'':'disabled')+'><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg></button></div></div>';
host.querySelectorAll('[data-gatelog-day]').forEach(b=>b.onclick=()=>selectDay(b.dataset.gatelogDay));
const prevWeek=$('gatelogPrevWeek');if(prevWeek)prevWeek.onclick=()=>shiftWeek(-7);
const nextWeek=$('gatelogNextWeek');if(nextWeek)nextWeek.onclick=()=>shiftWeek(7);
const assign=$('gatelogAssignGateman');if(assign)assign.onclick=openAssignment;
const lock=$('gatelogLockGateman');if(lock)lock.onclick=lockAssignment;
}
async function selectDay(date){const s=state();s.selectedDate=date;try{const result=await api('day-register',{dutyDate:date});s.selectedDayVisits=result.visits||[];s.selectedAssignment=result.assignment||null;s.register=s.selectedDayVisits;rerenderPreservingPanels();}catch(e){window.GATELOG.message(e.message,true)}}
function ensureRegister(){const s=state();const heading=$('gatelogRegisterHeading')||document.querySelector('.gatelog-register-heading h2');const sub=$('gatelogRegisterSubheading')||document.querySelector('.gatelog-register-heading .gatelog-muted');if(heading){const value='VISIT REGISTER · '+(s.selectedDate?dateLabel(s.selectedDate).toUpperCase():'TODAY');if(heading.textContent!==value)heading.textContent=value}if(sub){const value='SELECTED DATE · '+(s.register||[]).length+' VISITS';if(sub.textContent!==value)sub.textContent=value}}
function ensureStats(){const s=state(),host=$('gatelogPeriodStatistics');if(!s||!host)return;if(host.dataset.gatelogStatsEnhanced==='1')return;host.dataset.gatelogStatsEnhanced='1';const stats=s.periodStatistics||{},period=s.selectedPeriod||'daily';host.innerHTML='<div class="gatelog-period-tabs" role="group" aria-label="Statistics period">'+[['daily','DAILY'],['weekly','WEEKLY'],['monthly','MONTHLY']].map(x=>'<button type="button" class="gatelog-period-tab'+(period===x[0]?' is-active':'')+'" data-gatelog-period="'+x[0]+'" aria-pressed="'+(period===x[0])+'">'+x[1]+'</button>').join('')+'</div><div class="gatelog-statistics-grid"><article class="gatelog-stat"><span>VISITS</span><strong>'+(Number(stats[period]?.totalVisits)||0)+'</strong></article><article class="gatelog-stat"><span>MOST COMMON WASTE TYPE</span><strong>'+esc(stats[period]?.mostCommonWasteType||'—')+'</strong></article></div>';host.querySelectorAll('[data-gatelog-period]').forEach(b=>b.onclick=()=>{s.selectedPeriod=b.dataset.gatelogPeriod;host.querySelectorAll('[data-gatelog-period]').forEach(x=>{x.classList.toggle('is-active',x.dataset.gatelogPeriod===s.selectedPeriod);x.setAttribute('aria-pressed',String(x.dataset.gatelogPeriod===s.selectedPeriod))});const p=s.periodStatistics[s.selectedPeriod]||{};const values=host.querySelectorAll('.gatelog-stat strong');if(values[0])values[0].textContent=Number(p.totalVisits)||0;if(values[1])values[1].textContent=p.mostCommonWasteType||'—'});}
function ensureReportButton(){const row=document.querySelector('.gatelog-new-visit-row');if(!row||$('gatelogReports'))return;const s=state();const b=document.createElement('button');b.type='button';b.id='gatelogReports';b.className='gatelog-action';b.textContent='▤ EXPORT PDF REPORT';b.disabled=!s.canExportReports;b.title=s.canExportReports?'Export daily, weekly or monthly visit report':'Your WS PILOT role cannot export reports';b.onclick=openReport;row.appendChild(b);}
function enhance(){if(!state()||!$('gatelogWorkspace')||$('gatelogWorkspace').hidden)return;ensureDay();ensureRegister();ensureStats();ensureReportButton();}
function rerenderPreservingPanels(){const dayOpen=document.querySelector('.gatelog-day-panel')?.open||false;const statsOpen=document.querySelector('.gatelog-statistics-panel')?.open||false;window.GATELOG.render();const day=document.querySelector('.gatelog-day-panel'),stats=document.querySelector('.gatelog-statistics-panel');if(day)day.open=dayOpen;if(stats)stats.open=statsOpen;enhance();}
function openAssignment(){const s=state(),modal=$('gatelogModal');if(!modal)return;if(!s.canManageDailyGateman){window.GATELOG.message('Only a Gateman or Manager can assign the daily Gateman. Ask your manager.',true);return}if(s.selectedAssignment?.is_locked){window.GATELOG.message('This day is locked — the Gateman cannot be changed. Ask your manager to unlock it.',true);return}const legacyAssignment=currentAssignmentIsLegacy(s);const body=$('gatelogModalBody');$('gatelogModalTitle').textContent='ASSIGN GATEMAN';body.innerHTML='<p class="gatelog-modal-intro">Choose an active staff member from the STAFF directory for '+esc(dateLabel(s.selectedDate))+'.</p>'+(legacyAssignment?'<p class="gatelog-legacy-assignment">The current assignment is retained as historical data and is not linked to an active STAFF record. Saving replaces it with the selected active STAFF member for this date only.</p>':'')+'<form id="gatelogGatemanForm"><div class="gatelog-field"><label for="gatelogGatemanSelect">GATEMAN</label><select id="gatelogGatemanSelect" required>'+(legacyAssignment?'<option value="" disabled selected>SELECT ACTIVE STAFF MEMBER</option>':'')+(s.gatemen||[]).map(g=>'<option value="'+esc(g.staffName)+'" '+(g.staffName===s.selectedAssignment?.gateman_username?'selected':'')+'>'+esc(g.displayName)+' · '+esc(g.onSiteRole)+'</option>').join('')+'</select></div><div class="gatelog-form-actions"><button type="button" class="gatelog-secondary" data-modal-close>CANCEL</button><button type="submit" class="gatelog-action gatelog-action-primary">SAVE ASSIGNMENT</button></div></form>';modal.hidden=false;document.body.classList.add('gatelog-modal-open');body.querySelectorAll('[data-modal-close]').forEach(b=>b.onclick=()=>window.GATELOG.closeModal());$('gatelogGatemanForm').onsubmit=async e=>{e.preventDefault();const button=e.currentTarget.querySelector('[type=submit]');button.disabled=true;try{const result=await api('gateman-save',{dutyDate:s.selectedDate,staffName:$('gatelogGatemanSelect').value});s.selectedAssignment=result.assignment;s.dailyGatemen=(s.dailyGatemen||[]).map(x=>x.duty_date===s.selectedDate?result.assignment:x);window.GATELOG.closeModal();rerenderPreservingPanels();window.GATELOG.message('Gateman assigned. Lock the assignment to confirm the day.')}catch(err){window.GATELOG.message(err.message,true);button.disabled=false}};}
async function lockAssignment(){const s=state(),button=$('gatelogLockGateman');if(!button)return;if(!s.canManageDailyGateman){window.GATELOG.message('Only a Gateman or Manager can lock the daily Gateman. Ask your manager.',true);return}button.disabled=true;try{const result=await api('gateman-lock',{dutyDate:s.selectedDate});s.selectedAssignment=result.assignment;s.dailyGatemen=(s.dailyGatemen||[]).map(x=>x.duty_date===s.selectedDate?result.assignment:x);rerenderPreservingPanels();window.GATELOG.message('Gateman assignment locked for '+dateLabel(s.selectedDate)+'.')}catch(e){window.GATELOG.message(e.message,true);button.disabled=false}}
function openReport(){const s=state(),modal=$('gatelogModal');if(!modal)return;if(!s.canExportReports){window.GATELOG.message('Only a Manager can export visit reports. Ask your manager.',true);return}const body=$('gatelogModalBody');$('gatelogModalTitle').textContent='EXPORT VISIT REPORT';body.innerHTML='<form id="gatelogReportForm"><div class="gatelog-field"><label for="gatelogReportPeriod">REPORT PERIOD</label><select id="gatelogReportPeriod"><option value="daily">DAILY</option><option value="weekly">WEEKLY</option><option value="monthly">MONTHLY</option></select></div><div class="gatelog-field"><label for="gatelogReportDate">REFERENCE DATE</label><input id="gatelogReportDate" type="date" value="'+esc(s.selectedDate||'')+'" required></div><div class="gatelog-form-actions"><button type="button" class="gatelog-secondary" data-modal-close>CANCEL</button><button type="submit" class="gatelog-action gatelog-action-primary">GENERATE PDF</button></div></form>';modal.hidden=false;document.body.classList.add('gatelog-modal-open');body.querySelectorAll('[data-modal-close]').forEach(b=>b.onclick=()=>window.GATELOG.closeModal());$('gatelogReportForm').onsubmit=async e=>{e.preventDefault();const button=e.currentTarget.querySelector('[type=submit]');button.disabled=true;try{const data=await api('report',{period:$('gatelogReportPeriod').value,anchorDate:$('gatelogReportDate').value});let archived=true;try{await api('report-save',{period:data.period,from:data.from,to:data.to,visits:data.visits,assignments:data.assignments})}catch(archiveError){archived=false}$('gatelogModalTitle').textContent='VISIT REPORT';const body=$('gatelogModalBody');body.innerHTML='<div class="gatelog-form-actions" style="position:sticky;top:0;z-index:2;padding-top:0;background:linear-gradient(180deg,#142b3bee,#091722)"><button type="button" class="gatelog-action gatelog-action-primary" id="gatelogReportDownload">DOWNLOAD</button><button type="button" class="gatelog-action gatelog-action-primary" id="gatelogReportPrint">PRINT / SAVE PDF</button><button type="button" class="gatelog-action" data-modal-close>CLOSE</button></div><iframe id="gatelogReportFrame" title="GATELOG visit report" style="width:100%;height:min(70dvh,640px);border:1px solid #344d60;border-radius:10px;background:#fff;margin-top:12px"></iframe>';body.querySelectorAll('[data-modal-close]').forEach(b=>b.onclick=()=>window.GATELOG.closeModal());$('gatelogReportPrint').onclick=()=>{const f=$('gatelogReportFrame');if(f&&f.contentWindow)try{f.contentWindow.print()}catch{window.yardhubAlert('Printing did not work from this report. Tap DOWNLOAD to save the PDF instead.')}};/* The report data is already in hand, so the PDF is built in the
   background as soon as the report opens; the DOWNLOAD tap then shares the
   cached bytes synchronously, inside the gesture. If the PDF is not ready
   yet, the tap builds it synchronously when the library is loaded, or says
   so and asks for a second tap. Download messages use the modal alert: the
   workspace message sits behind this report modal. */
const gatelogFreshPdfCache={blob:null};
if(typeof window.yardhubPrepareGatelogVisitReportPdf==='function')window.yardhubPrepareGatelogVisitReportPdf(data,'fresh',gatelogFreshPdfCache).catch(function(){});
$('gatelogReportDownload').onclick=()=>{
 if(typeof window.yardhubDownloadGatelogVisitReportPdfSync!=='function'){window.yardhubAlert('The PDF download helper has not loaded. Refresh WS PILOT and try again.');return}
 window.yardhubDownloadGatelogVisitReportPdfSync(data,'fresh',gatelogFreshPdfCache,function(message){window.yardhubAlert(message)});
};const win=$('gatelogReportFrame')?.contentWindow;if(!win)throw new Error('The report could not be shown in this window. Refresh and try again.');writeReport(win,data);if(!archived)window.GATELOG.message('Report shown, but it could not be saved to the archive. Check your connection.',true);else window.GATELOG.message('Report generated and saved to the GATELOG Report Archive.')}catch(err){window.GATELOG.message(err.message,true);button.disabled=false}};}
function writeReport(win,data){const assignmentMap=new Map((data.assignments||[]).map(x=>[x.duty_date,x]));const title=data.period.toUpperCase()+' GATELOG VISIT REPORT';const rows=(data.visits||[]).map(v=>'<tr><td>'+esc(new Date(v.visit_date+'T12:00:00').toLocaleDateString('en-GB'))+'</td><td>'+esc(v.time_in?new Date(v.time_in).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}):'—')+'</td><td>'+esc(v.customer_name)+'</td><td>'+esc(v.vehicle_registration_snapshot)+'</td><td>'+esc((v.waste_types||[]).join(', '))+'</td><td>'+esc(v.time_out?new Date(v.time_out).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}):'ON SITE')+'</td></tr>').join('');const dayRows=(data.assignments||[]).map(a=>'<tr><td>'+esc(new Date(a.duty_date+'T12:00:00').toLocaleDateString('en-GB',{weekday:'long',day:'2-digit',month:'short',year:'numeric'}))+'</td><td>'+esc(a.gateman_name)+' '+(a.is_locked?'· LOCKED':'· NOT LOCKED')+'</td></tr>').join('');win.document.open();win.document.write('<!doctype html><html><head><meta charset="utf-8"><title>'+title+'</title><style>body{font:12px Arial,sans-serif;color:#142332;margin:28px}h1{font-size:22px;margin:0 0 5px}h2{font-size:13px;margin:24px 0 8px}p{color:#536474}table{width:100%;border-collapse:collapse;margin-top:10px}th{background:#142b3d;color:#fff;text-align:left}th,td{padding:8px;border:1px solid #cbd4dc;font-size:10px}tr:nth-child(even){background:#f1f4f6}.brand{font-weight:900;letter-spacing:2px;color:#ba8a00;margin-bottom:12px}.no-data{padding:18px;background:#f1f4f6}@media print{body{margin:12mm}button{display:none}}</style></head><body><div class="brand">GATELOG · YARD OPERATIONS</div><h1>'+title+'</h1><p>Period: '+esc(data.from)+' to '+esc(data.to)+' · Generated: '+esc(new Date().toLocaleString('en-GB'))+'</p><h2>GATEMAN ASSIGNMENTS</h2><table><thead><tr><th>DATE</th><th>GATEMAN</th></tr></thead><tbody>'+ (dayRows||'<tr><td colspan="2">No Gateman assignments recorded.</td></tr>')+'</tbody></table><h2>VISIT REGISTER · '+(data.visits||[]).length+' VISITS</h2><table><thead><tr><th>DATE</th><th>TIME IN</th><th>CUSTOMER / COMPANY</th><th>REG</th><th>WASTE TYPE(S)</th><th>TIME OUT / STATUS</th></tr></thead><tbody>'+ (rows||'<tr><td colspan="6">No visits recorded for this period.</td></tr>')+'</tbody></table><script>window.onload=function(){window.print()}<\/script></body></html>');win.document.close();}
document.addEventListener('gatelog:rendered',enhance);
const observer=new MutationObserver(enhance);observer.observe(document.body,{childList:true,subtree:true});
document.addEventListener('click',e=>{if(e.target.closest('[data-modal-close]'))window.GATELOG?.closeModal()});
window.addEventListener('load',enhance);
})();