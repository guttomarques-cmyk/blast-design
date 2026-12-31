import {QUALITY_MODULE,isQualityInspection,qualityMetrics,inspectionSummary,qualityRecord,qualitySourceSnapshot,CHECKS,CHECK_STATES,UNIT_STATES,ISSUE_STATES,PRIORITIES} from "./quality-inspection.js";
import {bindPhotoPicker,appendPhotoAttachments} from "./photo-attachments.js";
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const option=(select,v,label)=>{const o=el("option",label);o.value=v;select.append(o);};
const button=(label,fn,secondary=true)=>{const b=el("button",label,"app-btn"+(secondary?" secondary":""));b.type="button";b.onclick=fn;return b;};
const field=(label,input)=>{const l=el("label",undefined,"app-field");l.append(el("span",label),input);return l;};
const input=(name,type="text",limit=160)=>{const e=el(type==="textarea"?"textarea":"input");e.name=name;if(type!=="textarea")e.type=type;else e.rows=3;e.maxLength=limit;return e;};
const select=(name,options)=>{const e=el("select");e.name=name;for(const [v,t] of Object.entries(options))option(e,v,t);return e;};
const localDate=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};
const id=()=>globalThis.crypto?.randomUUID?.()||"iq-"+Date.now()+"-"+Math.random().toString(36).slice(2);
const labels=[["bancada","Bancada / área"],["data","Data da inspeção","date"],["hora","Horário","time"],["turno","Turno"],["responsavel","Inspetor responsável"],["empresa","Empresa responsável"],["equipamento","Identificação da perfuratriz"],["operador","Operador / equipe"],["metodo","Método de conferência"],["instrumento","Instrumento utilizado"],["identificacaoInstrumento","Identificação / série do instrumento"],["validadeCalibracao","Validade da calibração (quando aplicável)","date"],["referencia","Documento / procedimento de referência","text",300],["observacoes","Parecer e observações","textarea",2000]];
const categories={"": "Selecione…","Condição observada":"Condição observada","Documentação":"Documentação","Identificação":"Identificação","Equipamento":"Equipamento","Medição / evidência":"Medição / evidência","Segurança da área":"Segurança da área","Outros":"Outros"};
const labelFor=r=>[r.codigo||"Inspeção anterior",r.bancada,r.data].filter(Boolean).join(" · ");
export function mountQualityInspection({host,scopes,initialScope=null,fixedScope=false,getRecords,getSources,getStaff=()=>[],technician="",canWrite=true,save,onPrint,onDirty=()=>{},onSaved=()=>{}}){
 const container=el("div",undefined,"quality-workspace");container.dataset.qualityWorkspace="1";host.append(container);
 const header=el("section",undefined,"app-panel");
 const scope=select("qualityScope",{});scope.id="quality-scope";
 for(const p of scopes)option(scope,p.id||"",p.label);
 scope.value=initialScope||"";scope.disabled=fixedScope;
 const history=select("qualityHistory",{});history.id="quality-history";
 const selectorGrid=el("div",undefined,"app-grid");selectorGrid.append(field("Projeto",scope),field("Inspeção salva / histórico",history));header.append(selectorGrid);
 const stats=el("div",undefined,"quality-stats");stats.id="quality-dashboard";header.append(stats);
 const headActions=el("div",undefined,"app-actions");
 const printSelected=button("PDF desta inspeção",()=>{if(editing)onPrint([editing],scope.value||null);});
 const printAll=button("PDF do histórico do projeto",()=>onPrint(records(),scope.value||null,true));
 headActions.append(printSelected,printAll);header.append(headActions);container.append(header);
 const form=el("form",undefined,"app-panel quality-form");form.id="quality-form";container.append(form);
 const feedback=el("p",undefined,"app-feedback");feedback.id="quality-feedback";feedback.setAttribute("role","status");container.append(feedback);
 const legacy=el("section",undefined,"app-panel");legacy.hidden=true;container.append(legacy);
 let editing=null,source=null,units=[],checks={},issues=[],scopeBefore=scope.value,dirty=false,busy=false,newId=null,picker=null;
 const records=()=>getRecords(scope.value||null).filter(r=>r&&(r._projectId||null)===(scope.value||null)).sort((a,b)=>String(b.data||"").localeCompare(String(a.data||""))||String(b.atualizado||"").localeCompare(String(a.atualizado||"")));
 function setDirty(v=true){dirty=v;onDirty(v);}
 function guard(){return !busy&&(!dirty||confirm("Há alterações não salvas. Descartá-las?"));}
 function stat(label,n){const b=el("div",undefined,"quality-tile");b.append(el("small",label),el("strong",String(n)));return b;}
 function drawStats(){const s=inspectionSummary(records());stats.replaceChildren(stat("Inspeções salvas",s.inspections),stat("Ocorrências pendentes",s.open),stat("Encerradas",s.closed),stat("Registros anteriores",s.legacy));}
 function drawHistory(preferred=""){history.replaceChildren();option(history,"","Nova inspeção");for(const r of records())if(r._id)option(history,r._id,labelFor(r)+(isQualityInspection(r)?"":" · modelo anterior"));history.value=preferred;drawStats();}
 function setFieldsDisabled(){for(const node of form.querySelectorAll("input,select,textarea,button")){if(!canWrite||busy)node.disabled=true;else if(node.dataset.locked!=="1")node.disabled=false;}history.disabled=busy;scope.disabled=busy||fixedScope;}
 function load(record){
  editing=record||null;newId=record?._id||null;feedback.textContent="";legacy.hidden=true;form.hidden=false;
  printSelected.disabled=!editing;printAll.disabled=!records().length;
  if(record&&!isQualityInspection(record)){
   form.hidden=true;legacy.hidden=false;
   legacy.replaceChildren(el("h2","Registro histórico — modelo anterior"),el("p","Registro preservado sem conversão automática. Os valores originais continuam disponíveis no PDF."));
   for(const [k,v] of Object.entries(record))if(!k.startsWith("_")&&typeof v==="string"&&v.trim()&&!v.startsWith("data:")){const row=el("p");row.append(el("strong",k+": "),document.createTextNode(v));legacy.append(row);}
   setDirty(false);return;
  }
  source=qualitySourceSnapshot(record?.fonteInspecao);units=structuredClone(record?.unidadesInspecao||[]);checks={...(record?.checklistInspecao||{})};issues=structuredClone(record?.ocorrenciasInspecao||[]);
  form.replaceChildren();
  const top=el("div",undefined,"app-grid");const sourceSelect=select("qualitySource",{});sourceSelect.id="quality-source";option(sourceSelect,"","Sem referência vinculada");
  const sources=getSources(scope.value||null);
  if(source&&!sources.some(s=>s.id===source.id))sources.unshift(source);
  for(const s of sources)option(sourceSelect,s.id,s.label);
  sourceSelect.value=source?.id||"";if(editing){sourceSelect.dataset.locked="1";sourceSelect.disabled=true;}
  const sourceHint=el("p","Vincule os dados existentes. A lista de itens é uma referência documental; nenhuma inspeção é presumida.","app-feedback app-field-wide");
  top.append(field("Bancada / croqui de referência",sourceSelect),sourceHint);
  const controls={};
  for(const [name,label,type,limit] of labels){const c=input(name,type,limit);c.value=record?.[name]??(name==="data"?localDate():name==="responsavel"?technician:"");controls[name]=c;const row=field(label,c);if(!["bancada","data","responsavel"].includes(name)){const hint=el("small","Opcional");hint.className="app-meta-label";row.append(hint);}if(type==="textarea")row.classList.add("app-field-wide");top.append(row);}
  for(const n of ["bancada","data","responsavel"])controls[n].required=true;
  controls.bancada.readOnly=Boolean(source?.bancada);
  const staffList=el("datalist");staffList.id="quality-staff-options";for(const person of getStaff())if(person.nome){const o=el("option");o.value=person.nome;staffList.append(o);}
  for(const n of ["responsavel","operador"])controls[n].setAttribute("list",staffList.id);
  form.append(el("h2",editing?"Inspeção "+editing.codigo:"Nova inspeção"),top,staffList);
  const metricBox=el("div",undefined,"quality-stats");metricBox.id="quality-inspection-metrics";
  const checkGrid=el("div",undefined,"app-grid quality-checks");
  const checkSection=el("section",undefined,"quality-section");checkSection.append(el("h3","Checklist da inspeção"),el("p","Registre apenas condições observadas. Não verificado e não aplicável são distintos."),checkGrid);
  for(const [key,label] of CHECKS){const c=select("check-"+key,CHECK_STATES);c.value=checks[key]||"unknown";c.dataset.qualityCheck=key;c.onchange=()=>{checks[key]=c.value;updateMetrics();};checkGrid.append(field(label,c));}
  const unitSection=el("section",undefined,"quality-section");const unitList=el("div",undefined,"quality-unit-list");unitList.id="quality-unit-list";
  const filter=select("quality-filter",{"all":"Todos os itens","unknown":"Não inspecionados","observed":"Sem irregularidade observada","issue":"Com ocorrência"});const search=input("quality-unit-search","search",80);search.placeholder="Identificador do item";
  const filterGrid=el("div",undefined,"app-grid");filterGrid.append(field("Filtrar itens",filter),field("Pesquisar",search));
  unitSection.append(el("h3","Acompanhamento por item da referência"),metricBox,filterGrid,unitList);
  function updateMetrics(){const m=qualityMetrics({fonteInspecao:source,unidadesInspecao:units,checklistInspecao:checks,ocorrenciasInspecao:issues});metricBox.replaceChildren(stat("Itens da referência",m.total||"—"),stat("Inspecionados",m.inspected),stat("Com ocorrência",m.issue),stat("Não inspecionados",m.total?m.unknown:"—"),stat("Cobertura",m.coverage===null?"—":m.coverage.toLocaleString("pt-BR",{maximumFractionDigits:1})+"%"),stat("Checklist",m.checkCount+"/"+m.checkTotal));}
  function drawUnits(){
   unitList.replaceChildren();
   if(!units.length){unitList.append(el("p","Sem lista de itens vinculada. Use o checklist e as ocorrências da inspeção."));return;}
   const matches=units.filter(u=>(filter.value==="all"||u.state===filter.value)&&u.id.toLowerCase().includes(search.value.toLowerCase()));
   for(const u of matches){
    const row=el("div",undefined,"quality-unit");row.append(el("strong","Furo "+u.id));const c=select("item-"+u.id,UNIT_STATES);c.value=u.state;c.dataset.qualityUnit=u.id;c.setAttribute("aria-label","Inspeção do furo "+u.id);c.onchange=()=>{u.state=c.value;setDirty();updateMetrics();if(filter.value!=="all")drawUnits();};row.append(c);unitList.append(row);
   }
   if(!matches.length)unitList.append(el("p","Nenhum item neste filtro."));
   setFieldsDisabled();
  }
  filter.onchange=drawUnits;search.oninput=drawUnits;
  const issueSection=el("section",undefined,"quality-section");const issueList=el("div");issueList.id="quality-issues";
  const addIssue=button("Adicionar ocorrência",()=>{issues.push({id:id(),categoria:"",descricao:"",prioridade:"",state:"open"});setDirty();drawIssues();updateMetrics();},false);
  issueSection.append(el("h3","Ocorrências e ações corretivas"),el("p","A prioridade e o encerramento são declarados pelo responsável. O aplicativo não libera operações."),issueList,addIssue);
  function drawIssues(){issueList.replaceChildren();
   for(const item of issues){
    const card=el("article",undefined,"quality-issue");card.dataset.qualityIssue=item.id;
    const heading=el("h4","Ocorrência "+(issues.indexOf(item)+1)+" · "+(ISSUE_STATES[item.state]||"Aberta"));
    const grid=el("div",undefined,"app-grid");
    const unit=select("issue-unit",{"":"Área / registro geral",...Object.fromEntries(units.map(u=>[u.id,"Furo "+u.id]))});
    const specs=[["unidade","Item relacionado",unit],["categoria","Categoria",select("issue-category",categories)],["descricao","Descrição da ocorrência",input("issue-description","textarea",1000)],["evidencia","Referência da foto / documento",input("issue-evidence","text",300)],["prioridade","Prioridade declarada",select("issue-priority",{"":"Selecione…",...PRIORITIES})],["responsavel","Responsável pelo tratamento",input("issue-owner")],["prazo","Prazo",input("issue-deadline","date")],["acao","Ação registrada",input("issue-action","textarea",1000)],["state","Situação",select("issue-state",ISSUE_STATES)],["verificacao","Resultado da verificação",input("issue-verification","textarea",1000)],["reinspector","Responsável pela reinspeção",input("issue-reviewer")],["dataReinspecao","Data da reinspeção",input("issue-review-date","date")]];
    for(const [key,label,c] of specs){c.value=item[key]||"";c.dataset.issueField=key;c.addEventListener("input",()=>{item[key]=c.value;setDirty();if(key==="state"){heading.textContent="Ocorrência "+(issues.indexOf(item)+1)+" · "+ISSUE_STATES[c.value];updateMetrics();}});grid.append(field(label,c));}
    card.append(heading,grid);
    if(!editing?.ocorrenciasInspecao?.some(i=>i.id===item.id))card.append(button("Remover ocorrência não salva",()=>{issues=issues.filter(i=>i!==item);setDirty();drawIssues();updateMetrics();}));
    issueList.append(card);
   }
   if(!issues.length)issueList.append(el("p","Nenhuma ocorrência registrada nesta inspeção."));
   setFieldsDisabled();
  }
  sourceSelect.onchange=()=>{const next=qualitySourceSnapshot(sources.find(s=>s.id===sourceSelect.value));if((units.some(u=>u.state!=="unknown")||issues.some(i=>i.unidade))&&!confirm("Trocar a referência limpará a seleção de itens desta inspeção ainda não salva. Continuar?")){sourceSelect.value=source?.id||"";return;}
   source=next;units=(source?.unitIds||[]).map(id=>({id,state:"unknown"}));for(const i of issues)i.unidade="";controls.bancada.value=source?.bancada||"";controls.bancada.readOnly=Boolean(source?.bancada);drawUnits();drawIssues();updateMetrics();setDirty();};
  const evidence=el("section",undefined,"quality-section");evidence.append(el("h3","Evidências fotográficas"));
  const saved=el("div",undefined,"quality-photos");for(const photo of record?.fotos||[]){if(!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(photo?.data||""))continue;const figure=el("figure");const img=el("img");img.src=photo.data;img.alt=photo.nome||"Evidência";figure.append(img,el("figcaption",photo.nome||"Evidência"));saved.append(figure);}
  evidence.append(saved);
  const pickerHost=el("div");pickerHost.dataset.photoPicker="1";const file=input("fotos","file");file.multiple=true;file.accept="image/*";
  pickerHost.append(field("Adicionar fotos da inspeção (até quatro por registro)",file));const photoStatus=el("p");photoStatus.dataset.photoStatus="1";const previews=el("div");previews.dataset.photoList="1";pickerHost.append(photoStatus,previews);evidence.append(pickerHost);picker=bindPhotoPicker(file,Math.max(0,4-(record?.fotos?.length||0)));
  if((record?.fotos?.length||0)>=4){file.disabled=true;file.dataset.locked="1";}
  const actions=el("div",undefined,"app-actions");const submit=el("button",editing?"Salvar revisão da inspeção":"Salvar inspeção","app-btn");submit.type="submit";actions.append(submit);
  if(editing)actions.append(el("span","Revisão "+editing.revisaoInspecao));
  form.append(checkSection,unitSection,issueSection,evidence,actions);
  if(editing?.historicoInspecao?.length){const detail=el("details");detail.append(el("summary","Histórico de revisões ("+editing.historicoInspecao.length+")"));for(const h of editing.historicoInspecao.slice().reverse()){detail.append(el("p",[h.data,h.responsavel,(h.alteracoes||[]).map(a=>a.id.slice(-6)+": "+(ISSUE_STATES[a.anterior]||"Nova")+" → "+ISSUE_STATES[a.novo]).join("; ")].filter(Boolean).join(" · ")));}form.append(detail);}
  form.oninput=e=>{if(e.target!==filter&&e.target!==search)setDirty();};form.onchange=e=>{if(e.target!==filter&&e.target!==search)setDirty();};
  form.onsubmit=async e=>{e.preventDefault();if(busy||!canWrite)return;busy=true;setFieldsDisabled();feedback.textContent="Salvando inspeção…";
   try{const photos=appendPhotoAttachments(editing?.fotos,await picker.photos());newId??=id();const fields=Object.fromEntries(Object.entries(controls).map(([k,c])=>[k,c.value]));
    const record=qualityRecord({id:newId,scope:scope.value||null,fields,source,units,checks,issues,photos,previous:editing});const savedRecord=await save(record,editing);if(!container.isConnected)return;busy=false;drawHistory(savedRecord._id);load(savedRecord);feedback.textContent="Inspeção salva. O PDF utiliza os registros confirmados.";onSaved(savedRecord);
   }catch(err){feedback.textContent=err.message||"Não foi possível salvar a inspeção.";}finally{busy=false;if(container.isConnected)setFieldsDisabled();}
  };
  drawUnits();drawIssues();updateMetrics();setDirty(false);setFieldsDisabled();
 }
 history.onchange=()=>{if(!guard()){history.value=editing?._id||"";return;}load(records().find(r=>r._id===history.value));};
 scope.onchange=()=>{if(!guard()){scope.value=scopeBefore;return;}scopeBefore=scope.value;drawHistory();load(null);};
 drawHistory();load(null);
 return {refresh(){drawHistory(editing?._id||"");},getScope:()=>scope.value||null};
}
