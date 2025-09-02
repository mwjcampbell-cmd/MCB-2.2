/* ====== Simple IndexedDB wrapper (single 'app' store) ====== */
const DB_NAME = 'MattyMCBDB';
const DB_VERSION = 1;
const APP_STORE = 'app_store';

function openDB(){
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if(!db.objectStoreNames.contains(APP_STORE)){
        db.createObjectStore(APP_STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror = (e) => reject(e.target.error);
  });
}

async function idbGet(key){
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(APP_STORE, 'readonly');
    const store = tx.objectStore(APP_STORE);
    const r = store.get(key);
    r.onsuccess = () => resolve(r.result ? r.result.value : null);
    r.onerror = () => reject(r.error);
  });
}

async function idbSet(key, value){
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(APP_STORE, 'readwrite');
    const store = tx.objectStore(APP_STORE);
    const r = store.put({ key, value });
    r.onsuccess = () => resolve(true);
    r.onerror = () => reject(r.error);
  });
}

/* ====== App state ====== */
let workLogs = [], sites = [], tasks = [], events = [], materials = [], cuttingList = [];
let editingLogIndex = null;

/* ====== Load & Save ====== */
async function loadAll(){
  workLogs = (await idbGet('workLogs')) || [];
  sites = (await idbGet('sites')) || [];
  tasks = (await idbGet('tasks')) || [];
  events = (await idbGet('events')) || [];
  materials = (await idbGet('materials')) || [];
  cuttingList = (await idbGet('cuttingList')) || [];
}

async function saveAll(){
  await idbSet('workLogs', workLogs);
  await idbSet('sites', sites);
  await idbSet('tasks', tasks);
  await idbSet('events', events);
  await idbSet('materials', materials);
  await idbSet('cuttingList', cuttingList);
}

