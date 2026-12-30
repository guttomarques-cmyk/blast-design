import {COMPARISON_METRICS,comparisonRows,comparisonNotice} from "./comparison-record.js";
import {PLAN_FIELDS,buildComparisonRecord,isPendingPlan} from "./comparison-workflow.js";

const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=n=>Number(n).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
const signed=n=>(n>0?"+":"")+fmt(n);
const clean=v=>String(v??"").trim();
const now=()=>new Date().toISOString();
const newId=()=>globalThis.crypto?.randomUUID?.()||"reg-"+Date.now()+"-"+Math.random().toString(36).slice(2);

function tableHtml(record,{compare=true}={}){
 const rows=comparisonRows(record).map(row=>compare?row:{...row,difference:null,percent:null});
 const paired=rows.filter(r=>r.difference!==null).length;
 const value=(n,u)=>n===null?"—":fmt(n)+" "+u;
 return '<p class="cmp-summary"><strong>'+paired+' de '+rows.length+' indicadores comparáveis</strong><span>Os campos não informados permanecem em branco.</span></p><div class="cmp-table-wrap" tabindex="0" aria-label="Quadro comparativo"><table class="cmp-table"><thead><tr><th scope="col">Indicador</th><th scope="col">Planejado</th><th scope="col">Executado (croqui)</th><th scope="col">Diferença</th><th scope="col">Variação</th></tr></thead><tbody>'+rows.map(r=>'<tr><th scope="row">'+esc(r.label)+'</th><td data-label="Planejado">'+esc(value(r.p,r.unit))+'</td><td data-label="Executado" data-actual="'+r.actual+'">'+(r.e===null?'<span class="cmp-muted">Não informado</span>':esc(value(r.e,r.unit)))+'</td><td data-label="Diferença">'+ (r.difference===null?'—':esc(signed(r.difference)+" "+r.unit))+'</td><td data-label="Variação">'+(r.percent===null?'—':esc(signed(r.percent)+"%"))+'</td></tr>').join("")+'</tbody></table></div><p class="cmp-note">Diferença: executado menos planejado. Variação em relação ao planejado; indisponível quando a base é zero ou faltam dados.</p>';
}

