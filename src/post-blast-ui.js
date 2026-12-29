import {POST_MODULE,POST_VERSION,POST_CHECKS,POST_SOURCES,OBS_STATE,ISSUE_STATES,POST_PRIORITIES,isPostInspection,postRecord,postMetrics,postHistorySummary,postSourceCheck,observationValue} from "./post-blast-inspection.js";
import {bindPhotoPicker,appendPhotoAttachments} from "./photo-attachments.js";
import {reportPhotos} from "./report-presentation.js";
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const opt=(s,value,label)=>{const o=el("option",label);o.value=value;s.append(o);};
const select=(name,opts)=>{const s=el("select");s.name=name;for(const [value,label] of Object.entries(opts))opt(s,value,label);return s;};
const input=(name,type="text",max=160)=>{const c=el(type==="textarea"?"textarea":"input");c.name=name;if(type==="textarea")c.rows=3;else c.type=type;c.maxLength=max;return c;};
const field=(label,c,wide=false)=>{const f=el("label",undefined,"app-field"+(wide?" app-field-wide":""));f.append(el("span",label),c);return f;};
const button=(label,fn,primary=false)=>{const b=el("button",label,"app-btn"+(primary?"":" secondary"));b.type="button";b.onclick=fn;return b;};
const localDate=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};
const unique=()=>globalThis.crypto?.randomUUID?.()||"post-"+Date.now()+"-"+Math.random().toString(36).slice(2);
const identifier=r=>[r.codigo||"Registro anterior",r.bancada||"Bancada não informada",r.data||"Sem data",r.referenciaEvento].filter(Boolean).join(" · ");
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fieldSpecs=[
 ["bancada","Bancada / frente"],["referenciaEvento","Referência única da operação (se disponível)"],
 ["data","Data do evento","date"],["hora","Horário do evento (se registrado)","time"],["dataInspecao","Data da avaliação de campo","date"],
 ["responsavel","Responsável pela avaliação"],["litologia","Litologia registrada"],
 ["metodo","Método / fonte da avaliação","select"],["abrangencia","Área observada e limitações da avaliação","textarea",500]
];
const categories={"":"Selecione…",...Object.fromEntries(POST_CHECKS.map(x=>[x.key,x.label])),geral:"Ocorrência geral / documental"};
export function mountPostBlast({host,scopes,initialScope=null,fixedScope=false,getRecords,getSources,technician="",canWrite=true,save,onPrint,onDirty=()=>{},sourceNotice="",loadMoreSources=null}){
 const container=el("div",undefined,"post-workspace");container.dataset.postWorkspace="1";host.append(container);
 const top=el("section",undefined,"app-panel");
 const scope=select("postScope",{});scope.id="post-scope";for(const p of scopes)opt(scope,p.id||"",p.label);scope.value=initialScope||"";scope.disabled=fixedScope;
 const history=select("postHistory",{});history.id="post-history";
 const selectors=el("div",undefined,"app-grid");selectors.append(field("Projeto",scope),field("Inspeção / histórico",history));top.append(selectors);
 const metricBar=el("div",undefined,"post-metrics");metricBar.id="post-dashboard";top.append(metricBar);
 const actions=el("div",undefined,"app-actions");
 const pdf=button("PDF desta inspeção",()=>{if(editing)onPrint([editing],scope.value||null,false);});
 const pdfAll=button("PDF do histórico",()=>onPrint(records(),scope.value||null,true));
 actions.append(pdf,pdfAll);top.append(actions);container.append(top);
 const form=el("form",undefined,"app-panel post-form");form.id="post-form";container.append(form);
 const feedback=el("p",undefined,"app-feedback");feedback.id="post-feedback";feedback.setAttribute("role","status");container.append(feedback);
 const legacy=el("section",undefined,"app-panel");legacy.hidden=true;container.append(legacy);
 let editing=null,scopeBefore=scope.value,dirty=false,busy=false,newId=null,observations={},issues=[],links=[],picker=null;
 const projectId=()=>scope.value||null;
 const records=()=>getRecords(projectId()).filter(r=>r&&(r._projectId||null)===projectId()).sort((a,b)=>String(b.data||"").localeCompare(String(a.data||""))||String(b.atualizado||"").localeCompare(String(a.atualizado||"")));
 function mark(v=true){dirty=v;onDirty(v);if(editing&&v){feedback.textContent="Há alterações não salvas. Salve a revisão antes de emitir o PDF individual.";pdf.disabled=true;}}
 const guard=()=>!busy&&(!dirty||confirm("Há dados não salvos. Descartar alterações?"));
 function tile(label,value){const e=el("div",undefined,"post-tile");e.append(el("small",label),el("strong",String(value)));return e;}
 function drawHistory(preferred=""){
  history.replaceChildren();opt(history,"","Nova avaliação pós-detonação");
  for(const r of records())if(r._id)opt(history,r._id,identifier(r)+(isPostInspection(r)?"":" · modelo anterior"));
  history.value=preferred;
  const stats=postHistorySummary(records());metricBar.replaceChildren(tile("Avaliações salvas",stats.inspections),tile("Avaliações incompletas",stats.incomplete),tile("Ocorrências pendentes",stats.pending),tile("Registros anteriores",stats.legacy));
  pdfAll.disabled=!records().length;
 }
 function disabled(){
  for(const c of form.querySelectorAll("input,textarea,select,button"))c.disabled=busy||!canWrite||c.dataset.locked==="1";
  history.disabled=busy;scope.disabled=busy||fixedScope;
  pdf.disabled=busy||!editing||dirty;pdfAll.disabled=busy||!records().length;
 }
 function load(r){
  editing=r||null;newId=r?._id||null;feedback.textContent="";form.hidden=false;legacy.hidden=true;
  if(r&&!isPostInspection(r)){
   form.hidden=true;legacy.hidden=false;legacy.replaceChildren(el("h2","Registro anterior preservado"),el("p","Os dados originais permanecem disponíveis no PDF. Não foram convertidos em verificações, nem presumidos como inspeção concluída."));
   for(const [k,v] of Object.entries(r))if(!k.startsWith("_")&&["string","number"].includes(typeof v)&&String(v).trim()&&!/^data:/.test(String(v))){const row=el("p");row.append(el("strong",k+": "),document.createTextNode(String(v)));legacy.append(row);}
   const gallery=el("div");gallery.innerHTML=reportPhotos(r.fotos,POST_MODULE,esc);legacy.append(gallery);
   mark(false);disabled();return;
  }
  observations=structuredClone(r?.avaliacoesPos||{});issues=structuredClone(r?.ocorrenciasPos||[]);links=structuredClone(r?.fontesPos||[]);form.replaceChildren();
  const controls={};const section=el("section",undefined,"post-section");
  section.append(el("h2",r?"Avaliação "+r.codigo:"Nova avaliação"),el("p","Registre o evento real e a inspeção realizada. Campos não verificados ficam explicitamente pendentes."));
  const grid=el("div",undefined,"app-grid");
  for(const [name,label,type,max] of fieldSpecs){
   const c=type==="select"?select(name,{"":"Selecione…","Inspeção visual":"Inspeção visual","Registro fotográfico":"Registro fotográfico","Relatório de terceiro":"Relatório de terceiro","Múltiplas fontes":"Múltiplas fontes"}):input(name,type,max);
   c.value=r?.[name]??(name==="dataInspecao"?localDate():name==="responsavel"?technician:"");
   if(["bancada","data","dataInspecao","responsavel","abrangencia"].includes(name))c.required=true;
   if(type==="date")c.max=localDate();if(r&&["bancada","referenciaEvento","data","hora"].includes(name))c.readOnly=true;
   controls[name]=c;grid.append(field(label,c,type==="textarea"));
  }
  const sourceList=el("datalist");sourceList.id="post-bench-list";for(const s of getSources(projectId()).filter(s=>s.module==="Bancadas"&&s.bench))opt(sourceList,s.bench,s.bench);
  controls.bancada.setAttribute("list",sourceList.id);grid.append(sourceList);section.append(grid);form.append(section);
  const overview=el("div",undefined,"post-metrics");overview.id="post-live-metrics";
  const note=el("p","","app-feedback");note.id="post-live-note";note.setAttribute("role","status");form.append(overview,note);
  function update(){
   const m=postMetrics({avaliacoesPos:observations,ocorrenciasPos:issues});
   overview.replaceChildren(tile("Aspectos avaliados",m.assessed+"/"+(m.total-m.na)),tile("Não avaliados / inconclusivos",m.unknown+m.inconclusive),tile("Não aplicáveis",m.na),tile("Ocorrências pendentes",m.open));
   note.textContent=(m.unknown+m.inconclusive?"Avaliação parcial: há itens ainda não avaliados ou inconclusivos.":"Situações documentadas; não equivale à liberação operacional.")+(m.open?" Há ocorrências que aguardam tratamento/verificação.":" Nenhuma ocorrência pendente cadastrada; itens não avaliados continuam pendentes de conferência.");
  }
  const sourceSection=el("section",undefined,"post-section");
  sourceSection.append(el("h3","Evidências existentes no projeto"),el("p","Vincule registros da mesma bancada. Não repita medições, custos, inspeções ou resultados granulométricos aqui. O conteúdo original permanece em cada módulo."));
  if(sourceNotice)sourceSection.append(el("p",sourceNotice,"app-feedback"));
  const sourceType=select("postSourceType",Object.fromEntries(POST_SOURCES.map(x=>[x,x])));sourceType.id="post-source-type";
  const source=select("postSource",{});source.id="post-source";
  const sg=el("div",undefined,"app-grid");sg.append(field("Módulo de origem",sourceType),field("Registro disponível",source));
  const selected=el("div",undefined,"post-sources");selected.id="post-sources";
  const sourceMessage=el("p","","app-feedback");sourceMessage.setAttribute("role","status");
  const relation=()=>({projectId:projectId(),bench:controls.bancada.value,eventDate:controls.data.value,inspectionDate:controls.dataInspecao.value});
  function drawChoices(){
   const valid=getSources(projectId()).filter(s=>s.module===sourceType.value&&!links.some(l=>l.key===s.key));
   source.replaceChildren();opt(source,"","Selecione um registro…");
   for(const s of valid){const check=postSourceCheck(s,relation());opt(source,s.key,[s.bench||"Sem bancada",s.date||"Sem data",s.id.slice(-8),check.valid?"":"Conferir data/bancada"].filter(Boolean).join(" · "));}
  }
  function drawLinks(){
   selected.replaceChildren();
   for(const s of links){
    const item=el("article",undefined,"post-source");const check=postSourceCheck(s,relation());
    item.append(el("strong",s.module),el("p",[s.bench,s.date,"ID "+s.id].join(" · ")),el("p",s.detail||"Registro documental"),el("p",check.valid?check.relationship:check.reason,"app-feedback"));
    if(!r?.fontesPos?.some(old=>old.key===s.key))item.append(button("Remover vínculo não salvo",()=>{links=links.filter(l=>l.key!==s.key);mark();drawLinks();drawChoices();disabled();}));
    selected.append(item);
   }
   if(!links.length)selected.append(el("p","Nenhum registro vinculado. A ausência de vínculo não comprova ausência de ocorrências.","app-feedback"));
   disabled();
  }
  sourceType.onchange=drawChoices;
  const addLink=button("Vincular registro",()=>{
   const s=getSources(projectId()).find(x=>x.key===source.value);if(!s){sourceMessage.textContent="Selecione um registro.";return;}
   const bench=controls.bancada.value.trim()||s.bench;
   const check=postSourceCheck(s,{...relation(),bench});
   if(!check.valid){sourceMessage.textContent=check.reason;return;}
   if(!controls.bancada.value.trim())controls.bancada.value=bench;
   if(s.module==="Bancadas"&&!controls.litologia.value.trim())controls.litologia.value=s.litologia||"";
   links.push(s);mark();sourceMessage.textContent="Vínculo registrado para conferência. "+check.relationship;drawChoices();drawLinks();
  });
  sourceSection.append(sg,addLink,sourceMessage,selected);
  if(loadMoreSources){
   const more=button("Carregar mais registros de origem",async()=>{
    more.disabled=true;sourceMessage.textContent="Consultando mais registros do projeto…";
    try{const result=await loadMoreSources();if(!container.isConnected)return;drawChoices();sourceList.replaceChildren();for(const s of getSources(projectId()).filter(x=>x.module==="Bancadas"&&x.bench))opt(sourceList,s.bench,s.bench);sourceMessage.textContent=result||"Origens atualizadas.";}
    catch(error){sourceMessage.textContent=error.message||"Não foi possível carregar mais fontes.";}
    finally{if(container.isConnected)disabled();}
   });sourceSection.append(more);
  }
  form.append(sourceSection);
  for(const name of ["bancada","data","dataInspecao"])controls[name].addEventListener("change",()=>{drawChoices();drawLinks();});
  // Checklist values, status and individual notes are separate.
  for(const group of [...new Set(POST_CHECKS.map(x=>x.group))]){
   const panel=el("section",undefined,"post-section");panel.append(el("h3",group));
   for(const item of POST_CHECKS.filter(x=>x.group===group)){
    const card=el("article",undefined,"post-check");card.dataset.postCheck=item.key;card.append(el("h4",item.label));
    const g=el("div",undefined,"app-grid");
    const state=select("state-"+item.key,OBS_STATE),value=select("value-"+item.key,{"":"Selecione…",...Object.fromEntries(item.options.map(x=>[x,x]))}),detail=input("detail-"+item.key,"textarea",600);
    const data=observations[item.key]||{state:"unknown",value:"",detail:""};observations[item.key]=data;
    state.value=data.state;value.value=data.value;detail.value=data.detail;const valueField=field("Resultado observado",value);
    function updateControls(){const visible=["observed","issue"].includes(state.value);valueField.hidden=!visible;value.dataset.locked=visible?"0":"1";if(!visible){data.value="";value.value="";}detail.required=["issue","inconclusive","na"].includes(state.value);value.required=visible;disabled();}
    state.onchange=()=>{data.state=state.value;updateControls();mark();update();};
    value.onchange=()=>{data.value=value.value;mark();update();};
    detail.oninput=()=>{data.detail=detail.value;mark();};
    g.append(field("Situação da avaliação",state),valueField,field("Observação / justificativa",detail,true));card.append(g);panel.append(card);updateControls();
   }
   form.append(panel);
  }
  const issueSection=el("section",undefined,"post-section");issueSection.append(el("h3","Ocorrências e acompanhamento"),el("p","Documente os fatos e o tratamento declarado. O encerramento documental não libera a área."));
  const issueList=el("div",undefined,"post-issues");issueList.id="post-issues";
  function drawIssues(){
   issueList.replaceChildren();
   for(const i of issues){
    const card=el("article",undefined,"post-check");card.dataset.postIssue=i.id;const h=el("h4","Ocorrência · "+(ISSUE_STATES[i.state]||"Aberta"));card.append(h);
    const g=el("div",undefined,"app-grid");
    const specs=[["categoria","Aspecto relacionado",select("post-issue-category",categories)],["descricao","Descrição objetiva",input("post-issue-description","textarea",1200)],["evidencia","Foto / documento de referência",input("post-issue-evidence","text",300)],["prioridade","Prioridade declarada",select("post-issue-priority",{"":"Selecione…",...POST_PRIORITIES})],["responsavel","Responsável pelo tratamento",input("post-issue-owner")],["prazo","Prazo",input("post-issue-deadline","date")],["state","Situação",select("post-issue-state",ISSUE_STATES)],["acao","Ação registrada",input("post-issue-action","textarea",1000)],["verificacao","Verificação documentada",input("post-issue-verification","textarea",1000)],["revisor","Responsável pela verificação",input("post-issue-reviewer")],["dataVerificacao","Data da verificação",input("post-issue-review-date","date")]];
    for(const [key,label,c] of specs){c.value=i[key]||"";c.dataset.postIssueField=key;c.oninput=()=>{i[key]=c.value;mark();if(key==="state"){h.textContent="Ocorrência · "+ISSUE_STATES[c.value];update();}};g.append(field(label,c,c.tagName==="TEXTAREA"));}
    card.append(g);
    if(!r?.ocorrenciasPos?.some(x=>x.id===i.id))card.append(button("Remover ocorrência não salva",()=>{issues=issues.filter(x=>x!==i);mark();drawIssues();update();}));
    issueList.append(card);
   }
   if(!issues.length)issueList.append(el("p","Nenhuma ocorrência registrada até o momento."));
   disabled();
  }
  issueSection.append(issueList,button("Adicionar ocorrência",()=>{issues.push({id:unique(),categoria:"",descricao:"",prioridade:"",state:"open"});mark();drawIssues();update();},true));form.append(issueSection);
  const report=el("section",undefined,"post-section");report.append(el("h3","Parecer e evidências próprias"));
  for(const [name,label] of [["observacoes","Observações complementares"],["conclusao","Conclusão técnica declarada / pendências de avaliação"]]){const c=input(name,"textarea",2400);c.value=r?.[name]||"";controls[name]=c;report.append(field(label,c,true));}
  const savedPhotos=el("div");savedPhotos.innerHTML=reportPhotos(r?.fotos,POST_MODULE,esc);report.append(savedPhotos);
  const pickerHost=el("div");pickerHost.dataset.photoPicker="1";const files=input("fotos","file");files.multiple=true;files.accept="image/*";pickerHost.append(field("Adicionar fotografias do resultado (até 4 por avaliação)",files));
  const ps=el("p");ps.dataset.photoStatus="1";const gallery=el("div");gallery.dataset.photoList="1";pickerHost.append(ps,gallery);report.append(pickerHost);picker=bindPhotoPicker(files,Math.max(0,4-(r?.fotos?.length||0)));if((r?.fotos?.length||0)>=4)files.dataset.locked="1";
  form.append(report);
  const submit=el("button",r?"Salvar revisão":"Salvar avaliação","app-btn");submit.type="submit";const footer=el("div",undefined,"app-actions");footer.append(submit);if(r)footer.append(el("span","Revisão "+r.revisaoPos));form.append(footer);
  if(r?.historicoPos?.length){const details=el("details");details.append(el("summary","Histórico de revisões ("+r.historicoPos.length+")"));for(const h of [...r.historicoPos].reverse())details.append(el("p",[h.data,h.responsavel,(h.alteracoes||[]).map(x=>x.id.slice(-6)+": "+(ISSUE_STATES[x.anterior]||"Nova")+" → "+ISSUE_STATES[x.novo]).join("; ")].filter(Boolean).join(" · ")));form.append(details);}
  const userEdit=e=>{if(e.target===sourceType||e.target===source)return;mark();disabled();};form.oninput=userEdit;form.onchange=userEdit;
  form.onsubmit=async event=>{
   event.preventDefault();if(busy||!canWrite)return;busy=true;disabled();feedback.textContent="Salvando avaliação…";
   try{
    const photos=appendPhotoAttachments(r?.fotos,await picker.photos());newId??=unique();
    const fields=Object.fromEntries(Object.entries(controls).map(([k,c])=>[k,c.value]));
    const record=postRecord({id:newId,scope:projectId(),fields,observations,issues,links,photos,availableSources:getSources(projectId()),previous:editing});
    const confirmed=await save(record,editing);if(!container.isConnected)return;
    busy=false;drawHistory(confirmed._id);load(confirmed);feedback.textContent="Avaliação salva. "+(confirmed._syncPending?"Sincronização pendente; PDF local disponível.":"O PDF utiliza somente a revisão salva.");
   }catch(e){feedback.textContent=e.message||"Não foi possível salvar a avaliação.";feedback.scrollIntoView({block:"nearest"});}
   finally{busy=false;if(container.isConnected)disabled();}
  };
  drawChoices();drawLinks();drawIssues();update();mark(false);disabled();
 }
 history.onchange=()=>{if(!guard()){history.value=editing?._id||"";return;}load(records().find(r=>r._id===history.value));};
 scope.onchange=()=>{if(!guard()){scope.value=scopeBefore;return;}scopeBefore=scope.value;drawHistory();load();};
 drawHistory();load();
}