/* ====== Helpers ====== */
function nzDate(d){
  if(!d) return '';
  const date = new Date(d);
  return date.toLocaleDateString('en-NZ',{weekday:'short', day:'2-digit', month:'2-digit', year:'numeric'});
}
function createEl(tag, attrs={}, html=''){
  const el = document.createElement(tag);
  Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));
  el.innerHTML = html;
  return el;
}
function show(id){
  document.querySelectorAll('main section').forEach(s=>s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  if(id==='work'){ populateSites(); populateTasks(); renderLogs(); }
  if(id==='calendar'){ populateSites(); renderEvents(); }
  if(id==='materials'){ populateSites(); renderMaterials(); }
  if(id==='reports'){ populateSitesForReport(); renderReport(); }
  if(id==='cutting'){ renderCuttingList(); }
  renderHome();
}

/* ====== Work Logs ====== */
function addTaskRow(preset={task:'',hours:''}){
  const wrap=document.getElementById('taskRows');
  const row=createEl('div',{class:'row'});
  const taskSel=createEl('select',{class:'taskSel'});
  tasks.forEach(t=>{
    const o=document.createElement('option'); o.value=t; o.textContent=t;
    if(t===preset.task)o.selected=true;
    taskSel.appendChild(o);
  });
  const hrs=createEl('input',{type:'number', step:'0.25', min:'0', class:'taskHrs', placeholder:'Hours'});
  if(preset.hours) hrs.value=preset.hours;
  const del=createEl('button',{class:'btn small'},'Delete Row');
  del.onclick=()=>row.remove();
  row.appendChild(taskSel); row.appendChild(hrs); row.appendChild(del);
  wrap.appendChild(row);
}
function resetLogForm(){
  document.getElementById('logDate').value='';
  document.getElementById('logSite').value=sites[0]?.name || '';
  document.getElementById('logNotes').value='';
  document.getElementById('taskRows').innerHTML='';
  addTaskRow(); editingLogIndex=null;
  document.getElementById('cancelLogBtn').style.display='none';
  document.getElementById('saveLogBtn').textContent='Add Log';
}
async function saveLog(){
  const date=document.getElementById('logDate').value;
  const site=document.getElementById('logSite').value;
  const notes=document.getElementById('logNotes').value;
  const rows=Array.from(document.querySelectorAll('#taskRows .row'));
  const items=rows.map(r=>{
    const task=r.querySelector('.taskSel').value;
    const hours=r.querySelector('.taskHrs').value;
    return task && hours ? {task,hours} : null;
  }).filter(Boolean);
  const entry={date,site,tasks:items,notes};
  if(editingLogIndex!==null){ workLogs[editingLogIndex]=entry; } else { workLogs.push(entry); }
  await saveAll(); renderLogs(); resetLogForm();
}
function editLog(i){
  const l=workLogs[i]; editingLogIndex=i;
  document.getElementById('logDate').value=l.date;
  document.getElementById('logSite').value=l.site;
  document.getElementById('logNotes').value=l.notes || '';
  document.getElementById('taskRows').innerHTML='';
  (l.tasks||[]).forEach(t=>addTaskRow(t));
  document.getElementById('cancelLogBtn').style.display='inline-block';
  document.getElementById('saveLogBtn').textContent='Update Log';
}
async function cancelLogEdit(){ resetLogForm(); }
async function deleteLog(i){
  if(!confirm('Delete this log?')) return;
  workLogs.splice(i,1);
  await saveAll(); renderLogs();
}
function renderLogs(){
  const out=document.getElementById('logsList'); out.innerHTML='';
  workLogs.sort((a,b)=>new Date(a.date)-new Date(b.date));
  workLogs.forEach((l,i)=>{
    const card=createEl('div',{class:'entry-card'});
    card.innerHTML=`<strong>${nzDate(l.date)}</strong><br>${l.site}<br>${(l.tasks||[]).map(t=>t.task+' ('+t.hours+'h)').join(', ')}<br>${l.notes||''}`;
    const act=createEl('div',{class:'entry-actions'});
    const eBtn=createEl('button',{class:'btn small'},'Edit'); eBtn.onclick=()=>editLog(i);
    const dBtn=createEl('button',{class:'btn small'},'Delete'); dBtn.onclick=()=>deleteLog(i);
    act.appendChild(eBtn); act.appendChild(dBtn); card.appendChild(act);
    out.appendChild(card);
  });
}

/* ====== Sites ====== */
async function saveSite(){
  const name=document.getElementById('siteName').value.trim();
  const addr=document.getElementById('siteAddress').value.trim();
  const contact=document.getElementById('siteContact').value.trim();
  const notes=document.getElementById('siteNotes').value.trim();
  if(!name) return alert('Enter site name');
  const siteObj={name,address:addr,contact,notes};
  const idx=document.getElementById('editSiteIndex').value;
  if(idx){ sites[idx]=siteObj; } else { sites.push(siteObj); }
  await saveAll(); renderSites(); resetSiteForm();
}
function resetSiteForm(){ document.getElementById('siteName').value=''; document.getElementById('siteAddress').value=''; document.getElementById('siteContact').value=''; document.getElementById('siteNotes').value=''; document.getElementById('editSiteIndex').value=''; document.getElementById('cancelSiteBtn').style.display='none'; document.getElementById('saveSiteBtn').textContent='Add Site'; }
function editSite(i){ const s=sites[i]; document.getElementById('siteName').value=s.name; document.getElementById('siteAddress').value=s.address; document.getElementById('siteContact').value=s.contact; document.getElementById('siteNotes').value=s.notes; document.getElementById('editSiteIndex').value=i; document.getElementById('cancelSiteBtn').style.display='inline-block'; document.getElementById('saveSiteBtn').textContent='Update Site'; }
async function cancelSiteEdit(){ resetSiteForm(); }
async function deleteSite(i){ if(!confirm('Delete site?')) return; sites.splice(i,1); await saveAll(); renderSites(); }
function renderSites(){
  const out=document.getElementById('sitesList'); out.innerHTML='';
  sites.forEach((s,i)=>{
    const card=createEl('div',{class:'entry-card'});
    card.innerHTML=`<strong>${s.name}</strong><br>${s.address||''}<br>${s.contact||''}<br>${s.notes||''}`;
    const act=createEl('div',{class:'entry-actions'});
    const e=createEl('button',{class:'btn small'},'Edit'); e.onclick=()=>editSite(i);
    const d=createEl('button',{class:'btn small'},'Delete'); d.onclick=()=>deleteSite(i);
    act.appendChild(e); act.appendChild(d); card.appendChild(act);
    out.appendChild(card);
  });
}

/* ====== Tasks ====== */
function startTaskEdit(i){ document.getElementById('editTaskIndex').value = i; document.getElementById('newTask').value = tasks[i]; document.getElementById('addTaskBtn').style.display='none'; document.getElementById('updateTaskBtn').style.display='inline-block'; document.getElementById('cancelTaskBtn').style.display='inline-block'; }
async function addTask(){ const t=document.getElementById('newTask').value.trim(); if(!t) return; tasks.push(t); await saveAll(); renderTasks(); document.getElementById('newTask').value=''; }
async function updateTask(){ const idx=document.getElementById('editTaskIndex').value; const t=document.getElementById('newTask').value.trim(); if(idx==='' || !t) return; tasks[idx]=t; await saveAll(); renderTasks(); cancelTaskEdit(); }
function cancelTaskEdit(){ document.getElementById('editTaskIndex').value=''; document.getElementById('newTask').value=''; document.getElementById('addTaskBtn').style.display='inline-block'; document.getElementById('updateTaskBtn').style.display='none'; document.getElementById('cancelTaskBtn').style.display='none'; }
async function deleteTask(i){ if(!confirm('Delete task?')) return; tasks.splice(i,1); await saveAll(); renderTasks(); }
function renderTasks(){ const out=document.getElementById('tasksList'); out.innerHTML=''; tasks.forEach((t,i)=>{ const card=createEl('div',{class:'entry-card'},t); const e=createEl('button',{class:'btn small right'},'Edit'); e.onclick=()=>startTaskEdit(i); const d=createEl('button',{class:'btn small right'},'Delete'); d.onclick=()=>deleteTask(i); card.appendChild(e); card.appendChild(d); out.appendChild(card); }); populateTasks(); }

/* ====== Events (Calendar) ====== */
async function saveEvent(){ const title=document.getElementById('eventTitle').value.trim(); const date=document.getElementById('eventDateTime').value; const site=document.getElementById('eventSite').value; const notes=document.getElementById('eventNotes').value.trim(); if(!title||!date) return alert('Enter title & date'); const e={title,date,site,notes}; const idx=document.getElementById('editEventIndex').value; if(idx){ events[idx]=e; } else { events.push(e); } await saveAll(); renderEvents(); resetEventForm(); }
function resetEventForm(){ document.getElementById('eventTitle').value=''; document.getElementById('eventDateTime').value=''; document.getElementById('eventSite').value=sites[0]?.name||''; document.getElementById('eventNotes').value=''; document.getElementById('editEventIndex').value=''; document.getElementById('cancelEventBtn').style.display='none'; document.getElementById('saveEventBtn').textContent='Add Event'; }
function editEvent(i){ const e=events[i]; document.getElementById('eventTitle').value=e.title; document.getElementById('eventDateTime').value=e.date; document.getElementById('eventSite').value=e.site; document.getElementById('eventNotes').value=e.notes; document.getElementById('editEventIndex').value=i; document.getElementById('cancelEventBtn').style.display='inline-block'; document.getElementById('saveEventBtn').textContent='Update Event'; }
async function cancelEventEdit(){ resetEventForm(); }
async function deleteEvent(i){ if(!confirm('Delete event?')) return; events.splice(i,1); await saveAll(); renderEvents(); }
function renderEvents(){ const out=document.getElementById('eventsList'); out.innerHTML=''; events.sort((a,b)=>new Date(a.date)-new Date(b.date)); events.forEach((e,i)=>{ const card=createEl('div',{class:'entry-card'}); card.innerHTML=`<strong>${e.title}</strong><br>${nzDate(e.date)}<br>${e.site||''}<br>${e.notes||''}`; const act=createEl('div',{class:'entry-actions'}); const ed=createEl('button',{class:'btn small'},'Edit'); ed.onclick=()=>editEvent(i); const del=createEl('button',{class:'btn small'},'Delete'); del.onclick=()=>deleteEvent(i); act.appendChild(ed); act.appendChild(del); card.appendChild(act); out.appendChild(card); }); }

/* ====== Materials ====== */
async function saveMaterial(){ const name=document.getElementById('matName').value.trim(); const site=document.getElementById('matSite').value; const due=document.getElementById('matDue').value; const notes=document.getElementById('matNotes').value.trim(); const status=document.getElementById('matStatus').value; if(!name||!site||!due) return alert('Enter name, site & due date'); const m={name,site,due,notes,status}; const idx=document.getElementById('editMaterialIndex').value; if(idx){ materials[idx]=m; } else { materials.push(m); } await saveAll(); renderMaterials(); resetMaterialForm(); }
function resetMaterialForm(){ document.getElementById('matName').value=''; document.getElementById('matSite').value=sites[0]?.name||''; document.getElementById('matDue').value=''; document.getElementById('matNotes').value=''; document.getElementById('matStatus').value='Pending'; document.getElementById('editMaterialIndex').value=''; document.getElementById('cancelMaterialBtn').style.display='none'; document.getElementById('saveMaterialBtn').textContent='Add Material'; }
function editMaterial(i){ const m=materials[i]; document.getElementById('matName').value=m.name; document.getElementById('matSite').value=m.site; document.getElementById('matDue').value=m.due; document.getElementById('matNotes').value=m.notes; document.getElementById('matStatus').value=m.status; document.getElementById('editMaterialIndex').value=i; document.getElementById('cancelMaterialBtn').style.display='inline-block'; document.getElementById('saveMaterialBtn').textContent='Update Material'; }
async function cancelMaterialEdit(){ resetMaterialForm(); }
async function deleteMaterial(i){ if(!confirm('Delete material?')) return; materials.splice(i,1); await saveAll(); renderMaterials(); }
function renderMaterials(){ const out=document.getElementById('materialsList'); out.innerHTML=''; materials.sort((a,b)=>new Date(a.due)-new Date(b.due)); materials.forEach((m,i)=>{ const card=createEl('div',{class:'entry-card'}); card.innerHTML=`<strong>${m.name}</strong> — ${nzDate(m.due)} <span class='pill'>${m.status}</span><br>${m.site}<br>${m.notes||''}`; const act=createEl('div',{class:'entry-actions'}); const ed=createEl('button',{class:'btn small'},'Edit'); ed.onclick=()=>editMaterial(i); const del=createEl('button',{class:'btn small'},'Delete'); del.onclick=()=>deleteMaterial(i); act.appendChild(ed); act.appendChild(del); card.appendChild(act); out.appendChild(card); }); }

/* ====== Cutting List ====== */
function startCuttingEdit(i){ document.getElementById('editCutIndex').value = i; document.getElementById('cuttingItem').value = cuttingList[i]; document.getElementById('addCutBtn').style.display='none'; document.getElementById('updateCutBtn').style.display='inline-block'; document.getElementById('cancelCutBtn').style.display='inline-block'; }
async function addCuttingItem(){ const item=document.getElementById('cuttingItem').value.trim(); if(!item) return; cuttingList.push(item); await saveAll(); renderCuttingList(); document.getElementById('cuttingItem').value=''; }
async function updateCuttingItem(){ const idx=document.getElementById('editCutIndex').value; const item=document.getElementById('cuttingItem').value.trim(); if(idx===''||!item) return; cuttingList[idx]=item; await saveAll(); renderCuttingList(); cancelCuttingEdit(); }
function cancelCuttingEdit(){ document.getElementById('editCutIndex').value=''; document.getElementById('cuttingItem').value=''; document.getElementById('addCutBtn').style.display='inline-block'; document.getElementById('updateCutBtn').style.display='none'; document.getElementById('cancelCutBtn').style.display='none'; }
async function deleteCuttingItem(i){ if(!confirm('Delete item?')) return; cuttingList.splice(i,1); await saveAll(); renderCuttingList(); }
function renderCuttingList(){ const out=document.getElementById('cuttingList'); out.innerHTML=''; cuttingList.forEach((c,i)=>{ const card=createEl('div',{class:'entry-card'},c); const ed=createEl('button',{class:'btn small right'},'Edit'); ed.onclick=()=>startCuttingEdit(i); const del=createEl('button',{class:'btn small right'},'Delete'); del.onclick=()=>deleteCuttingItem(i); card.appendChild(ed); card.appendChild(del); out.appendChild(card); }); }

/* ====== Reports ====== */
function populateSitesForReport(){ const sel=document.getElementById('reportSite'); sel.innerHTML="<option value=''>Select Site</option>"; sites.forEach(s=>{ const o=document.createElement('option'); o.value=s.name; o.textContent=s.name; sel.appendChild(o); }); }
function renderReport(){ const siteName=document.getElementById('reportSite').value; const out=document.getElementById('reportOutput'); out.innerHTML=''; if(!siteName) return; const siteLogs=workLogs.filter(l=>l.site===siteName).sort((a,b)=>new Date(a.date)-new Date(b.date)); if(siteLogs.length){ const wl=createEl('div',{class:'panel'},'<h3>Work Logs</h3>'); siteLogs.forEach(l=>{ const card=createEl('div',{class:'entry-card'}); card.innerHTML=`<strong>${nzDate(l.date)}</strong><br>${(l.tasks||[]).map(t=>t.task+' ('+t.hours+'h)').join(', ')}<br>${l.notes||''}`; wl.appendChild(card); }); out.appendChild(wl); } const siteMats=materials.filter(m=>m.site===siteName).sort((a,b)=>new Date(a.due)-new Date(b.due)); if(siteMats.length){ const wl=createEl('div',{class:'panel'},'<h3>Materials</h3>'); siteMats.forEach(m=>{ const card=createEl('div',{class:'entry-card'}); card.innerHTML=`<strong>${m.name}</strong> — ${nzDate(m.due)} <span class='pill'>${m.status}</span><br>${m.notes||''}`; wl.appendChild(card); }); out.appendChild(wl); } const siteEv=events.filter(e=>e.site===siteName).sort((a,b)=>new Date(a.date)-new Date(b.date)); if(siteEv.length){ const wl=createEl('div',{class:'panel'},'<h3>Events</h3>'); siteEv.forEach(e=>{ const card=createEl('div',{class:'entry-card'}); card.innerHTML=`<strong>${e.title}</strong> — ${nzDate(e.date)}<br>${e.notes||''}`; wl.appendChild(card); }); out.appendChild(wl); } }

/* ====== Settings ====== */
async function clearAllData(){ if(!confirm('Clear all data? This cannot be undone.')) return; workLogs=[]; sites=[]; tasks=[]; events=[]; materials=[]; cuttingList=[]; await saveAll(); renderAll(); }

/* ====== Home ====== */
function renderHome(){ const hE=document.getElementById('homeEvents'); hE.innerHTML=''; events.sort((a,b)=>new Date(a.date)-new Date(b.date)).slice(0,5).forEach(e=>{ const c=createEl('div',{class:'entry-card'},`<strong>${e.title}</strong> — ${nzDate(e.date)}<br>${e.site||''}`); hE.appendChild(c); }); const hL=document.getElementById('homeLogs'); hL.innerHTML=''; workLogs.sort((a,b)=>new Date(b.date)-new Date(a.date)).slice(0,5).forEach(l=>{ const c=createEl('div',{class:'entry-card'},`${nzDate(l.date)} — ${l.site}<br>${(l.tasks||[]).map(t=>t.task+'('+t.hours+'h)').join(', ')}`); hL.appendChild(c); }); const hM=document.getElementById('homeMaterials'); hM.innerHTML=''; materials.filter(m=>m.status==='Pending').slice(0,5).forEach(m=>{ const c=createEl('div',{class:'entry-card'},`${m.name} — ${nzDate(m.due)} — ${m.site}`); hM.appendChild(c); }); }

/* ====== Populate dropdowns/selects ====== */
function populateSites(){ const sels=document.querySelectorAll('#logSite,#eventSite,#matSite'); sels.forEach(s=>{ s.innerHTML=''; sites.forEach(site=>{ const o=document.createElement('option'); o.value=site.name; o.textContent=site.name; s.appendChild(o); }); }); }
function populateTasks(){ const wrap=document.getElementById('taskRows'); wrap.querySelectorAll('select').forEach(sel=>{ sel.innerHTML=''; tasks.forEach(t=>{ const o=document.createElement('option'); o.value=t; o.textContent=t; sel.appendChild(o); }); }); }

/* ====== Render helpers ====== */
function renderAll(){ renderSites(); renderTasks(); renderLogs(); renderEvents(); renderMaterials(); renderCuttingList(); populateSitesForReport(); renderReport(); renderHome(); }

/* ====== Menu dropdown toggle ====== */
function toggleMenu(force) {
  const btn = document.getElementById('menuBtn');
  const menu = document.getElementById('menuDropdown');
  if(!btn || !menu) return;
  const isShown = menu.classList.contains('show');
  const shouldShow = typeof force === 'boolean' ? force : !isShown;
  if(shouldShow) {
    menu.classList.add('show');
    menu.setAttribute('aria-hidden','false');
    btn.setAttribute('aria-expanded','true');
    document.body.style.touchAction = 'none';
  } else {
    menu.classList.remove('show');
    menu.setAttribute('aria-hidden','true');
    btn.setAttribute('aria-expanded','false');
    document.body.style.touchAction = '';
  }
}

document.addEventListener('DOMContentLoaded', async ()=>{
  await loadAll();
  renderAll();
  const btn = document.getElementById('menuBtn');
  const menu = document.getElementById('menuDropdown');
  if(btn && menu){
    btn.addEventListener('click', (e)=>{ e.stopPropagation(); toggleMenu(); });
    document.addEventListener('click', (ev)=>{ if(menu.classList.contains('show') && !menu.contains(ev.target) && ev.target !== btn) toggleMenu(false); });
    document.addEventListener('keydown', (ev)=>{ if(ev.key==='Escape' && menu.classList.contains('show')) toggleMenu(false); });
  }
});