export function mountComparisonWorkspace({host,project,technician="",initialSources=[],loadSources,getRecords,save,remove,onDirty=()=>{}}){
 let source=null,sources=initialSources,editing=null,busy=false,loading=false,dirty=false;
 const setDirty=value=>{dirty=value;onDirty(value);};
 host.innerHTML='<section class="app-panel cmp-workspace"><form id="form-registro"><div class="cmp-section"><div class="cmp-title"><span class="cmp-step">1</span><div><h2>Planejamento</h2><p>Preencha os valores previstos, antes da execução.</p></div></div><div class="app-grid cmp-identification"><label class="app-field"><span>Bancada / identificação</span><input name="bancada" placeholder="Identificação planejada"></label><label class="app-field"><span>Data do planejamento</span><input name="data" type="date"></label><label class="app-field"><span>Responsável</span><input name="responsavel"></label></div><div class="app-grid cmp-planned">'+COMPARISON_METRICS.map(m=>'<label class="app-field"><span>'+esc(m.label)+' ('+esc(m.unit)+')</span><input name="'+m.planned+'" type="number" min="0" step="'+(m.unit==="furos"?"1":"any")+'" inputmode="'+(m.unit==="furos"?"numeric":"decimal")+'" placeholder="Não informado"></label>').join("")+'</div><label class="app-field"><span>Observações do planejamento (opcional)</span><textarea name="observacoes" rows="3"></textarea></label></div><div class="cmp-section"><div class="cmp-title"><span class="cmp-step">2</span><div><h2>Importar croqui executado</h2><p>Selecione um croqui deste projeto. Os valores executados vêm somente dessa origem.</p></div></div><div class="cmp-source"><label class="app-field"><span>Croqui de origem</span><select id="comparativo-croqui-select"><option value="">Selecione o croqui</option></select></label><div class="app-actions"><button type="button" class="app-btn" id="comparativo-importar-croqui">Importar croqui executado</button><button type="button" class="app-btn secondary" id="comparativo-atualizar-croquis">Atualizar lista</button><button type="button" class="app-btn secondary" id="comparativo-remover-origem" hidden>Desvincular</button></div><p id="comparativo-croqui-origem" class="app-feedback" role="status" aria-live="polite"></p><p class="cmp-note" id="comparativo-fonte-disponibilidade"></p></div></div><div class="cmp-section"><div class="cmp-title"><span class="cmp-step">3</span><div><h2>Planejado × Executado</h2><p>O quadro é atualizado automaticamente quando o croqui está vinculado.</p></div></div><div id="comparativo-resultados" aria-live="polite"></div></div><div class="app-actions cmp-actions"><button class="app-btn" type="submit" id="comparativo-salvar">Salvar planejamento</button><button class="app-btn secondary" type="button" id="comparativo-limpar">Novo planejamento</button></div><p role="status" id="registro-feedback" class="app-feedback" aria-live="polite"></p></form></section><section class="app-panel cmp-history"><h2>Planejamentos e comparações salvos</h2><p>Retome um planejamento ainda sem croqui quando a execução estiver registrada.</p><div id="registros"></div></section>';
 const $=id=>host.querySelector("#"+id),form=$("form-registro"),select=$("comparativo-croqui-select"),importButton=$("comparativo-importar-croqui"),clearSource=$("comparativo-remover-origem"),refreshButton=$("comparativo-atualizar-croquis"),submit=$("comparativo-salvar"),feedback=$("registro-feedback"),status=$("comparativo-croqui-origem"),availability=$("comparativo-fonte-disponibilidade");
 const plan=()=>Object.fromEntries(PLAN_FIELDS.map(k=>[k,form.elements.namedItem(k)?.value||""]));
 function setOptions(){
  const previous=select.value;
  select.replaceChildren(new Option("Selecione o croqui",""));
  for(const item of sources)select.append(new Option((item.kind==="archive"?"Arquivado · ":"Atual · ")+item.label,item.key));
  select.value=sources.some(item=>item.key===previous)?previous:"";
  importButton.disabled=busy||loading||!select.value;
 }
 function preview(){
  const fields=plan();
  const hasPlan=COMPARISON_METRICS.some(m=>clean(fields[m.planned])!=="");
  const values=source?.values||{};
  $("comparativo-resultados").innerHTML=tableHtml({...fields,...values});
  submit.textContent=source?"Salvar comparação":editing?"Atualizar planejamento":"Salvar planejamento";
  submit.disabled=busy||!hasPlan;
  clearSource.hidden=!source;clearSource.disabled=busy;
  refreshButton.disabled=busy||loading;select.disabled=busy||loading;
  importButton.disabled=busy||loading||!select.value;
  if(source){
   const {measured,total}=source.coverage;
   status.textContent="Executado vinculado: "+source.label+". Profundidades medidas: "+measured+" de "+total+(total&&measured<total?". A média executada permanece não informada.":"")+".";
   if(source.kind==="current")status.textContent+=" Origem: versão atual armazenada do croqui.";
   status.textContent+=" A quantidade indica os furos registrados no documento; somente medições existentes são apresentadas."
  }else status.textContent=loading?"Consultando os croquis deste projeto…":sources.length?"Nenhum croqui vinculado. Você pode salvar somente o planejamento.":"Nenhum croqui disponível neste projeto. Salve o planejamento e volte após registrar o croqui.";
 }
 async function reload(){
  if(loading||busy||!host.isConnected)return;
  loading=true;preview();
  try{
   const result=await loadSources();
   if(!host.isConnected)return;
   sources=Array.isArray(result?.sources)?result.sources:[];
   availability.textContent=result?.notice||"";
   setOptions();
   // If the selected source is no longer available, require a new explicit import.
   if(source&&!sources.some(item=>item.key===source.key)){source=null;setDirty(true);}
  }catch(error){if(host.isConnected)availability.textContent=error.message||"Não foi possível consultar os croquis.";}
  finally{loading=false;if(host.isConnected)preview();}
 }
 function reset(record=null){
  editing=record;source=null;form.reset();
  for(const k of PLAN_FIELDS)form.elements.namedItem(k).value=record?.[k]??(k==="responsavel"?technician:"");
  select.value="";setDirty(false);feedback.textContent="";
  if(record)feedback.textContent="Planejamento salvo recuperado. Vincule o croqui e salve a comparação no mesmo registro.";
  preview();
 }
 function renderHistory(){
  const records=getRecords().slice().sort((a,b)=>String(b.atualizado||b.data||"").localeCompare(String(a.atualizado||a.data||"")));
  const list=$("registros");
  if(!records.length){list.innerHTML='<p class="app-empty">Nenhum planejamento salvo neste projeto.</p>';return;}
  list.replaceChildren();
  for(const r of records){
   const card=document.createElement("article");card.className="cmp-history-card";
   const pending=isPendingPlan(r),legacy=comparisonNotice(r);
   const heading=document.createElement("div");heading.className="cmp-history-head";
   const identification=document.createElement("div");
   const title=document.createElement("strong");title.textContent=r.bancada||"Planejamento sem identificação";
   const sub=document.createElement("p");sub.textContent=[r.data,r.responsavel].filter(Boolean).join(" · ");identification.append(title,sub);
   const pill=document.createElement("span");pill.className="cmp-status";pill.textContent=pending?"Aguardando croqui":r.croquiOrigemId||String(r.origemExecutado||"").startsWith("Croqui:")?"Comparação registrada":"Registro anterior";
   heading.append(identification,pill);card.append(heading);
   if(legacy){const note=document.createElement("p");note.className="cmp-note";note.textContent=legacy;card.append(note);}
   const detail=document.createElement("details");
   const summary=document.createElement("summary");summary.textContent="Conferir valores salvos";detail.append(summary);
   const snapshot=document.createElement("div");snapshot.innerHTML=tableHtml(r,{compare:!legacy});detail.append(snapshot);card.append(detail);
   const actions=document.createElement("div");actions.className="app-actions";
   if(pending){const resume=document.createElement("button");resume.type="button";resume.className="app-btn secondary";resume.textContent="Retomar planejamento";resume.dataset.resumePlan=r._id;resume.onclick=()=>{if(busy||dirty&&!confirm("Descartar os campos ainda não salvos?"))return;const current=getRecords().find(x=>x._id===r._id);if(!current||!isPendingPlan(current)){feedback.textContent="Este planejamento não está mais pendente.";renderHistory();return;}reset(current);form.scrollIntoView({behavior:"smooth",block:"start"});};actions.append(resume);}
   const del=document.createElement("button");del.type="button";del.className="app-btn secondary";del.textContent="Excluir registro";del.onclick=async()=>{if(busy||!confirm("Excluir este registro?"))return;busy=true;preview();try{await remove(r);if(!host.isConnected)return;if(editing?._id===r._id)reset();renderHistory();feedback.textContent="Registro excluído.";}catch(e){if(host.isConnected)feedback.textContent=e.message;}finally{busy=false;if(host.isConnected)preview();}};actions.append(del);card.append(actions);list.append(card);
  }
 }
 form.addEventListener("input",e=>{if(e.target===select)return;setDirty(true);preview();});
 select.addEventListener("change",()=>{if(source&&source.key!==select.value){source=null;setDirty(true);}preview();});
 importButton.onclick=()=>{const chosen=sources.find(x=>x.key===select.value);if(!chosen||busy||loading)return;source=structuredClone(chosen);setDirty(true);preview();};
 clearSource.onclick=()=>{source=null;select.value="";setDirty(true);preview();};
 refreshButton.onclick=()=>void reload();
 $("comparativo-limpar").onclick=()=>{if(!busy&&(!dirty||confirm("Descartar os campos ainda não salvos?")))reset();};
 form.onsubmit=async e=>{
  e.preventDefault();if(busy)return;
  let record;
  try{record=buildComparisonRecord({id:editing?._id||newId(),projectId:project._id,fields:plan(),source,previous:editing,now:now()});}
  catch(error){feedback.textContent=error.message;return;}
  busy=true;preview();feedback.textContent="Salvando…";
  try{
   const result=await save(record,editing);
   if(!host.isConnected)return;
   const linked=Boolean(source);
   reset();renderHistory();
   feedback.textContent=(result?.localOnly?"Registro salvo neste aparelho (demonstração).":"Registro salvo neste aparelho; consulte o indicador de conexão.")+(linked?" Comparação vinculada ao croqui.":" Planejamento salvo. Retome-o quando o croqui estiver disponível.");
  }catch(error){if(host.isConnected)feedback.textContent=error.message||"Não foi possível salvar. Os campos foram preservados.";}
  finally{busy=false;if(host.isConnected)preview();}
 };
 setOptions();reset();renderHistory();void reload();
 return {isDirty:()=>dirty,refresh:renderHistory};
}
