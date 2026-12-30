import {REQUEST_MODULE,serviceRequestHtml} from "./service-request.js";
import {geotechnicalReportHtml,GEO_REPORT_KEYS} from "./geotechnical-characterization.js";
import {VOLUME_MODULE} from "./volumetry.js";
import {volumeRecordHtml} from "./volumetry-report.js";
import {PROJECT_FIELDS,projectCompleteness,projectStatus,projectArchived,PROJECT_VERSION} from "./project-profile.js";
import {POST_MODULE,isPostInspection,POST_CHECKS,OBS_STATE,ISSUE_STATES as POST_ISSUE_STATES,POST_PRIORITIES,postMetrics} from "./post-blast-inspection.js";
import {QUALITY_MODULE,isQualityInspection,qualityMetrics,CHECKS,CHECK_STATES,UNIT_STATES,ISSUE_STATES,PRIORITIES} from "./quality-inspection.js";
import {TEAM_MODULE,isAttendance,attendanceRows,snapshotStaff} from "./team-attendance.js";
import {COMPARISON_MODULE,comparisonNotice,comparisonRows} from "./comparison-record.js";
import {reportPhotos,reportFragmentationRecord,REPORT_PRINT_CSS} from "./report-presentation.js";
import {prepareReportAssets,installReportPrintControls} from "./report-readiness.js";

export const reportEscape=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const lines=v=>reportEscape(v).replace(/\n/g,"<br>");
const scalars=v=>typeof v==="string"||typeof v==="number"||typeof v==="boolean";
const present=v=>scalars(v)&&String(v).trim()!==""&&!/^data:/i.test(String(v));
const extraLabels={custoTotalApurado:"Custo total apurado (R$)",custoSubtotalInformado:"Subtotal informado (R$)",custoPorToneladaApurado:"Custo por tonelada (R$/t)",custoApuracaoCompleta:"Apuração",custoCategoriasPreenchidas:"Categorias preenchidas",dataAnalise:"Data da análise",custoTotal:"Custo total (R$)",custoPorTonelada:"Custo por tonelada (R$/t)",completude:"Completude (%)",modo:"Modo",nivel:"Nível"};
const fieldLabel=k=>String(k).replace(/([a-zà-ú0-9])([A-Z])/g,"$1 $2").replace(/[_-]/g," ").replace(/^./,s=>s.toUpperCase());
const internal=k=>k.startsWith("_")||["fotos","photos","imageData","svg2d","svg3d","versaoComparativo","geotecniaDetalhes"].includes(k);

export function reportTable(record,fields=[]){
 const labels=new Map(fields.map(([key,label])=>[key,label]));
 const values=Object.entries(record||{}).filter(([key,value])=>!internal(key)&&present(value));
 const order=new Map(fields.map(([key],i)=>[key,i]));
 values.sort(([a],[b])=>(order.get(a)??999)-(order.get(b)??999));
 return values.length?'<table class="data-table"><tbody>'+values.map(([key,value])=>'<tr><th>'+reportEscape(labels.get(key)||extraLabels[key]||fieldLabel(key))+'</th><td>'+lines(value)+'</td></tr>').join("")+'</tbody></table>':'<p class="empty">Nenhum dado preenchido neste registro.</p>';
}

