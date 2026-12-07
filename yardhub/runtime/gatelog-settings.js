(()=> {
'use strict';

/* BATCH 2 (H2/H5/H4): shared in-app confirm / alert / prompt + plain-language
   wording map + back-gesture registry. First definition on a page wins. */
if(!window.yardhubConfirm){
window.YARDHUB_WORDING={
 'MODULE_DISABLED':'This part of the app is switched off for this company. Ask your administrator to switch it back on.',
 'MODULE_NOT_LOADED':'That part of the app has not loaded yet. Tap REFRESH and try again.',
 'GATELOG_VIEW':'You can look at GATELOG, but your role does not let you open it. Ask Jan.',
 'TRAFFIC_EDIT_VISIT':'Only a Gateman or Manager can change visits. Ask Jan.',
 'TRAFFIC_MANAGE_DELETE':'Only a Manager can delete visits. Ask Jan.',
 'TRAFFIC_EDIT_DEPART':'Only a Gateman or Manager can mark a vehicle departed. Ask Jan.',
 'BOOKING_INPUT':'Only someone who can book skips can do this. Ask Jan.',
 'SKIPS_MANAGE':'Only a Manager can change skip counts. Ask Jan.',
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
const api=(action,payload={})=>window.GATELOG.call(action,payload);
const state=()=>window.GATELOG?.state;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let current='customers';
function addEntryButtons(){
 const menu=$('gatelogMainMenu'),permissions=state();if(!menu||!permissions)return;
 const settings=$('gatelogOpenSettings'),reports=$('gatelogOpenReports');
 if(settings){settings.hidden=!permissions.canManageGateman;settings.onclick=()=>{menu.open=false;openSettings('waste')}}
 if(reports){reports.hidden=!permissions.canExportReports;reports.onclick=()=>{menu.open=false;openReports()}}
}
function openSettings(tab='customers'){current=tab;const modal=$('gatelogModal');if(!modal)return;const wasHidden=modal.hidden;modal.hidden=false;document.body.classList.add('gatelog-modal-open');if(wasHidden&&window.YARDHUB_MODAL_HISTORY)window.YARDHUB_MODAL_HISTORY.push();$('gatelogModalTitle').textContent='GATELOG SETTINGS';renderSettings().catch(e=>window.GATELOG.message(e.message,true));}
async function renderSettings(){
 const body=$('gatelogModalBody');body.innerHTML='<div id="gatelogAdminPage"><p class="gatelog-empty">Loading waste types…</p></div>';
 const s=state(),page=$('gatelogAdminPage');
 page.innerHTML='<h3 class="gatelog-settings-section-title">WASTE TYPES</h3><form id="gatelogWasteCreate" class="gatelog-admin-toolbar"><input id="gatelogWasteNew" class="gatelog-search" maxlength="80" placeholder="New waste type name" required><button class="gatelog-action gatelog-action-primary" type="submit">ADD WASTE TYPE</button></form><div id="gatelogAdminWaste" class="gatelog-catalogue-list"></div><div class="gatelog-form-actions"><button type="button" class="gatelog-action" style="min-height:44px" data-modal-close>CLOSE SETTINGS</button></div>';
 const draw=()=>{$('gatelogAdminWaste').innerHTML=(s.wasteTypes||[]).map(w=>'<article class="gatelog-customer-card"><div class="gatelog-customer-card-main"><strong>'+esc(w.label)+'</strong><small>AVAILABLE FOR NEW VISITS</small></div><div class="gatelog-admin-row-actions"><button data-waste-edit="'+esc(w.id)+'" data-waste-label="'+esc(w.label)+'">RENAME</button><button class="danger" data-waste-disable="'+esc(w.id)+'" data-waste-label="'+esc(w.label)+'">DISABLE</button><button class="danger" data-waste-remove="'+esc(w.label)+'" data-waste-id="'+esc(w.id||'')+'">PERMANENTLY REMOVE</button></div></article>').join('')||'<div class="gatelog-empty">No active waste types.</div>'};
 draw();$('gatelogWasteCreate').onsubmit=async e=>{e.preventDefault();const label=$('gatelogWasteNew').value.trim();try{const saved=await api('waste-type-create',{label});await reload();if(!saved?.wasteType?.id||!state().wasteTypes.some(item=>item.id===saved.wasteType.id&&item.label===label&&item.active===true))throw new Error('GitHub accepted the waste-type request, but a fresh private-repository read did not confirm it. The change is NOT confirmed as saved.');openSettings('waste')}catch(err){window.GATELOG.message(err.message,true)}};
 $('gatelogAdminWaste').onclick=async e=>{const remove=e.target.closest('[data-waste-remove]');if(remove){const label=remove.dataset.wasteRemove;const confirmed=await window.yardhubTypedConfirm({title:'Permanently remove this waste type?',body:'Permanently remove waste type "'+label+'"? Departed visits keep this type in their history. Only a visit still on site blocks removal.',expected:label,confirmLabel:'PERMANENTLY REMOVE',danger:true});if(!confirmed){window.GATELOG.message('Removal cancelled.',true);return}try{await api('waste-type-delete',{wasteTypeId:remove.dataset.wasteId||'',label});await reload();if(state().wasteTypes.some(item=>item.label===label))throw new Error('GitHub accepted the waste-type removal, but a fresh private-repository read still shows it. The removal is NOT confirmed.');openSettings('waste')}catch(err){window.GATELOG.message(err.message,true)}return}const disable=e.target.closest('[data-waste-disable]');if(disable){if(!(await window.yardhubConfirm({title:'Disable this waste type?',body:'Disable '+disable.dataset.wasteLabel+' for future visits? Visits already recorded will not change.',confirmLabel:'DISABLE',danger:true})))return;try{const saved=await api('waste-type-update',{wasteTypeId:disable.dataset.wasteDisable,label:disable.dataset.wasteLabel,active:false});await reload();if(!saved?.wasteType?.id||state().wasteTypes.some(item=>item.id===saved.wasteType.id))throw new Error('GitHub accepted the waste-type change, but a fresh private-repository read did not confirm that it is disabled. The change is NOT confirmed.');openSettings('waste')}catch(err){window.GATELOG.message(err.message,true)}return}const b=e.target.closest('[data-waste-edit]');if(!b)return;const label=await window.yardhubPrompt({title:'Rename waste type',body:'Type the new name for this waste type.',inputLabel:'NEW NAME',value:b.dataset.wasteLabel,confirmLabel:'RENAME'});if(!label?.trim())return;try{const saved=await api('waste-type-update',{wasteTypeId:b.dataset.wasteEdit,label:label.trim(),active:true});await reload();if(!saved?.wasteType?.id||!state().wasteTypes.some(item=>item.id===saved.wasteType.id&&item.label===label.trim()&&item.active===true))throw new Error('GitHub accepted the rename, but a fresh private-repository read did not confirm the new label. The change is NOT confirmed.');openSettings('waste')}catch(err){window.GATELOG.message(err.message,true)}};
}
async function reload(){await window.GATELOG.call('bootstrap').then(d=>Object.assign(state(),{customers:d.customers||[],vehicles:d.vehicles||[],wasteTypes:d.wasteTypes||[],customerStats:d.customerStats||{}}));}
async function customerDialog(c){const name=await window.yardhubPrompt({title:c?'Edit customer / company name':'New customer / company name',body:c?'Type the new name for this customer.':'Type the name of the new customer or company.',inputLabel:'CUSTOMER / COMPANY NAME',value:c?.customer_name||'',confirmLabel:c?'SAVE NAME':'ADD CUSTOMER'});if(!name?.trim())return;try{const saved=c?await api('customer-update',{customerId:c.id,customerName:name.trim()}):await api('customer-save',{customerName:name.trim()});await reload();const id=saved?.customer?.id||c?.id;if(!id||!state().customers.some(item=>item.id===id&&item.customer_name===name.trim()))throw new Error('GitHub accepted the customer change, but a fresh private-repository read did not confirm it. The change is NOT confirmed as saved.');window.GATELOG.showModal('catalogue')}catch(e){window.GATELOG.message(e.message,true)}}
async function removeCustomer(id){const c=state().customers.find(x=>x.id===id);if(!c){window.GATELOG.message('This customer is no longer available. Refresh the catalogue.',true);return}if(!(await window.yardhubConfirm({title:'Remove this customer?',body:'Remove '+c.customer_name+' from the active customer catalogue? Past visit records, reports and audit history will stay.',confirmLabel:'REMOVE CUSTOMER',danger:true})))return;try{await api('customer-archive',{customerId:id});await reload();if(state().customers.some(item=>item.id===id))throw new Error('GitHub accepted the customer archive request, but a fresh private-repository read still shows the customer as active. Archive is NOT confirmed.');window.GATELOG.showModal('catalogue')}catch(e){window.GATELOG.message(e.message,true)}}
async function openReports(){const modal=$('gatelogModal');if(!modal)return;const wasHidden=modal.hidden;modal.hidden=false;document.body.classList.add('gatelog-modal-open');if(wasHidden&&window.YARDHUB_MODAL_HISTORY)window.YARDHUB_MODAL_HISTORY.push();$('gatelogModalTitle').textContent='REPORT ARCHIVE';const body=$('gatelogModalBody');body.innerHTML='<div class="gatelog-empty">Loading archived reports…</div>';try{const data=await api('report-archive');body.innerHTML=(data.reports||[]).map(r=>'<article class="gatelog-customer-card"><div class="gatelog-customer-card-main"><strong>'+esc(r.period.toUpperCase())+' REPORT · '+esc(r.date_from)+' — '+esc(r.date_to)+'</strong><span>'+Number(r.report_data?.visits?.length||0)+' VISITS · '+esc(r.created_by)+'</span><small>'+esc(new Date(r.created_at).toLocaleString('en-GB'))+'</small></div><button data-report-open="'+esc(r.id)+'">OPEN PDF</button></article>').join('')||'<div class="gatelog-empty">No reports have been archived yet. Generate a daily, weekly or monthly PDF report to create the first archive entry.</div>';body.onclick=e=>{const b=e.target.closest('[data-report-open]');if(b){const r=data.reports.find(x=>x.id===b.dataset.reportOpen);if(r)printReport(r.report_data)}}}catch(e){window.GATELOG.message(e.message,true)}}
function printReport(data){const modal=$('gatelogModal'),body=$('gatelogModalBody');if(!modal||!body){window.GATELOG.message('The report could not be shown. Refresh and try again.',true);return}$('gatelogModalTitle').textContent='GATELOG REPORT';body.innerHTML='<div class="gatelog-form-actions" style="position:sticky;top:0;z-index:2;padding-top:0;background:linear-gradient(180deg,#142b3bee,#091722)"><button type="button" class="gatelog-action gatelog-action-primary" id="gatelogReportDownload">DOWNLOAD</button><button type="button" class="gatelog-action gatelog-action-primary" id="gatelogReportPrint">PRINT / SAVE PDF</button><button type="button" class="gatelog-action" data-modal-close>CLOSE</button></div><iframe id="gatelogReportFrame" title="GATELOG report" style="width:100%;height:min(70dvh,640px);border:1px solid #344d60;border-radius:10px;background:#fff;margin-top:12px"></iframe>';modal.hidden=false;document.body.classList.add('gatelog-modal-open');$('gatelogReportPrint').onclick=()=>{const f=$('gatelogReportFrame');if(f&&f.contentWindow)try{f.contentWindow.print()}catch{window.yardhubAlert('Printing did not work from this report. Tap DOWNLOAD to save the PDF instead.')}};/* The report data is already in hand, so the PDF is built in the
   background as soon as the report opens; the DOWNLOAD tap then shares the
   cached bytes synchronously, inside the gesture. If the PDF is not ready
   yet, the tap builds it synchronously when the library is loaded, or says
   so and asks for a second tap. Download messages use the modal alert: the
   workspace message sits behind this report modal. */
const gatelogArchivePdfCache={blob:null};
if(typeof window.yardhubPrepareGatelogVisitReportPdf==='function')window.yardhubPrepareGatelogVisitReportPdf(data,'archive',gatelogArchivePdfCache).catch(function(){});
$('gatelogReportDownload').onclick=()=>{
 if(typeof window.yardhubDownloadGatelogVisitReportPdfSync!=='function'){window.yardhubAlert('The PDF download helper has not loaded. Refresh WS PILOT and try again.');return}
 window.yardhubDownloadGatelogVisitReportPdfSync(data,'archive',gatelogArchivePdfCache,function(message){window.yardhubAlert(message)});
};body.querySelectorAll('[data-modal-close]').forEach(b=>b.onclick=()=>window.GATELOG.closeModal());const frame=$('gatelogReportFrame');const win=frame?frame.contentWindow:null;if(!win){window.GATELOG.message('The report could not be shown. Refresh and try again.',true);return}const rows=(data.visits||[]).map(v=>'<tr><td>'+esc(v.visit_date)+'</td><td>'+esc(v.customer_name)+'</td><td>'+esc(v.vehicle_registration_snapshot)+'</td><td>'+esc((v.waste_types||[]).join(', '))+'</td><td>'+esc(v.time_in||'')+'</td><td>'+esc(v.time_out||'—')+'</td><td>'+esc(v.status)+'</td></tr>').join('');win.document.write('<!doctype html><html><head><title>GATELOG Report</title><style>body{font:12px Arial;padding:24px;color:#17212a}h1{font-size:22px}p{color:#52606b}table{width:100%;border-collapse:collapse}th,td{padding:8px;border:1px solid #ccd3d8;text-align:left}th{background:#edf1f3}@media print{button{display:none}}</style></head><body><h1>GATELOG · '+esc(data.period.toUpperCase())+' REPORT</h1><p>'+esc(data.from)+' — '+esc(data.to)+' · '+(data.visits||[]).length+' visits</p><button onclick="window.print()">PRINT / SAVE PDF</button><table><thead><tr><th>Date</th><th>Customer</th><th>Registration</th><th>Waste</th><th>Time In</th><th>Time Out</th><th>Status</th></tr></thead><tbody>'+rows+'</tbody></table></body></html>');win.document.close()}
window.GATELOGSettings={addCustomer:()=>customerDialog(),editCustomer:id=>{const c=state().customers.find(x=>x.id===id);if(c)customerDialog(c)},removeCustomer};
document.addEventListener('gatelog:rendered',addEntryButtons);const observer=new MutationObserver(addEntryButtons);observer.observe(document.body,{childList:true,subtree:true});
window.addEventListener('yard-hub:shown',addEntryButtons);
})();