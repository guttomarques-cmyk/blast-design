// A roster entry is not evidence of attendance. Keep operation snapshots separate
// in the existing Equipe module, under the same account/project permissions.
export const TEAM_MODULE="Equipe";
export const ATTENDANCE_KIND="presenca-operacao-v1";
export const isAttendance=r=>r?.tipoRegistroEquipe===ATTENDANCE_KIND;
const text=v=>typeof v==="string"?v.trim():"";
export function teamRoster(records){
 return (Array.isArray(records)?records:[]).filter(r=>r&&!isAttendance(r)&&r._id&&text(r.nome));
}
export function attendanceRows(records,selectedId=""){
 return (Array.isArray(records)?records:[]).filter(r=>isAttendance(r)&&(!selectedId||r._id===selectedId)).slice().sort((a,b)=>String(b.data||"").localeCompare(String(a.data||""))||String(b.atualizado||"").localeCompare(String(a.atualizado||"")));
}
export function snapshotStaff(staff){
 const seen=new Set(),result=[];
 for(const p of Array.isArray(staff)?staff:[]){
  const id=String(p?.id??p?._id??"").trim(),nome=text(p?.nome);
  if(!id||!nome||seen.has(id))continue;
  seen.add(id);result.push({id,nome,funcao:text(p.funcao)});
 }
 return result;
}
export function attendanceRecord({id,projectId=null,date,operation,staff,now}){
 if(!id||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!text(operation))throw Error("Informe a data e a identificação da operação.");
 return {_id:id,_projectId:projectId||null,tipoRegistroEquipe:ATTENDANCE_KIND,data:date,operacao:text(operation),presentes:snapshotStaff(staff),atualizado:now};
}
export function attendanceLabel(record,projectLabel=""){
 return [record.data,record.operacao,projectLabel].filter(Boolean).join(" · ");
}
const el=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
function wrapper(label,input){const node=el("label");node.className="app-field";node.append(el("span",label),input);return node;}
function option(select,value,label){const item=el("option",label);item.value=value;select.append(item);}
export function addAttendanceReportSelect(host,records,{projectLabel=()=>"",defaultAll=false}={}){
 const select=el("select");select.dataset.teamReportSelect="1";select.name="presencaEquipe";
 const label=wrapper("Equipe presente — operação",select);
 const hint=el("small","Somente presenças salvas. O cadastro geral de funcionários não entra neste relatório.");hint.className="app-meta-label";
 label.append(hint);host.append(label);
 function refresh(rows,preferred){
  const previous=preferred??select.value;
  const list=attendanceRows(rows);
  select.replaceChildren();option(select,"","Todas as operações com presença registrada");
  for(const r of list)option(select,r._id,attendanceLabel(r,projectLabel(r)));
  select.value=list.some(r=>r._id===previous)?previous:(defaultAll?"":list[0]?._id||"");
 }
 refresh(records);
 return {select,refresh};
}
function localToday(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");}
export function mountTeamAttendance({host,getRoster,getOperations,scopes,currentScope=null,fixedScope=false,canWrite=true,save,onDirty=()=>{},onSaved=()=>{}}){
 const panel=el("section");panel.className="app-panel";panel.dataset.teamAttendance="1";
 const heading=el("h2","Presença na operação");
 const hint=el("p","Marque somente os funcionários que participaram. Salve a presença antes de emitir o relatório.");
 const form=el("form");form.className="app-grid";
 const scope=el("select");scope.id="team-attendance-project";
 for(const s of scopes)option(scope,s.id||"",s.label);
 scope.value=currentScope||"";scope.disabled=fixedScope;
 const existing=el("select");existing.id="team-attendance-operation";
 const date=el("input");date.type="date";date.required=true;date.id="team-attendance-date";
 const operation=el("input");operation.required=true;operation.maxLength=160;operation.placeholder="Ex.: identificação ou código da operação";operation.id="team-attendance-name";
 const list=el("div");list.id="team-attendance-list";list.className="app-field-wide";
 const count=el("p");count.id="team-attendance-count";count.setAttribute("role","status");
 const actions=el("div");actions.className="app-actions app-field-wide";
 const saveButton=el("button","Salvar presença");saveButton.className="app-btn";saveButton.type="submit";
 const status=el("p");status.id="team-attendance-status";status.className="app-feedback app-field-wide";status.setAttribute("role","status");
 const all=el("button","Marcar todos");all.type="button";all.className="app-btn secondary";
 const none=el("button","Desmarcar todos");none.type="button";none.className="app-btn secondary";
 actions.append(all,none,saveButton);
 form.append(wrapper("Projeto da operação",scope),wrapper("Operação salva",existing),wrapper("Data da operação",date),wrapper("Identificação da operação",operation),list,count,actions,status);
 panel.append(heading,hint,form);host.append(panel);
 let selected=new Map(),editing=null,dirty=false,busy=false;
 const projectId=()=>scope.value||null;
 const ops=()=>attendanceRows(getOperations()).filter(r=>(r._projectId||null)===projectId());
 const markDirty=()=>{dirty=true;onDirty();};
 const updateCount=()=>{
  const saved=Boolean(editing&&!dirty);
  count.textContent=selected.size+" funcionário(s) presente(s) marcado(s) · "+(date.value?date.value.split("-").reverse().join("/"):"Data não informada")+(saved?" · Registro salvo":" · Seleção atual");
 };
 function renderRoster(){
  const roster=snapshotStaff(getRoster()),combined=new Map(roster.map(p=>[p.id,p]));
  // A historical person removed from the directory is still part of a saved
  // operation until the user explicitly unchecks that entry.
  for(const [id,staff] of selected)if(!combined.has(id))combined.set(id,staff);
  list.replaceChildren();
  if(!combined.size)list.append(el("p","Cadastre os funcionários para montar a lista de presença."));
  for(const staff of [...combined.values()].sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR"))){
   const label=el("label");label.className="app-panel";label.style.cssText="display:flex;align-items:center;gap:12px;padding:12px;margin:6px 0;cursor:pointer";
   const input=el("input");input.type="checkbox";input.checked=selected.has(staff.id);input.dataset.teamPerson=staff.id;input.disabled=!canWrite;input.style.cssText="width:20px;height:20px;flex:0 0 20px;accent-color:#d4af37";
   const details=el("span");details.append(el("strong",staff.nome));if(staff.funcao)details.append(el("small"," · "+staff.funcao));if(!roster.some(p=>p.id===staff.id))details.append(el("small"," · cadastro não disponível"));
   label.append(input,details);list.append(label);
   input.onchange=()=>{if(input.checked)selected.set(staff.id,staff);else selected.delete(staff.id);markDirty();updateCount();};
  }
  updateCount();
 }
 function refreshOperations(preferred=""){
  existing.replaceChildren();option(existing,"","Nova operação");
  for(const r of ops())option(existing,r._id,attendanceLabel(r));
  existing.value=preferred&&ops().some(r=>r._id===preferred)?preferred:"";
 }
 function loadSelection(){
  editing=ops().find(r=>r._id===existing.value)||null;
  date.value=editing?.data||localToday();operation.value=editing?.operacao||"";
  selected=new Map(snapshotStaff(editing?.presentes).map(p=>[p.id,p]));
  dirty=false;status.textContent=editing?"Presença salva — revise a seleção se precisar corrigir.":"";renderRoster();
 }
 existing.onchange=()=>{if(dirty&&!confirm("Descartar as alterações de presença ainda não salvas?")){existing.value=editing?._id||"";return;}loadSelection();};
 let previousScope=scope.value;
 scope.onchange=()=>{if(dirty&&!confirm("Trocar o projeto e descartar a presença não salva?")){scope.value=previousScope;return;}previousScope=scope.value;refreshOperations();loadSelection();};
 date.oninput=operation.oninput=()=>{markDirty();updateCount();};
 all.onclick=()=>{for(const staff of snapshotStaff(getRoster()))selected.set(staff.id,staff);markDirty();renderRoster();};
 none.onclick=()=>{selected.clear();markDirty();renderRoster();};
 if(!canWrite){operation.readOnly=true;date.readOnly=true;actions.hidden=true;}
 form.onsubmit=async event=>{
  event.preventDefault();if(busy||!canWrite)return;
  const duplicate=ops().find(r=>r._id!==editing?._id&&r.data===date.value&&text(r.operacao).toLocaleLowerCase("pt-BR")===text(operation.value).toLocaleLowerCase("pt-BR"));
  if(duplicate){status.textContent="Já existe uma presença para esta data e operação. Selecione a operação salva para editar.";return;}
  if(!selected.size&&!confirm("Salvar esta operação sem nenhum funcionário presente?"))return;
  busy=true;saveButton.disabled=true;form.inert=true;status.textContent="Salvando presença…";
  try{
   const record=attendanceRecord({id:editing?._id||crypto.randomUUID(),projectId:projectId(),date:date.value,operation:operation.value,staff:[...selected.values()],now:new Date().toISOString()});
   const saved=await save(record,editing);
   if(!panel.isConnected)return;
   refreshOperations(saved?._id||record._id);loadSelection();status.textContent="Presença salva: "+selected.size+" funcionário(s).";onSaved(saved||record);
  }catch(error){status.textContent="Não foi possível salvar a presença: "+error.message;}
  finally{busy=false;saveButton.disabled=false;form.inert=false;}
 };
 refreshOperations(ops().find(r=>r.data===localToday())?._id||"");loadSelection();
 return {panel,refresh(){if(panel.isConnected)renderRoster();}};
}