// The project identity is contextual; project attachments belong to its own
// report rather than being copied into every operational module.
export function moduleRecordHtml(name,record,fields=[],index=0,projectLabel="",{includeHistory=true}={}){
 if(name===REQUEST_MODULE)return serviceRequestHtml(record,reportEscape,projectLabel);
 if(name===VOLUME_MODULE)return volumeRecordHtml(record,projectLabel);
 if(name==="Projetos"||name==="Ficha do Projeto"){
  const m=projectCompleteness(record),esc=reportEscape;
  const values=Object.fromEntries(PROJECT_FIELDS.filter(([key])=>key!=="situacaoProjeto").map(([key])=>[key,record?.[key]]));values.situacaoProjeto=projectStatus(record);values.codigoProjeto=record?.codigoProjeto;values.revisaoProjeto=record?.revisaoProjeto;values.arquivadoProjeto=typeof record?.arquivadoProjeto==="boolean"?(projectArchived(record)?"Arquivado na carteira":"Não arquivado"):undefined;
  const labels=[...PROJECT_FIELDS.map(([k,l])=>[k,l]),["codigoProjeto","Código do projeto"],["revisaoProjeto","Revisão da ficha"],["arquivadoProjeto","Arquivamento da ficha"]];
  const profile=record?._engineeringProfile;
  return '<article class="record"><h3>'+esc(record?.nome||"Ficha sem nome")+'</h3>'+(projectLabel?'<p><strong>Projeto:</strong> '+esc(projectLabel)+'</p>':'')+
   reportTable(values,labels)+'<p>Ficha: '+m.filled+' de '+m.total+' dados essenciais preenchidos. '+(m.missing.length?'Dados a complementar: '+esc(m.missing.join(", "))+'. ':'')+'Este indicador não representa avanço físico ou avaliação técnica.</p>'+
   (record?.versaoFichaProjeto!==PROJECT_VERSION?'<p class="empty">Registro anterior preservado; dados ausentes não foram presumidos.</p>':'')+
   (profile?.id?'<h3>Referência à biblioteca técnica</h3><p>'+esc([profile.name,profile.category,"Rev. "+profile.revision,profile.id].filter(Boolean).join(" · "))+'</p>':'')+
   reportPhotos(record?.fotos,name,esc)+'</article>';
 }

 if(name===POST_MODULE&&isPostInspection(record)){
  const m=postMetrics(record),esc=reportEscape;
  const table=(heads,rows)=>'<table class="data-table"><thead><tr>'+heads.map(h=>'<th>'+esc(h)+'</th>').join("")+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+lines(v??"—")+'</td>').join("")+'</tr>').join("")+'</tbody></table>';
  const entries=(pairs)=>table(["Campo","Registro"],pairs.filter(([,v])=>v!==undefined&&v!==null&&String(v)!==""));
  const issues=Array.isArray(record.ocorrenciasPos)?record.ocorrenciasPos:[];
  const refs=Array.isArray(record.fontesPos)?record.fontesPos:[];
  const checks=(evaluations)=>POST_CHECKS.map(({key,label})=>[label,OBS_STATE[evaluations?.[key]?.state]||OBS_STATE.unknown,evaluations?.[key]?.value||"—",evaluations?.[key]?.detail||"—"]);
  const issueName=key=>POST_CHECKS.find(c=>c.key===key)?.label||"Geral";
  return '<article class="record"><h3>'+esc(record.codigo||"Inspeção pós-evento")+'</h3>'+(projectLabel?'<p><strong>Projeto:</strong> '+esc(projectLabel)+'</p>':'')+
    entries([["Bancada / frente",record.bancada],["Data do evento",record.data],["Horário declarado",record.hora],["Referência do evento",record.referenciaEvento],["Data da inspeção",record.dataInspecao],["Responsável",record.responsavel],["Litologia declarada",record.litologia],["Abrangência / limitações",record.abrangencia],["Método de registro",record.metodo],["Revisão",record.revisaoPos]])+
    '<h3>Cobertura documental</h3><p>'+m.assessed+' de '+(m.total-m.na)+' aspectos aplicáveis com resultado observado · '+m.unknown+' não avaliados · '+m.inconclusive+' inconclusivos · '+m.na+' não aplicáveis.</p><p>'+m.open+' ocorrência(s) pendente(s) · '+m.closed+' encerrada(s) documentalmente. Observações restritas ao trecho avaliado; não constituem liberação operacional.</p>'+
    '<h3>Observações de campo</h3>'+table(["Aspecto","Situação","Resultado","Detalhes / limitações"],checks(record.avaliacoesPos))+
    '<h3>Ocorrências e acompanhamento</h3>'+(issues.length?issues.map((i,n)=>'<h4>Ocorrência '+(n+1)+' · '+esc(POST_ISSUE_STATES[i.state]||"Aberta")+'</h4>'+entries([["Identificação",i.id],["Aspecto",issueName(i.categoria)],["Descrição",i.descricao],["Prioridade declarada",POST_PRIORITIES[i.prioridade]],["Evidência",i.evidencia],["Responsável",i.responsavel],["Prazo",i.prazo],["Tratamento registrado",i.acao],["Verificação",i.verificacao],["Revisor",i.revisor],["Data da verificação",i.dataVerificacao]])).join(""):'<p>Nenhuma ocorrência registrada; isto não comprova ausência de ocorrências.</p>')+
    '<h3>Fontes documentais vinculadas</h3>'+(refs.length?refs.map(r=>entries([["Módulo",r.module],["ID da origem",r.id],["Bancada",r.bench],["Data da origem",r.date],["Revisão da origem",r.revision||"Não informada"],["Vínculo",r.relationship],["Nota da origem",r.detail]])).join(""):'<p>Nenhuma fonte vinculada.</p>')+
    entries([["Notas de campo",record.observacoes],["Conclusão declarada",record.conclusao]])+reportPhotos(record.fotos,POST_MODULE,esc)+
    (includeHistory?'<h3>Histórico de revisões</h3>'+((record.historicoPos||[]).map((h,n)=>'<h4>Revisão '+(n+1)+' · '+esc(h.data)+' · '+esc(h.responsavel)+'</h4>'+entries([["Data da avaliação",h.contexto?.dataInspecao],["Abrangência / limitações",h.contexto?.abrangencia],["Litologia",h.contexto?.litologia],["Método",h.contexto?.metodo],["Observações",h.contexto?.observacoes],["Conclusão",h.contexto?.conclusao]])+table(["Aspecto","Situação","Resultado","Detalhes"],checks(h.avaliacoes))+(h.alteracoes||[]).map(a=>entries([["Ocorrência",a.id],["Situação anterior",POST_ISSUE_STATES[a.anterior]||"Nova"],["Situação registrada",POST_ISSUE_STATES[a.novo]||"—"],["Descrição",a.registro?.descricao],["Tratamento",a.registro?.acao],["Verificação",a.registro?.verificacao],["Revisor",a.registro?.revisor],["Data da verificação",a.registro?.dataVerificacao]])).join("")).join("")||'<p>Sem revisões anteriores.</p>'):'')+'</article>';
 }
 if(name===QUALITY_MODULE&&isQualityInspection(record)){
  const m=qualityMetrics(record),esc=reportEscape;
  const heading=esc(record.codigo||"Inspeção");
  const pairs=[["Bancada / área",record.bancada],["Data e hora",[record.data,record.hora].filter(Boolean).join(" ")],["Inspetor",record.responsavel],["Empresa",record.empresa],["Equipamento",record.equipamento],["Operador / equipe",record.operador],["Turno",record.turno],["Método",record.metodo],["Instrumento",record.instrumento],["Identificação / série",record.identificacaoInstrumento],["Validade da calibração",record.validadeCalibracao],["Referência documental",record.referencia],["Referência vinculada",record.fonteInspecao?.label],["Revisão",record.revisaoInspecao],["Observações",record.observacoes]];
  const table=(heads,rows)=>'<table class="data-table"><thead><tr>'+heads.map(h=>'<th>'+esc(h)+'</th>').join("")+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+lines(v??"—")+'</td>').join("")+'</tr>').join("")+'</tbody></table>';
  const issues=Array.isArray(record.ocorrenciasInspecao)?record.ocorrenciasInspecao:[];
  const units=Array.isArray(record.unidadesInspecao)?record.unidadesInspecao:[];
  return '<article class="record"><h3>'+heading+'</h3>'+(projectLabel?'<p><strong>Projeto:</strong> '+esc(projectLabel)+'</p>':'')+
   table(["Identificação","Registro"],pairs.filter(([,v])=>v!==undefined&&v!==null&&String(v)!==""))+
   '<h3>Cobertura documental</h3><p>'+esc(m.total?m.inspected+" de "+m.total+" itens inspecionados · "+m.observed+" sem irregularidade observada · "+m.issue+" com ocorrência · "+m.unknown+" não inspecionados":"Sem lista de itens vinculada; verificação registrada por checklist.")+'</p><p>'+m.open+' ocorrência(s) pendente(s) · '+m.closed+' encerrada(s). A conferência não constitui liberação operacional.</p>'+
   '<h3>Checklist</h3>'+table(["Item","Situação declarada"],CHECKS.map(([k,label])=>[label,CHECK_STATES[record.checklistInspecao?.[k]]||CHECK_STATES.unknown]))+
   (units.length?'<h3>Inspeção individual</h3>'+table(["Furo / item","Situação"],units.map(u=>[u.id,UNIT_STATES[u.state]||UNIT_STATES.unknown])):"")+
   '<h3>Ocorrências e tratamento</h3>'+(issues.length?issues.map((i,n)=>'<h4>Ocorrência '+(n+1)+' · '+esc(ISSUE_STATES[i.state]||"Aberta")+'</h4>'+table(["Campo","Registro"],[["Item relacionado",i.unidade],["Categoria",i.categoria],["Descrição",i.descricao],["Prioridade",PRIORITIES[i.prioridade]],["Evidência",i.evidencia],["Responsável",i.responsavel],["Prazo",i.prazo],["Ação",i.acao],["Verificação",i.verificacao],["Reinspetor",i.reinspector],["Data da reinspeção",i.dataReinspecao]].filter(([,v])=>v))).join(""):'<p>Nenhuma ocorrência registrada.</p>')+
   reportPhotos(record.fotos,QUALITY_MODULE,esc)+
   (includeHistory?'<h3>Histórico de revisões</h3>'+table(["Data","Responsável","Alterações de situação"],(record.historicoInspecao||[]).map(h=>[h.data,h.responsavel,(h.alteracoes||[]).map(a=>a.id+": "+(ISSUE_STATES[a.anterior]||"Nova")+" → "+(ISSUE_STATES[a.novo]||"—")).join("; ")||"Revisão registrada"])):'')+'</article>';
 }
 if(name===TEAM_MODULE){
  if(!isAttendance(record))return "";
  const staff=snapshotStaff(record.presentes);
  return '<article class="record"><h3>'+reportEscape(record.operacao||"Operação")+'</h3>'+(projectLabel?'<p><strong>Projeto:</strong> '+reportEscape(projectLabel)+'</p>':'')+'<p><strong>Data:</strong> '+reportEscape(record.data||"—")+' · <strong>Presentes:</strong> '+staff.length+'</p>'+(staff.length?'<table class="data-table"><thead><tr><th>Funcionário presente</th><th>Função</th></tr></thead><tbody>'+staff.map(p=>'<tr><td>'+reportEscape(p.nome)+'</td><td>'+reportEscape(p.funcao||"—")+'</td></tr>').join("")+'</tbody></table>':'<p class="empty">Nenhum funcionário marcado como presente nesta operação.</p>')+'</article>';
 }
 const heading=record?.codigo||record?.nome||record?.bancada||record?.dataAnalise||record?.data||"Registro "+(index+1);
 let details=name==="Engenharia de Fragmentação"?reportFragmentationRecord(record,reportEscape):reportTable(record,fields)+reportPhotos(record?.fotos,name,reportEscape);
 if(name==="Engenharia Inteligente"){
  const geo=record?.geotecniaDetalhes?geotechnicalReportHtml(record,reportEscape):"";
  const geotechnicalRecord=geo?Object.fromEntries(Object.entries(record).filter(([key])=>!GEO_REPORT_KEYS.has(key))):record;
  if(geo)details=reportTable(geotechnicalRecord,fields)+reportPhotos(record?.fotos,name,reportEscape)+geo;
  const e=record?.economiaAuditada;
  if(e?.version===2){
   const c=e.current||{},a=e.alternative||{},fmt=v=>typeof v==="number"&&Number.isFinite(v)?v.toLocaleString("pt-BR",{style:"currency",currency:"BRL"}):"Não calculável";
   const rows=Array.isArray(c.rows)?c.rows:[];
   const raw=Object.fromEntries(Object.entries(geotechnicalRecord).filter(([key])=>!/^altCusto|^altOutrosCustos|^custo|^outrosCustos|^producaoCusto$|^premissasCustos$/.test(key)));
   const links=record.integridadeVinculos?.entries||[],warnings=record.integridadeVinculos?.warnings||[];
   details=reportTable(raw,fields)+geo+'<h3>Rastreabilidade das fontes</h3>'+ (links.length?'<ul>'+links.map(item=>'<li>'+reportEscape([item.type,item.bench,item.date,item.id].filter(Boolean).join(" · "))+'</li>').join("")+'</ul>':"<p>Nenhuma fonte vinculada.</p>")+
    '<p>'+reportEscape(warnings.join(" "))+'</p><h3>Apuração econômica documentada</h3><p>Período: '+reportEscape(c.period||"Não informado")+' · Critério: '+reportEscape(c.criterion||"Não informado")+'</p>'+
    '<table class="data-table"><thead><tr><th>Categoria</th><th>Atual</th><th>Alternativa</th></tr></thead><tbody>'+rows.map((row,i)=>'<tr><th>'+reportEscape(row.label)+'</th><td>'+fmt(row.value)+'</td><td>'+fmt(a.rows?.[i]?.value)+'</td></tr>').join("")+
    '<tr><th>Subtotal informado</th><td>'+fmt(c.subtotal)+'</td><td>'+fmt(a.subtotal)+'</td></tr><tr><th>Total apurado</th><td>'+fmt(c.total)+'</td><td>'+fmt(a.total)+'</td></tr><tr><th>Custo por tonelada</th><td>'+fmt(c.perTon)+'</td><td>'+fmt(a.perTon)+'</td></tr></tbody></table>'+
    '<p>'+reportEscape(e.comparable?"Bases declaradas equivalentes — comparação exclusivamente contábil. Variação por tonelada: "+fmt(e.deltaPerTon):"Comparação indisponível. "+(Array.isArray(e.reasons)?e.reasons.join(" "):""))+'</p>';
  }else details='<p class="empty">Análise anterior à conferência econômica v2. Valores históricos originais preservados; custos e percentuais exigem conferência nas fontes antes de qualquer comparação.</p>'+details;
 }
 if(name===POST_MODULE)details='<p class="empty">Registro de modelo anterior preservado. Estados não avaliados e ausência de dados não constituem resultados de inspeção.</p>'+details;
 if(name===QUALITY_MODULE)details='<p class="empty">Modelo anterior preservado; não convertido em inspeção individual.</p>'+details;
 if(name===COMPARISON_MODULE){
  const notice=comparisonNotice(record);
  if(notice)details='<p class="empty">'+reportEscape(notice)+'</p>'+details;
  else{
   if(Object.hasOwn(record,"croquiOrigemId")){
    const labels=[["bancada","Bancada / identificação"],["data","Data do planejamento"],["responsavel","Responsável"],["observacoes","Observações do planejamento"],["origemExecutado","Origem do executado"],["profundidadesConferidas","Profundidades registradas"],["croquiOrigemAtualizado","Atualização da origem"]];
    const metadata=Object.fromEntries(labels.map(([k])=>[k,record[k]]));
    details='<p><strong>'+(record.croquiOrigemId?"Comparação vinculada ao croqui":"Planejamento salvo — aguardando croqui")+'</strong></p>'+reportTable(metadata,labels)+reportPhotos(record?.fotos,name,reportEscape);
   }
   const fmt=(v,unit="")=>v===null?"—":Number(v).toLocaleString("pt-BR",{maximumFractionDigits:2})+(unit?" "+unit:"");
   details+='<h3>Planejado × Executado — desvios documentados</h3><table class="data-table"><thead><tr><th>Indicador</th><th>Planejado</th><th>Executado</th><th>Diferença</th><th>Variação</th></tr></thead><tbody>'+comparisonRows(record).map(r=>"<tr><th>"+reportEscape(r.label)+"</th><td>"+fmt(r.p,r.unit)+"</td><td>"+fmt(r.e,r.unit)+"</td><td>"+fmt(r.difference,r.unit)+"</td><td>"+fmt(r.percent,r.percent===null?"":"%")+"</td></tr>").join("")+"</tbody></table>";
  }
 }
 return '<article class="record"><h3>'+reportEscape(heading)+'</h3>'+(projectLabel?'<p><strong>Projeto:</strong> '+reportEscape(projectLabel)+'</p>':'')+details+'</article>';
}

export function moduleSectionHtml({name,records=[],fields=[],projectLabels={}}){
 if(name===TEAM_MODULE)records=attendanceRows(records);
 return '<section data-report-module="'+reportEscape(name)+'"><h2>'+reportEscape(name)+'</h2><p>'+records.length+(name===TEAM_MODULE?' operação(ões) com presença registrada.':' registro(s) salvo(s).')+'</p>'+
  (records.length?records.map((record,index)=>moduleRecordHtml(name,record,fields,index,projectLabels[record._projectId]||"")).join(""):(name===TEAM_MODULE?'<p class="empty">Nenhuma presença registrada. O cadastro geral não foi incluído.</p>':'<p class="empty">Nenhum registro salvo neste módulo.</p>'))+'</section>';
}

export function moduleReportHtml({title,project=null,scopeLabel,sections,conclusion="",responsible="",note=""}){
 const escaped=reportEscape;
 const documentTitle=title||"Relatório do módulo";
 const date=new Date().toLocaleDateString("pt-BR");
 return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>'+escaped(documentTitle)+'</title><style>'+REPORT_PRINT_CSS+'</style></head><body><header><div class="brand">BLAST 360 · DOCUMENTAÇÃO TÉCNICA</div><h1>'+escaped(documentTitle)+'</h1><p><strong>Escopo:</strong> '+escaped(scopeLabel||project?.nome||"Registros da conta")+'</p>'+
  (project?'<p>Cliente: '+escaped(project.cliente||"—")+' · Unidade: '+escaped(project.unidade||"—")+'</p>':'')+
  '<p>Emissão: '+escaped(date)+' · Responsável: '+escaped(responsible||project?.responsavel||"Não informado")+'</p></header>'+
  (note?'<p class="empty">'+escaped(note)+'</p>':'')+sections.map(moduleSectionHtml).join("")+
  (conclusion?'<section><h2>Conclusão e parecer técnico</h2><div class="conclusion">'+lines(conclusion)+'</div></section>':'')+
  '<div class="signature"><p>Responsável: __________________________________________</p></div><div class="footer">Documento gerado a partir dos registros disponíveis. Confira dados, anexos e responsabilidade técnica antes da emissão oficial.</div></body></html>';
}

export function preparePrintableWindow(win,{autoPrint=true}={}){
 if(!win||win.closed)return;
 const controls=installReportPrintControls(win.document,()=>{if(!win.closed){win.focus();win.print();}});
 void (async()=>{
  let count=null;
  try{
   const missing=await prepareReportAssets(win.document);
   if(win.closed)return;
   count=missing.length;
   for(const img of missing){const message=win.document.createElement("p");message.className="empty";message.textContent="Fotografia indisponível para impressão. Confira o registro original.";img.replaceWith(message);}
  }catch{ /* The explicit print button remains available with a warning. */ }
  if(win.closed)return;
  controls.ready(count);
  if(autoPrint)controls.print();
 })();
}

export function writePrintableWindow(win,html,{autoPrint=true}={}){
 if(!win||win.closed)throw new Error("Permita a abertura de janelas para gerar o PDF.");
 win.document.open();win.document.write(html);win.document.close();preparePrintableWindow(win,{autoPrint});return win;
}

export function openModuleReport(config,{windowRef=null,autoPrint=true}={}){
 const win=windowRef||window.open("","_blank");
 if(!win)throw new Error("Permita a abertura de janelas para gerar o PDF.");
 try{return writePrintableWindow(win,moduleReportHtml(config),{autoPrint});}
 catch(error){if(!win.closed)win.close();throw error;}
}




