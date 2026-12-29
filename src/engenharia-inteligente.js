import {isPostInspection,observationValue,postObservationSummary} from "./post-blast-inspection.js";
import {isQualityInspection,qualityMetrics} from "./quality-inspection.js";
import {openModuleReport,writePrintableWindow,reportEscape} from "./module-report.js";
import {REPORT_PRINT_CSS} from "./report-presentation.js";
import {createEngineeringDraft,collectEditableDraftFields} from "./engineering-draft.js";
import { mountEngineeringReview } from "./engineering-ai-review.js";
import { linkedFieldNames, composeLinkedFields, prepareReuseDraft, upsertAnalysisHistory } from "./engineering-record-state.js";
import { fragmentationEvidence, recordedAnalyses, selectRecordedAnalyses } from "./engenharia-integracao.js";
import { calculateGeometricReference, validateNumericInputs } from "./engenharia-inteligente-calculos.js";
import { assessDataQuality, ENGINEERING_MODELS, validateFragmentationMeasurement, validateGeomechanicalCharacterization, validateDrillingRecord, validateVibrationMeasurement, summarizeVibrationHistory, summarizeBlastOutcomeHistory, summarizeEconomicHistory, summarizeOperationalEventHistory, summarizeGeologicalHistory, summarizeEngineeringAudit, createDocumentControl } from "./engenharia-inteligente-engine.js";
import { COST_CATEGORIES, alternativeKey, linkedEconomics, linkedSourceIntegrity, snapshotAnalysis } from "./engineering-integrity.js";
import { LIBRARY_CATEGORIES, PROFILE_FIELDS, createLibraryEntry, libraryOptions, visibleLibraryEntries, profilePayload, applyProfileToForm, reviseLibraryProfile } from "./engenharia-biblioteca.js";

const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
const money = value => value===null||value===undefined||!Number.isFinite(Number(value))?"Não calculável":Number(value).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const number = value => Number(value || 0).toLocaleString("pt-BR",{maximumFractionDigits:2});
const field = (name,label,type="text",placeholder="") => `<label class="ei-field"><span>${label}</span><input name="${name}" type="${type}" ${type==="number"?'step="any" inputmode="decimal"':""} placeholder="${placeholder}" /></label>`;
const select = (name,label,options) => `<label class="ei-field"><span>${label}</span><select name="${name}"><option value="">Selecione uma opção...</option>${options.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join("")}</select></label>`;
const area = (name,label,placeholder="") => `<label class="ei-field ei-wide"><span>${label}</span><textarea name="${name}" rows="3" placeholder="${placeholder}"></textarea></label>`;
const fieldList = (name,label,options,placeholder="Selecione ou digite...") => `<label class="ei-field"><span>${label}</span><input name="${name}" list="ei-list-${name}" placeholder="${placeholder}" /><datalist id="ei-list-${name}">${options.map(x=>`<option value="${esc(x)}"></option>`).join("")}</datalist></label>`;
const GEOLOGY = {
 rock:["Basalto","Granito","Arenito","Calcário","Gnaisse","Quartzito","Minério","Dolomito","Diabásio","Outro"],
 mass:["Maciço compacto","Pouco fraturado","Fraturado","Muito fraturado","Intensamente fraturado","Alterado","Misto / variável","Ainda não caracterizado"],
 alteration:["Sã / pouco alterada","Levemente alterada","Moderadamente alterada","Muito alterada","Decomposta","Não avaliada"],
 water:["Seca","Úmida","Com infiltração","Com água acumulada","Não avaliada"],
 structure:["Sem estrutura relevante observada","Fraturas","Falhas","Juntas","Planos de acamamento","Xistosidade / foliação","Misto","Não mapeado"],
 hardness:["Baixa","Média","Alta","Muito alta","Não avaliada"]
};
const GEOMETRY = {
 face:["Regular","Irregular","Vertical","Inclinada","Com ressaltos","Com cavidades","Mista","Não avaliada"],
 crest:["Estável","Com material solto","Com trincas","Irregular","Não avaliada"],
 freeFace:["Livre","Parcialmente livre","Confinada","Não avaliada"],
 orientation:["Vertical","Inclinada","Variável","Não informada"]
};
const DRILLING = {
 diameter:["2 pol. (50,8 mm)","2½ pol. (63,5 mm)","3 pol. (76,2 mm)","3½ pol. (88,9 mm)","4 pol. (101,6 mm)","4½ pol. (114,3 mm)","5 pol. (127 mm)","5½ pol. (139,7 mm)","6 pol. (152,4 mm)","Outro / informar"],
 method:["Rotopercussiva","Rotativa","DTH","Top hammer","Outra / informar"],
 condition:["Furação seca","Furação com água","Furação com perda de circulação","Condição variável","Não avaliada"]
};
const HISTORY = {
 boulders:["Não observado","Baixa ocorrência","Ocorrência moderada","Alta ocorrência","Não medido"],
 fines:["Não observado","Baixa ocorrência","Ocorrência moderada","Alta ocorrência","Não medido"],
 uniformity:["Muito uniforme","Uniforme","Moderadamente variável","Muito variável","Não avaliada"]
};

function styles(){
 if(document.getElementById("ei-styles"))return;
 const style=document.createElement("style");style.id="ei-styles";style.textContent=`
 .ei-page{max-width:1320px;margin:0 auto;color:#edf1f3}.ei-hero{padding:24px;border:1px solid #3b454b;border-radius:14px;background:radial-gradient(ellipse at 85% 20%,#51432166,transparent 40%),linear-gradient(120deg,#151d21,#252b2d);margin-bottom:18px}.ei-kicker{font-size:10px;letter-spacing:1.8px;color:#f2c400;font-weight:900}.ei-hero h1{font-size:27px;margin:8px 0}.ei-hero p{color:#aeb9bf;max-width:850px;line-height:1.6;font-size:13px}.ei-selector-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:18px 0}.ei-choice{border:1px solid #3a464d;border-radius:10px;background:#1a2226;padding:16px;cursor:pointer;color:#e8edf0;text-align:left}.ei-choice.active{border-color:#f2c400;box-shadow:inset 0 0 0 1px #f2c400;background:#28291f}.ei-choice strong{display:block;font-size:14px;margin-bottom:6px}.ei-choice small{color:#9eabb2;line-height:1.5}.ei-panel{background:#1b2327;border:1px solid #354149;border-radius:11px;padding:20px;margin:15px 0}.ei-panel h2{font-size:15px;color:#f2c400;margin:0 0 8px}.ei-panel>p{font-size:11px;color:#9eabb2;line-height:1.55}.ei-form-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:13px;margin-top:16px}.ei-field{display:flex;flex-direction:column;gap:7px;color:#c5cdd1;font-size:11px}.ei-field input,.ei-field select,.ei-field textarea{width:100%;background:#11181c;color:#f2f4f5;border:1px solid #3b474e;border-radius:7px;padding:11px;font:inherit}.ei-field textarea{resize:vertical}.ei-field input:focus,.ei-field select:focus,.ei-field textarea:focus{outline:1px solid #f2c400;border-color:#f2c400}.ei-wide{grid-column:1/-1}.ei-actions{display:flex;gap:9px;flex-wrap:wrap;margin-top:17px}.ei-btn{background:#f2c400;color:#15191b;border:0;border-radius:7px;padding:11px 16px;font-weight:900;font-size:11px;cursor:pointer}.ei-btn.secondary{background:#303a40;color:#e6ebee;border:1px solid #48545c}.ei-result-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:15px}.ei-metric{background:#11191d;border:1px solid #344047;border-radius:9px;padding:14px}.ei-metric small{display:block;color:#9aa6ad;font-size:10px}.ei-metric strong{display:block;color:#fff;font-size:19px;margin-top:8px}.ei-quality-list{display:grid;gap:8px;margin-top:12px}.ei-quality-item{display:flex;justify-content:space-between;gap:12px;padding:9px 11px;border:1px solid #354149;border-radius:7px;background:#11191d;font-size:11px}.ei-quality-item small{color:#9eabb2}.ei-model-status{display:grid;gap:8px;margin-top:12px}.ei-model-row{display:flex;justify-content:space-between;gap:10px;padding:9px 11px;border:1px solid #354149;border-radius:7px;font-size:11px}.ei-notice{border-left:3px solid #e4b900;background:#2a281d;padding:13px 15px;border-radius:7px;color:#e8dfbb;font-size:11px;line-height:1.6;margin:14px 0}.ei-good{color:#9cdda9}.ei-warn{color:#f3cd64}.ei-history-item{border-top:1px solid #354149;padding:12px 0;display:flex;justify-content:space-between;gap:10px;font-size:11px}.ei-library-list{display:grid;gap:8px;margin-top:12px}.ei-library-item{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px;border:1px solid #354149;border-radius:8px;background:#11191d;font-size:11px}.ei-library-item small{display:block;color:#9eabb2;margin-top:4px}.ei-library-tools{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:14px}.ei-library-tools .ei-actions{align-self:end;margin:0}.ei-library-status{font-size:11px;color:#d9c77b;margin-top:10px;line-height:1.5}.ei-report{background:#f4f5f5;color:#20282e;padding:22px;border-radius:8px;margin-top:15px}.ei-report h2,.ei-report h3{color:#20282e}.ei-report p,.ei-report li{font-size:12px;line-height:1.6}.ei-table-wrap{max-width:100%;overflow-x:auto}.ei-report table{width:100%;border-collapse:collapse;font-size:11px;min-width:900px}.ei-report td,.ei-report th{padding:8px;border-bottom:1px solid #d4d9dc;text-align:left}.ei-hidden{display:none!important}
 .ei-panel h2,.ei-collapsible>summary{color:#e8edf0}.ei-metric,.ei-quality-item,.ei-field,.ei-history-item,.ei-library-item{min-width:0;overflow-wrap:anywhere}.ei-metric strong{font-variant-numeric:tabular-nums}.ei-btn:disabled{opacity:.52;cursor:not-allowed}.ei-notice p{margin:6px 0;line-height:1.5}.ei-form-grid>*,.ei-result-grid>*{min-width:0}.ei-btn:focus-visible{outline:2px solid #f2c400;outline-offset:3px}
 .ei-collapsible>summary{cursor:pointer;color:#e8edf0;min-height:26px;line-height:1.5;padding:5px 0;list-style-position:inside}.ei-collapsible>summary h2{display:inline;margin:0;font-weight:600}.ei-collapsible>summary:focus-visible{outline:2px solid #f2c400;outline-offset:4px;border-radius:3px}.ei-collapsible[open]>summary{border-bottom:1px solid #354149;margin-bottom:12px;padding-bottom:12px}.ei-collapsible[open]>p{margin-top:10px}.ei-collapsible:not([open]){padding-top:12px;padding-bottom:12px}.ei-collapsible>summary::marker{color:#f2c400}.ei-report>.ei-actions.ei-quick-report-actions{margin:12px 0 20px}
 @media(max-width:760px){.ei-form-grid{grid-template-columns:1fr 1fr}.ei-result-grid{grid-template-columns:1fr 1fr}.ei-library-tools{grid-template-columns:1fr 1fr}.ei-panel{padding:15px}.ei-hero{padding:18px}.ei-hero h1{font-size:22px}}
 @media(max-width:480px){.ei-form-grid,.ei-selector-grid,.ei-result-grid,.ei-library-tools{grid-template-columns:1fr}.ei-wide{grid-column:auto}}
 @media print{body *{visibility:hidden!important}.ei-report,.ei-report *{visibility:visible!important}.ei-report{position:absolute;inset:0;background:white!important;color:#111!important}.ei-no-print{display:none!important}}
 `;document.head.append(style);
}

function renderDataProvenance(quality={}) {
 const items=Array.isArray(quality.items)?quality.items:[];
 const labels={complete:"Registrado",missing_required:"Obrigatório ausente",missing_optional:"Opcional ausente",missing_unit:"Unidade pendente",invalid:"Valor inválido",source_unverified:"Origem pendente"};
 if(!items.length)return '<p>Nenhum campo foi incluído na matriz de rastreabilidade.</p>';
 return '<h3>Matriz de rastreabilidade por campo</h3><p>Valores e metadados reproduzidos conforme o cadastro disponível. Campos não registrados permanecem identificados como pendentes; o sistema não presume unidade, método, data, responsável ou origem.</p><div class="ei-table-wrap"><table><thead><tr><th>Campo</th><th>Valor</th><th>Unidade</th><th>Origem declarada</th><th>Tipo de origem</th><th>Método</th><th>Data</th><th>Responsável</th><th>Situação</th></tr></thead><tbody>'+items.map(item=>'<tr><td>'+esc(item.label)+'</td><td>'+esc(item.valuePresent?item.value:'—')+'</td><td>'+esc(item.unit||'—')+'</td><td>'+esc(item.source||'Não informada')+'</td><td>'+esc(item.sourceType||'Não informado')+'</td><td>'+esc(item.method||'Não informado')+'</td><td>'+esc(item.capturedAt||'Não informada')+'</td><td>'+esc(item.responsible||'Não informado')+'</td><td>'+esc(labels[item.status]||item.status)+'</td></tr>').join('')+'</tbody></table></div>';
}

function renderEngineeringAudit(audit={}) {
 const findings=Array.isArray(audit.findings)?audit.findings:[];
 const grouped=new Map();
 findings.forEach(item=>{if(!grouped.has(item.category))grouped.set(item.category,[]);grouped.get(item.category).push(item);});
 const groups=[...grouped.entries()].map(([category,items])=>'<h4>'+esc(category)+' ('+items.length+')</h4><ul>'+items.map(item=>'<li><strong>'+esc(item.title)+'</strong> — '+esc(item.detail)+(item.reference?' · referência: '+esc(item.reference):'')+'</li>').join('')+'</ul>').join('');
 const status=audit.status==='pendencias_de_dados'?'Pendências de dados para conferência':audit.status==='revisao_humana_necessaria'?'Revisão humana necessária':'Nenhum alerta identificado nesta verificação';
 return '<h3>Painel de auditoria e integridade dos dados</h3><p><strong>'+esc(status)+'</strong> · '+(audit.totalFindings||0)+' ocorrência(s) · '+(audit.attentionCount||0)+' pendência(s) de dados · '+(audit.reviewCount||0)+' item(ns) para revisão.</p>'+(groups||'<p>Nenhuma ocorrência foi identificada pelas verificações disponíveis.</p>')+'<div class="ei-notice"><strong>Limite da auditoria:</strong> '+esc(audit.note||'Conferência humana necessária.')+' Nenhuma informação é corrigida ou descartada automaticamente.</div>';
}
function renderGeologicalHistory(history={}) {
 const groups=Array.isArray(history.groups)?history.groups:[];
 const ungrouped=Array.isArray(history.ungrouped)?history.ungrouped:[];
 const groupHtml=groups.map(group=>{
  const records=group.records.map(record=>'<li>'+esc(record.date||'Data não informada')+' · '+(record.id?'ID '+esc(record.id):'registro #'+(record.index+1))+' · '+Object.values(record.values).map(value=>esc(value.label)+': '+esc(value.value)).join(' · ')+'</li>').join('');
  const differences=group.divergences.map(item=>esc(item.fromDate)+' → '+esc(item.toDate)+': '+item.differences.map(diff=>esc(diff.label)+' ('+esc(diff.previous)+' / '+esc(diff.current)+')').join('; ')).join(' | ');
  return '<div class="ei-quality-item"><strong>'+esc(group.bancada)+'</strong><span>'+group.records.length+' registro(s) · '+group.divergences.length+' divergência(s) entre fichas</span></div><ul>'+records+'</ul>'+(differences?'<p><strong>Divergências registradas entre fichas:</strong> '+differences+'</p>':'')+(group.repeatedDates.length?'<p><strong>Conferir registros na mesma data:</strong> '+group.repeatedDates.map(esc).join(', ')+'</p>':'')+(group.undatedRecords?'<p>'+group.undatedRecords+' registro(s) sem data; mantidos sem comparação cronológica.</p>':'');
 }).join('');
 return '<h3>Histórico geológico por bancada</h3><p>'+(history.totalRecords||0)+' caracterização(ões) consultada(s) · '+(history.recordsWithCharacterization||0)+' com dados geológicos · '+groups.length+' bancada(s) agrupada(s) · '+ungrouped.length+' sem identificação de bancada.</p>'+(groupHtml||'<p>Nenhuma caracterização geológica com dados disponíveis.</p>')+'<p><strong>Ressalvas:</strong> '+(history.warnings||[]).map(esc).join(' ')+'</p><p>As fichas são contexto histórico da bancada. Não são automaticamente vinculadas a uma detonação específica e não demonstram equivalência das condições do maciço entre datas.</p>';
}
export function iniciarEngenharia({app,voltar,registros=[],fontes={},biblioteca: bibliotecaInicial=[],projectId=null,salvarRegistro,salvarItemBiblioteca,arquivarItemBiblioteca,rascunhoInicial=null,salvarRascunho,excluirRascunho,commercial=null}){
 styles();
 let nivel="simplificado",modo="embocamento",ultimoRelatorio=null,generatedSnapshot=null,draftData={},refreshCurrentHistory=null;
 let savedDraft=rascunhoInicial,draftBusy=false,draftMessage="",refreshDraftUi=null;
 let biblioteca=Array.isArray(bibliotecaInicial)?bibliotecaInicial:[];
 let historico=Array.isArray(registros)?registros.slice():[];
 const evidenciasFragmentacao=fragmentationEvidence(fontes.fragmentacao,projectId);
 let analisesRegistradas=recordedAnalyses(historico,projectId);
 const fontesOperacionais={
  bancada:Array.isArray(fontes.bancadas)?fontes.bancadas:[],
  perfuracao:Array.isArray(fontes.perfuracao)?fontes.perfuracao:[],
  qualidade:Array.isArray(fontes.qualidade)?fontes.qualidade:[],
  posDetonacao:Array.isArray(fontes.posDetonacao)?fontes.posDetonacao:[],
  custos:Array.isArray(fontes.custos)?fontes.custos:[],
  sismografia:Array.isArray(fontes.sismografia)?fontes.sismografia:[]
 };
 const fontesSelecionadas={};
 const indicesFontes={};
 const labelFonte=(item,tipo)=>[item.codigo||item.bancada||item.frente||item.projeto||"Registro",item.data||item.dataInspecao||item.dataAnalise||"Sem data",item._id?"ID "+String(item._id).slice(-8):"Sem ID"].filter(Boolean).join(" · ");
 const opcoesFonte=(tipo)=>fontesOperacionais[tipo].map((item,index)=>'<option value="'+index+'">'+esc(labelFonte(item,tipo))+'</option>').join("");
 const itensBiblioteca=()=>visibleLibraryEntries(biblioteca,projectId);
 const opts=(category,defaults=[])=>libraryOptions(itensBiblioteca(),category,defaults);
 const escopoAtual=()=>{if(commercial)return projectId;const value=app.querySelector("#ei-library-scope")?.value||"personal";return value==="project"&&projectId?projectId:null;};
 const render=(preserveDraft=true)=>{
  const previousForm=app.querySelector("#ei-form");
  if(previousForm&&preserveDraft) draftData=Object.fromEntries(new FormData(previousForm).entries());
  ultimoRelatorio=null;generatedSnapshot=null;
  app.innerHTML=`<section class="app-page ei-page">
   <div class="app-page-head"><div><span class="app-eyebrow">MÓDULO DE ENGENHARIA</span><h1>Engenharia Inteligente</h1><p>Análise integrada de bancada, perfuração, fragmentação e custos.</p></div><button class="app-btn secondary" id="ei-back">← Voltar</button></div>
   <section class="ei-hero"><span class="ei-kicker">BLAST 360 · ENGENHARIA</span><h1>Transforme dados de campo em análise técnica</h1><p>Preencha as informações disponíveis. O sistema organiza os dados, calcula indicadores geométricos e econômicos que tenham base suficiente, identifica lacunas e prepara um relatório para revisão técnica. Após gerar a análise, é possível solicitar revisão documental por IA.</p>
   <div class="ei-selector-grid">
    <button type="button" class="ei-choice ${nivel==="simplificado"?"active":""}" data-level="simplificado"><strong>01 · Modo Simplificado</strong><small>Campos básicos à vista; seções complementares disponíveis ao tocar.</small></button>
    <button type="button" class="ei-choice ${nivel==="avancado"?"active":""}" data-level="avancado"><strong>02 · Modo Avançado</strong><small>Memória técnica, referências, premissas, incertezas e histórico de revisão.</small></button>
   </div>
   <div class="ei-selector-grid">
    <button type="button" class="ei-choice ${modo==="embocamento"?"active":""}" data-mode="embocamento"><strong>Embocamento</strong><small>Primeira detonação, sem histórico operacional anterior disponível.</small></button>
    <button type="button" class="ei-choice ${modo==="bancada"?"active":""}" data-mode="bancada"><strong>Bancada em Operação</strong><small>Análise de uma situação existente e comparação de custos e resultados observados.</small></button>
   </div></section>
   <details class="ei-panel ei-no-print ei-collapsible" ${nivel==="avancado"?"open":""}><summary><h2>Cadastro inteligente</h2></summary><p>Reaproveite os campos próprios de uma análise anterior. Selecione novamente as fontes, comparações e evidências para evitar misturar dados de operações diferentes.</p><div class="ei-form-grid"><label class="ei-field ei-wide"><span>Reaproveitar dados de análise anterior</span><select id="ei-reuse"><option value="">Começar um cadastro novo</option>${historico.map((item,index)=>`<option value="${index}">${esc(item.bancada||item.projeto||"Análise") } · ${item.dataAnalise?new Date(item.dataAnalise).toLocaleDateString("pt-BR"):"sem data"} · ${esc(item.modo||"")}</option>`).join("")}</select></label></div></details>
   <details class="ei-panel ei-no-print ei-collapsible" id="ei-linked-panel" ${nivel==="avancado"?"open":""}><summary><h2>Dados já cadastrados</h2></summary><p>Vincule os registros existentes. A Engenharia consulta esses dados como referência; a origem continua sendo o módulo responsável. Não é necessário recadastrar as mesmas informações.</p><div class="ei-form-grid">
    <label class="ei-field"><span>Bancada caracterizada</span><select id="ei-source-bancada"><option value="">Não vincular</option>${opcoesFonte("bancada")}</select></label>
    <label class="ei-field"><span>Registro de perfuração</span><select id="ei-source-perfuracao"><option value="">Não vincular</option>${opcoesFonte("perfuracao")}</select></label>
    <label class="ei-field"><span>Inspeção de qualidade</span><select id="ei-source-qualidade"><option value="">Não vincular</option>${opcoesFonte("qualidade")}</select></label>
    <label class="ei-field"><span>Resultado pós-detonação</span><select id="ei-source-posDetonacao"><option value="">Não vincular</option>${opcoesFonte("posDetonacao")}</select></label>
    <label class="ei-field"><span>Lançamento de custos</span><select id="ei-source-custos"><option value="">Não vincular</option>${opcoesFonte("custos")}</select></label>
    <label class="ei-field"><span>Monitoramento sismográfico</span><select id="ei-source-sismografia"><option value="">Não vincular</option>${opcoesFonte("sismografia")}</select></label>
   </div><div id="ei-source-status" class="ei-library-status" aria-live="polite">Selecione os registros disponíveis para carregar os dados correspondentes.</div><div id="ei-source-summary" class="ei-result-grid" aria-live="polite"></div></details>
   <details class="ei-panel ei-no-print ei-collapsible" ${nivel==="avancado"?"open":""}><summary><h2>Biblioteca técnica</h2></summary><p>Guarde catálogos e perfis reutilizáveis. Os itens podem ser vinculados ao projeto atual. Os perfis apenas preenchem campos; revise todos os dados antes de salvar uma nova análise.</p>
    <div class="ei-library-tools">
     <label class="ei-field"><span>Escopo do cadastro</span><select id="ei-library-scope">${commercial?"":'<option value="personal">Minha biblioteca geral</option>'}${projectId?'<option value="project" selected>Somente este projeto</option>':""}</select></label>
     <label class="ei-field"><span>Perfil para carregar</span><select id="ei-profile-load"><option value="">Selecione um perfil salvo...</option>${itensBiblioteca().filter(item=>item.entry_type==="profile").map(item=>`<option value="${esc(item.id)}">${esc(PROFILE_FIELDS[item.category]?.label||item.category)} · ${esc(item.name)} · rev. ${Number(item.revision)||1}</option>`).join("")}</select></label>
     <div class="ei-actions"><button type="button" class="ei-btn secondary" id="ei-profile-apply">Carregar perfil</button></div>
    </div>
    <div class="ei-library-tools">
     <label class="ei-field"><span>Tipo de perfil</span><select id="ei-profile-category">${Object.entries(PROFILE_FIELDS).map(([key,item])=>`<option value="${key}">${esc(item.label)}</option>`).join("")}</select></label>
     <label class="ei-field"><span>Nome do perfil</span><input id="ei-profile-name" placeholder="Ex.: Basalto — bancada padrão"></label>
     <div class="ei-actions"><button type="button" class="ei-btn" id="ei-profile-save">Salvar campos como perfil</button><button type="button" class="ei-btn secondary" id="ei-profile-update">Atualizar perfil selecionado</button></div>
    </div>
    <div class="ei-library-tools">
     <div id="ei-profile-fields" class="ei-form-grid ei-profile-fields" aria-live="polite"></div>
     <label class="ei-field"><span>Categoria do novo item</span><select id="ei-catalog-category">${Object.entries(LIBRARY_CATEGORIES).map(([key,label])=>`<option value="${key}">${esc(label)}</option>`).join("")}</select></label>
     <label class="ei-field"><span>Nova opção para o catálogo</span><input id="ei-catalog-name" placeholder="Digite a opção que deseja cadastrar"></label>
     <div class="ei-actions"><button type="button" class="ei-btn" id="ei-catalog-save">Adicionar ao catálogo</button></div>
    </div>
    <div id="ei-library-status" class="ei-library-status" aria-live="polite"></div>
    <div id="ei-library-items" class="ei-library-list">${itensBiblioteca().map(item=>`<div class="ei-library-item"><span><strong>${esc(item.name)}</strong><small>${item.entry_type==="profile"?"Perfil · "+esc(PROFILE_FIELDS[item.category]?.label||item.category)+" · revisão "+(Number(item.revision)||1)+" · "+(Array.isArray(item.revision_history)?item.revision_history.length:0)+" versão(ões) anterior(es)":"Catálogo · "+esc(LIBRARY_CATEGORIES[item.category]||item.category)} · ${item.project_id?"Projeto atual":"Biblioteca geral"}</small></span>${item.entry_type==="profile"?`<button type="button" class="ei-btn secondary" data-library-history="${esc(item.id)}">Histórico</button>`:""}<button type="button" class="ei-btn secondary" data-library-archive="${esc(item.id)}">Arquivar</button></div>`).join("")||'<p class="app-empty">Sua biblioteca ainda está vazia. Adicione uma opção ou salve um perfil abaixo.</p>'}</div>
   </details><form id="ei-form">
    <section class="ei-panel"><h2>Dados básicos da análise</h2><div id="ei-live-summary" class="ei-notice" role="status"></div><button type="button" class="ei-btn secondary" id="ei-link-shortcut">Vincular dados dos módulos</button><p id="ei-analysis-status" role="status" class="ei-library-status"></p><p>Informe o responsável e o objetivo. Vincule os dados existentes acima quando disponíveis. É possível gerar um relatório preliminar com dados parciais; as lacunas continuam sinalizadas.</p><div class="ei-form-grid">
     ${field("responsavel","Responsável pela análise")}${select("objetivo","Objetivo principal",opts("objetivo",["Melhorar uniformidade da fragmentação","Reduzir custo global","Reduzir matacões","Reduzir finos excessivos","Aumentar produtividade","Avaliação inicial do embocamento","Outro"]))}</div>${nivel==="simplificado"?`<div class="ei-actions ei-no-print"><button class="ei-btn" type="submit">Gerar análise e relatório</button><button class="ei-btn secondary" type="button" id="ei-history-shortcut">Ver histórico</button></div>`:""}</section>
    <details class="ei-panel ei-collapsible" ${nivel==="avancado"?"open":""}><summary><h2>Dados complementares e revisão</h2></summary><div class="ei-form-grid">
     ${field("malhaAtual","Identificação da referência de malha / croqui")}${fieldList("bitAtual","Bit — fabricante e modelo",opts("bit",["Epiroc","Sandvik","Mincon","Rockmore","Outro / informar"]))}${select("metodoFuracao","Método de perfuração complementar",opts("metodo_furacao",DRILLING.method))}${select("condicaoFuracao","Condição da furação complementar",opts("condicao_furacao",DRILLING.condition))}${field("vidaBit","Vida útil observada do bit (m ou furos)","number")}${field("numeroFogos","Quantidade de desmontes anteriores comparáveis","number")}${field("metaVariacao","Limite de variação de custo desejado (%)","number")}
     ${field("revisorTecnico","Revisor técnico (se aplicável)")}
     ${select("statusRevisao","Situação da revisão",["Não revisado","Em revisão","Revisado — sem aprovação operacional"])}
     ${field("referenciaRevisao","Referência / observação da revisão")}
    </div><p>O estado “Revisado” é um registro documental e não representa aprovação operacional, assinatura digital ou autorização de execução.</p></details>
    <details class="ei-panel ei-collapsible" ${nivel==="avancado"?"open":""}><summary><h2>Caracterização geológica e geomecânica</h2></summary><p>Registre observações e resultados de ensaios existentes. Os valores não são estimados pelo sistema e não geram classificação geomecânica automática. Informe método e fonte documental sempre que houver dados.</p><div class="ei-form-grid">
     ${select("alteracaoRocha","Grau de alteração",["Sã / pouco alterada","Levemente alterada","Moderadamente alterada","Muito alterada","Decomposta","Não avaliada"])}
     ${select("condicaoAguaGeomecanica","Condição de água observada",["Seca","Úmida","Infiltração","Fluxo localizado","Água acumulada","Não avaliada"])}
     ${select("tipoDescontinuidade","Estruturas / descontinuidades",["Fraturas","Juntas","Falhas","Acamamento","Foliação / xistosidade","Múltiplas famílias","Não mapeadas"])}
     ${field("rqdObservado","RQD observado (%)","number")}
     ${field("ucsObservada","Resistência à compressão uniaxial (MPa)","number")}
     ${field("espacamentoDescontinuidades","Espaçamento observado (m)","number")}
     ${field("persistenciaDescontinuidades","Persistência observada (m)","number")}
     ${field("aberturaDescontinuidades","Abertura observada (mm)","number")}
     ${field("mergulhoDescontinuidades","Mergulho (°)","number")}
     ${field("direcaoMergulho","Direção do mergulho (°)","number")}
     ${select("preenchimentoDescontinuidades","Preenchimento das descontinuidades",["Sem preenchimento observado","Argiloso","Material granular","Mineralizado","Alterado","Não avaliado"])}
     ${select("metodoCaracterizacao","Método de caracterização",["Mapeamento geológico de frente","Mapeamento geomecânico","Sondagem / testemunho","Ensaio laboratorial","Relatório técnico de terceiro","Levantamento estrutural","Outro — descrever na fonte"])}
     ${field("dataCaracterizacao","Data da caracterização","date")}
     ${area("fonteCaracterizacao","Fonte / identificação do documento","Ex.: relatório, boletim de sondagem, ensaio laboratorial, croqui de mapeamento e responsável pela coleta.")}
    </div><div id="ei-geomech-preview" class="ei-library-status" aria-live="polite">Sem dados geomecânicos complementares registrados.</div></details>
    <details class="ei-panel ei-collapsible" ${nivel==="avancado"?"open":""}><summary><h2>Fragmentação observada — dados medidos</h2></summary><p>Registre somente resultados obtidos em campo, peneiramento ou análise de imagem. Não são previsões do sistema. Informe os percentis D10, D50 e D80 em milímetros quando houver medição representativa.</p><div class="ei-form-grid">
     ${select("metodoMedicaoFragmentacao","Método de medição",["Peneiramento","Análise de imagem","Relatório granulométrico de terceiro","Estimativa visual — não quantitativa"])}
     ${field("dataMedicaoFragmentacao","Data da medição","date")}
     ${field("amostrasFragmentacao","Número de amostras / imagens","number")}
     ${field("d10Observado","D10 observado (mm)","number")}
     ${field("d50Observado","D50 observado (mm)","number")}
     ${field("d80Observado","D80 observado (mm)","number")}
     ${field("percentualFinosObservado","Finos observados (%)","number")}
     ${field("percentualMatacoesObservado","Matacões observados (%)","number")}
     ${area("fonteMedicaoFragmentacao","Fonte, escala, peneiras ou software utilizado","Identifique relatório, escala de imagem, abertura das peneiras, método de amostragem e limitações.")}
    </div><div id="ei-fragmentation-preview" class="ei-library-status" aria-live="polite">Sem medição granulométrica registrada.</div></details>
    <details class="ei-panel ei-collapsible" ${nivel==="avancado"?"open":""}><summary><h2>Comparação com cenário alternativo</h2></summary><p>Preencha somente valores de uma alternativa já estudada ou orçada. Os valores do cenário atual são consultados no módulo Gestão de Custos, sem novo lançamento nesta tela.</p><div class="ei-form-grid">
     ${field("cenarioNome","Identificação do cenário alternativo")}${COST_CATEGORIES.map(([key,label])=>field(alternativeKey(key),label+" — alternativa (R$)","number")).join("")}${field("altProducao","Toneladas correspondentes (t)","number")}
     <label class="ei-field ei-wide"><span>A alternativa usa a mesma abrangência, período, moeda, unidade de massa e critério contábil do lançamento atual?</span><select name="altBaseEquivalente"><option value="">Não conferido</option><option value="confirmada">Sim — base conferida</option><option value="diferente">Não — base diferente</option></select></label>
     <p class="ei-wide">Preencha todas as categorias; informe 0 apenas quando o custo for efetivamente zero. Dados ausentes permanecem pendentes.</p>
    </div><div id="ei-cost-preview" class="ei-result-grid"></div><div id="ei-scenario-preview" class="ei-result-grid"></div><div id="ei-cost-basis" class="ei-library-status" aria-live="polite"></div></details>
    <details class="ei-panel ei-collapsible" ${nivel==="avancado"?"open":""}><summary><h2>Registros técnicos comparados</h2></summary><p>Selecione análises já cadastradas da bancada em operação. Os valores são históricos, não constituem recomendação nem comparação de segurança. Custos incompletos não são exibidos como custo total.</p><div class="ei-form-grid">
     ${[1,2,3].map(i=>`<label class="ei-field"><span>Registro ${i}</span><select name="comparacaoRegistro${i}"><option value="">Não selecionar</option>${analisesRegistradas.map(r=>`<option value="${esc(r.id)}">${esc([r.bench,r.label,r.date].filter(Boolean).join(" · "))}</option>`).join("")}</select></label>`).join("")}
    </div><div id="ei-comparacao-registros" aria-live="polite"></div></details>
    <details class="ei-panel ei-collapsible" ${nivel==="avancado"?"open":""}><summary><h2>Evidência fotográfica de fragmentação</h2></summary><p>Vincule uma fotografia analisada no projeto. Os percentis aparentes não substituem os percentis mássicos do formulário; não há combinação automática de fotografias.</p><label class="ei-field"><span>Análise registrada</span><select name="evidenciaFragmentacao"><option value="">Sem vínculo</option>${evidenciasFragmentacao.map(r=>`<option value="${esc(r.key)}">${esc([r.bench,r.date,r.imageName||"Foto "+(r.photoIndex+1)].join(" · "))}</option>`).join("")}</select></label><div id="ei-evidencia-fragmentacao" aria-live="polite"></div></details>
    <details class="ei-panel ei-collapsible" ${nivel==="avancado"?"open":""}><summary><h2>Memória técnica e referências</h2></summary><p>Documente os critérios e as fontes que sustentam a avaliação.</p><div class="ei-form-grid">
     ${select("modelos","Biblioteca de modelos",["Langefors–Kihlström","Ash","Kuz-Ram","Avaliação geomecânica complementar","Comparação de modelos"])}${select("fonteDados","Origem predominante dos dados",["Medições de campo","Mapeamento geológico","Sondagens / testemunhos","Histórico operacional","Dados do cliente","Múltiplas fontes"])}${select("confianca","Qualidade dos dados",["Alta — medidos e rastreáveis","Média — parcialmente estimados","Baixa — preliminares","Ainda não avaliada"])}${area("referencias","Referências, normas e documentos aplicáveis","Informe norma, edição, documento técnico e critérios internos utilizados.")}${area("premissas","Premissas, limitações e incertezas","Registre hipóteses e informações que precisam ser verificadas.")}
    </div></details>
    <div class="ei-hidden" aria-hidden="true">${["projeto","bancada","litologia","maciço","alteracao","agua","estrutura","dureza","descricao","altura","extensao","largura","orientacaoFace","condicaoFace","condicaoCrista","profundidade","diametro","equipamento","descontinuidades","faceLivre","fragmentacao","toneladas","matacoes","finos","uniformidade","origemHistorico","historico","custoPerfuracao","custoBits","custoInsumos","custoCarregamento","custoTransporte","custoBritagem","custoRetrabalho","outrosCustos","producaoCusto","premissasCustos"].map(name=>`<input type="hidden" name="${name}">`).join("")}</div>
    <details class="ei-panel ei-collapsible" id="ei-readiness-panel" ${nivel==="avancado"?"open":""}><summary><h2>Diagnóstico de qualidade dos dados</h2></summary><p>Esta verificação acompanha o preenchimento e diferencia campos ausentes, unidades não informadas e dados que ainda precisam de origem documental. A prontidão não é aprovação de projeto.</p><div id="ei-readiness-summary" class="ei-result-grid" aria-live="polite"></div><div id="ei-readiness-items" class="ei-quality-list"></div><h2 style="margin-top:20px">Estado dos modelos técnicos</h2><p>Os modelos abaixo estão catalogados, mas não executam cálculos nesta versão. Serão habilitados individualmente somente após implementação documentada, testes independentes e validação técnica.</p><div id="ei-model-status" class="ei-model-status"></div></details>
    <div id="ei-validation-errors" aria-live="assertive"></div><div class="ei-actions ei-no-print"><button class="ei-btn" type="submit">Gerar análise e relatório</button><button class="ei-btn secondary" type="reset">Limpar formulário</button></div>
    <div class="ei-actions ei-no-print" id="ei-draft-actions"><button class="ei-btn secondary" type="button" id="ei-draft-save">${commercial?"Salvar rascunho na nuvem":"Salvar rascunho neste aparelho"}</button><button class="ei-btn secondary" type="button" id="ei-draft-restore">Retomar rascunho</button><button class="ei-btn secondary" type="button" id="ei-draft-delete">Descartar rascunho</button></div><p class="ei-library-status" id="ei-draft-status" role="status"></p>
   </form>
   <section id="ei-output" class="ei-panel ei-hidden"></section>
   <section class="ei-panel ei-no-print"><h2>Histórico de análises</h2><p>Registros salvos neste ambiente.</p><div id="ei-history"></div></section>
   <section class="ei-panel ei-no-print"><h2>Emitir relatório de Engenharia Inteligente</h2><p>Imprima a análise atual gerada ou o histórico salvo deste módulo.</p><div class="ei-actions"><button type="button" class="ei-btn" id="ei-print-current" disabled>Gerar PDF da análise atual</button><button type="button" class="ei-btn secondary" id="ei-print-history">Gerar PDF das análises salvas</button></div><p id="ei-print-status" role="status"></p></section>
   <div class="ei-notice"><strong>Limite de utilização desta versão:</strong> este módulo organiza dados, verifica sua completude e calcula indicadores descritivos e econômicos. Ainda não executa nem valida dimensionamento de malha, escolha operacional de bit, carga ou sequência de iniciação. Qualquer alternativa de projeto deverá ser elaborada e aprovada pelo responsável técnico, com base em dados suficientes, normas aplicáveis e avaliação de risco.</div>
  </section>`;
  app.querySelector("#ei-back").onclick=voltar;
  app.querySelector("#ei-link-shortcut").onclick=()=>{const panel=app.querySelector("#ei-linked-panel");panel.open=true;panel.scrollIntoView({behavior:"smooth",block:"start"});};
  app.querySelectorAll("[data-level]").forEach(b=>b.onclick=()=>{nivel=b.dataset.level;render();});
  app.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>{modo=b.dataset.mode;render();});
  const form=app.querySelector("#ei-form");
  const draftStatus=app.querySelector("#ei-draft-status");
  const saveDraftButton=app.querySelector("#ei-draft-save"),restoreDraftButton=app.querySelector("#ei-draft-restore"),deleteDraftButton=app.querySelector("#ei-draft-delete");
  const renderDraftStatus=()=>{
   if(!draftStatus?.isConnected)return;
   saveDraftButton.disabled=draftBusy||typeof salvarRascunho!=="function";
   restoreDraftButton.disabled=draftBusy||!savedDraft;
   deleteDraftButton.disabled=draftBusy||!savedDraft||typeof excluirRascunho!=="function";
   const info=savedDraft?(commercial?"Rascunho na nuvem de ":"Rascunho local de ")+new Date(savedDraft.savedAt).toLocaleString("pt-BR")+". Não é uma análise emitida. Vínculos de origem e evidências devem ser selecionados novamente.":commercial?"Nenhum rascunho na nuvem neste projeto.":"Nenhum rascunho local neste projeto.";
   draftStatus.textContent=draftMessage?draftMessage+" "+info:info;
  };
  saveDraftButton.onclick=async()=>{
   if(draftBusy)return;
   const fields=collectEditableDraftFields(form);
   delete fields.altBaseEquivalente;
   const activeMappings=Object.fromEntries(Object.entries(mapasFontes).filter(([tipo])=>indicesFontes[tipo]!==undefined&&indicesFontes[tipo]!==""));
   for(const name of linkedFieldNames(activeMappings))delete fields[name];
   const draft=createEngineeringDraft({level:nivel,mode:modo,fields});
   if(!Object.keys(draft.fields).length){draftMessage="Preencha pelo menos um campo editável.";renderDraftStatus();return;}
   draftBusy=true;draftMessage=commercial?"Confirmando gravação na nuvem…":"Confirmando gravação local…";renderDraftStatus();
   try{await salvarRascunho(draft);savedDraft=draft;draftMessage=commercial?"Rascunho salvo na nuvem.":"Rascunho salvo neste aparelho.";}
   catch(error){draftMessage="Não foi possível salvar o rascunho: "+error.message;}
   finally{draftBusy=false;refreshDraftUi?.();}
  };
  restoreDraftButton.onclick=()=>{
   if(!savedDraft||draftBusy)return;
   if(Object.keys(collectEditableDraftFields(form)).some(key=>String(form.elements.namedItem(key)?.value||"").trim())&&!window.confirm("Substituir o preenchimento atual pelo rascunho salvo?"))return;
   for(const tipo of Object.keys(indicesFontes)){delete indicesFontes[tipo];delete fontesSelecionadas[tipo];}
   nivel=savedDraft.level;modo=savedDraft.mode;draftData={...savedDraft.fields,altBaseEquivalente:""};ultimoRelatorio=null;
   draftMessage="Rascunho retomado. Confira os dados e restabeleça os vínculos antes de emitir.";render(false);
  };
  deleteDraftButton.onclick=async()=>{
   if(!savedDraft||draftBusy||!window.confirm(commercial?"Arquivar somente seu rascunho na nuvem? Análises emitidas não serão alteradas.":"Descartar somente o rascunho local? Análises emitidas não serão alteradas."))return;
   draftBusy=true;renderDraftStatus();
   try{await excluirRascunho();savedDraft=null;draftMessage=commercial?"Rascunho arquivado.":"Rascunho local descartado.";}
   catch(error){draftMessage="Não foi possível descartar o rascunho: "+error.message;}
   finally{draftBusy=false;refreshDraftUi?.();}
  };
  refreshDraftUi=renderDraftStatus;renderDraftStatus();
  app.querySelector("#ei-history-shortcut")?.addEventListener("click",()=>app.querySelector("#ei-history")?.scrollIntoView({behavior:"smooth",block:"center"}));
  // A seção não precisa estar aberta para seus valores integrarem o formulário.
  // Se a validação nativa encontrar um campo inválido, revele-o antes do foco.
  form.addEventListener("invalid",event=>{const panel=event.target.closest("details.ei-collapsible");if(panel)panel.open=true;},true);
  const reuse=app.querySelector("#ei-reuse");
  reuse?.addEventListener("change",()=>{
    const item=reuse.value===""?null:historico[Number(reuse.value)];
    if(reuse.value!==""&&!item)return;
    if(!confirm(item?"Carregar uma nova análise com os campos próprios deste registro? Os vínculos de fontes e a revisão anterior não serão reaproveitados.":"Começar um novo cadastro e limpar os campos atuais?")){reuse.value="";return;}
    for(const type of Object.keys(indicesFontes)){delete indicesFontes[type];delete fontesSelecionadas[type];}
    draftData=prepareReuseDraft(item,["altBaseEquivalente",...linkedFieldNames(mapasFontes),...Array.from(form.querySelectorAll('input[type="hidden"][name]'),control=>control.name)]);
    if(item?.nivel==="simplificado"||item?.nivel==="avancado")nivel=item.nivel;
    if(item?.modo==="embocamento"||item?.modo==="bancada")modo=item.modo;
    ultimoRelatorio=null;render(false);
    const status=app.querySelector("#ei-source-status");
    if(status)status.textContent=item?"Campos próprios recuperados. Selecione as fontes e evidências desta nova análise.":"Novo cadastro iniciado.";
   });
  const sourceStatus=app.querySelector("#ei-source-status");
   const sourceSummary=app.querySelector("#ei-source-summary");
   const atualizarResumoFontes=()=>{if(!sourceSummary)return;const labels={bancada:"Bancada",perfuracao:"Perfuração",qualidade:"Controle de Qualidade",posDetonacao:"Pós-Detonação",custos:"Gestão de Custos",sismografia:"Sismografia"};sourceSummary.innerHTML=Object.entries(fontesSelecionadas).map(([tipo,ref])=>{const item=fontesOperacionais[tipo][Number(app.querySelector("#ei-source-"+tipo)?.value)];if(!item)return "";const campos=Object.entries(item).filter(([key,value])=>!key.startsWith("_")&&["string","number","boolean"].includes(typeof value)&&String(value).trim()!==""&&!["fotos"].includes(key));return `<div class="ei-metric"><small>${esc(labels[tipo])}</small><strong>${esc(item.codigo||item.bancada||item.frente||"Sem identificação")}</strong><small>${esc(item.data||item.dataInspecao||item.dataAnalise||"Data não informada")} · ${campos.length} campos registrados · ${esc(ref.id||"Sem ID")}</small></div>`;}).join("")||"";};
  const textoEvidencias=(item,campos)=>campos.filter(([rotulo,chave])=>item[chave]!==undefined&&item[chave]!==null&&String(item[chave]).trim()!=="").map(([rotulo,chave])=>rotulo+": "+item[chave]).join(" · ");
  const mapasFontes={
   bancada:{bancada:item=>item.codigo||item.bancada||item.frente,projeto:"projeto",litologia:"material",maciço:"resistencia",alteracao:"grauAlteracao",agua:"agua",altura:"altura",extensao:"extensao",largura:"largura",condicaoFace:"condicaoFace",estrutura:item=>[item.fraturas,item.falhas].filter(Boolean).join(" · "),descricao:item=>[item.descricaoMaterial,item.orientacaoFraturas,item.detalheTrincas,item.detalheFalhas,item.observacoes].filter(Boolean).join(" · ")},
   perfuracao:{bancada:"bancada",equipamento:"equipamento",diametro:"diametro",profundidade:"profundidade"},
   qualidade:{bancada:"bancada",historico:item=>isQualityInspection(item)?[item.resumoInspecao,item.observacoes,item.naoConformidade,item.acaoCorretiva].filter(Boolean).join(" · "):textoEvidencias(item,[["Profundidade planejada (m)","profundidadePlanejada"],["Profundidade medida (m)","profundidadeExecutada"],["Quantidade planejada","quantidadePlanejada"],["Quantidade executada","quantidadeExecutada"],["Afastamento planejado (m)","afastamentoPlanejado"],["Espaçamento planejado (m)","espacamentoPlanejado"],["Inclinação planejada (°)","inclinacaoPlanejada"],["Inclinação medida (°)","inclinacaoExecutada"],["Azimute planejado (°)","azimutePlanejado"],["Azimute medido (°)","azimuteExecutado"],["Conformidade","conformidade"],["Desvios","naoConformidade"],["Ação corretiva","acaoCorretiva"]])},
   posDetonacao:{bancada:"bancada",litologia:"litologia",fragmentacao:item=>observationValue(item,"fragmentacao"),historico:item=>isPostInspection(item)?postObservationSummary(item):textoEvidencias(item,[["Distribuição granulométrica / matacões","distribuicao"],["Deslocamento da pilha","deslocamento"],["Condição do piso","piso"],["Backbreak","backbreak"],["Projeção","projecao"],["Ocorrências","ocorrencia"],["Observações","observacoes"],["Conclusão","conclusao"]])},
   custos:{bancada:"bancada",custoPerfuracao:"custoPerfuracao",custoInsumos:item=>{const values=[item.custoExplosivos,item.custoAcessorios,item.custoEquipamentos];return values.every(value=>value!=null&&String(value).trim()!==""&&Number.isFinite(Number(value))&&Number(value)>=0)?values.reduce((total,value)=>total+Number(value),0):"";},custoCarregamento:"custoCarregamento",custoTransporte:"custoTransporte",outrosCustos:"outrosCustos",producaoCusto:"producaoToneladas",toneladas:"producaoToneladas",premissasCustos:"criterioApuracao"},
   sismografia:{bancada:"bancada",historico:item=>textoEvidencias(item,[["PPV (mm/s)","ppv"],["Frequência (Hz)","frequencia"],["Distância (m)","distancia"],["Sismógrafo","sismografo"],["Número de série","numeroSerie"],["Certificado de calibração","certificadoCalibracao"],["Ponto de monitoramento","pontoMonitoramento"],["Critério de referência","criterioReferencia"],["Resultado","resultado"],["Observações","observacoes"]])}
  };
  const selectedRecords=()=>Object.fromEntries(Object.entries(indicesFontes).map(([type,index])=>[type,fontesOperacionais[type]?.[Number(index)]]).filter(([,value])=>value));
  const atualizarCamposVinculados=()=>{
    const values=composeLinkedFields(mapasFontes,fontesOperacionais,indicesFontes);
    const selected=selectedRecords();
    // Preserve the primary characterization and all source observations, not just the last linked module.
    const primary=selected.bancada;
    if(primary?.material)values.litologia=primary.material;
    if(primary?.codigo||primary?.bancada||primary?.frente)values.bancada=primary.codigo||primary.bancada||primary.frente;
    const history=Object.entries(selected).filter(([type])=>mapasFontes[type]?.historico).map(([type,item])=>{const detail=mapasFontes[type].historico(item);return detail?nomesModulosFonte[type]+": "+detail:"";}).filter(Boolean);
    values.historico=history.join(" | ");
    for(const [name,value] of Object.entries(values)){
      const control=form.elements.namedItem(name);
      if(control)control.value=value;
    }
  };
  const nomesModulosFonte={bancada:"Bancadas",perfuracao:"Perfuração",qualidade:"Controle de Qualidade da Perfuração",posDetonacao:"Pós-Detonação",custos:"Gestão de Custos",sismografia:"Sismografia"};
  const dadosFonteSelecionada=(tipo)=>{
   const selected=app.querySelector("#ei-source-"+tipo)?.value;
   if(selected===undefined||selected==="")return null;
   const item=fontesOperacionais[tipo][Number(selected)];
   if(!item)return null;
   const {fotos,...dados}=item;
   return {modulo:nomesModulosFonte[tipo],registroId:item._id||null,identificacao:labelFonte(item,tipo),dados:{...dados}};
  };
  const montarIntegracaoDados=()=>{
   const perfuracao=dadosFonteSelecionada("perfuracao");
   const qualidade=dadosFonteSelecionada("qualidade");
   const sismografia=dadosFonteSelecionada("sismografia");
   return {
    bancada:dadosFonteSelecionada("bancada"),
    custos:dadosFonteSelecionada("custos"),
    posDetonacao:dadosFonteSelecionada("posDetonacao"),
    perfuracao:perfuracao?{...perfuracao,validacao:validateDrillingRecord(perfuracao.dados)}:null,
    controleQualidade:qualidade?{...qualidade,validacao:validateDrillingRecord(qualidade.dados),metricas:isQualityInspection(qualidade.dados)?qualityMetrics(qualidade.dados):null}:null,
    sismografia:sismografia?{...sismografia,validacao:validateVibrationMeasurement(sismografia.dados)}:null,
    historicoSismografia:summarizeVibrationHistory(fontesOperacionais.sismografia),
    historicoPosDetonacao:summarizeBlastOutcomeHistory(fontesOperacionais.posDetonacao),
     historicoEconomico:summarizeEconomicHistory(fontesOperacionais.custos),
     historicoEventos:summarizeOperationalEventHistory({postDetonation:fontesOperacionais.posDetonacao,drilling:fontesOperacionais.perfuracao,drillingQuality:fontesOperacionais.qualidade,vibration:fontesOperacionais.sismografia,costs:fontesOperacionais.custos}),
      historicoGeologico:summarizeGeologicalHistory(fontesOperacionais.bancada)
   };
  };
  for(const tipo of Object.keys(mapasFontes)){
   const control=app.querySelector("#ei-source-"+tipo);
   if(control&&indicesFontes[tipo]!==undefined)control.value=indicesFontes[tipo];
   control?.addEventListener("change",()=>{
    const index=control.value;
    if(tipo==="custos")form.elements.namedItem("altBaseEquivalente").value="";
    if(index===""){delete indicesFontes[tipo];delete fontesSelecionadas[tipo];atualizarCamposVinculados();draftData=Object.fromEntries(new FormData(form).entries());if(sourceStatus)sourceStatus.textContent="Vínculo removido e dados derivados atualizados conforme as fontes restantes.";atualizarResumoFontes();updateCosts();return;}
    const item=fontesOperacionais[tipo][Number(index)];if(!item)return;
    indicesFontes[tipo]=index;
    fontesSelecionadas[tipo]={id:item._id||null,modulo:nomesModulosFonte[tipo],identificacao:labelFonte(item,tipo)};
    atualizarCamposVinculados();
     atualizarResumoFontes();
    draftData=Object.fromEntries(new FormData(form).entries());
    if(sourceStatus)sourceStatus.textContent="Dados de "+labelFonte(item,tipo)+" vinculados a "+nomesModulosFonte[tipo]+". Os parâmetros planejados, medidos e executados permanecem identificados separadamente nas evidências.";
    updateCosts();
   });
  }
  atualizarResumoFontes();
  const libraryStatus=app.querySelector("#ei-library-status");
  const profileFieldLabels={litologia:"Tipo de rocha",maciço:"Condição predominante do maciço",alteracao:"Grau de alteração",agua:"Condição de água",estrutura:"Estruturas geológicas observadas",dureza:"Dureza estimada / classificada",descricao:"Descrição geológica e observações de campo",altura:"Altura da bancada (m)",extensao:"Extensão da frente (m)",largura:"Largura / profundidade da praça (m)",orientacaoFace:"Orientação predominante da face",condicaoFace:"Condição da face",condicaoCrista:"Condição da crista",faceLivre:"Condição da face livre",profundidade:"Profundidade média dos furos (m)",diametro:"Diâmetro de perfuração existente",malhaAtual:"Malha atual (descrição)",equipamento:"Perfuratriz / equipamento",bitAtual:"Bit atual — fabricante e modelo",metodoFuracao:"Método de perfuração",condicaoFuracao:"Condição da furação",vidaBit:"Vida útil observada do bit (m ou furos)",descontinuidades:"Descontinuidades / orientação / espaçamento",numeroFogos:"Quantidade de desmontes anteriores comparáveis",toneladas:"Produção / massa de referência (t)",matacoes:"Ocorrência de matacões / retrabalho",finos:"Ocorrência de finos excessivos",uniformidade:"Avaliação da uniformidade",origemHistorico:"Origem dos dados históricos",historico:"Histórico de resultados, medições e evidências",custoPerfuracao:"Custo de perfuração (R$)",custoBits:"Custo de bits / ferramentas (R$)",custoInsumos:"Outros custos diretos de desmonte (R$)",custoCarregamento:"Carregamento (R$)",custoTransporte:"Transporte (R$)",custoBritagem:"Britagem / processamento (R$)",custoRetrabalho:"Matacões / retrabalho (R$)",outrosCustos:"Outros custos (R$)",producaoCusto:"Toneladas correspondentes aos custos (t)",metaVariacao:"Limite de variação de custo desejado (%)",premissasCustos:"Premissas econômicas",objetivo:"Objetivo principal"};
  const profileNumericFields=new Set(["altura","extensao","largura","profundidade","vidaBit","numeroFogos","toneladas","custoPerfuracao","custoBits","custoInsumos","custoCarregamento","custoTransporte","custoBritagem","custoRetrabalho","outrosCustos","producaoCusto","metaVariacao"]);
  const profileLongFields=new Set(["descricao","historico","premissasCustos"]);
   const profileDropdowns={
    "litologia":["litologia",GEOLOGY.rock],"maciço":["condicao_macico",GEOLOGY.mass],"alteracao":["alteracao",GEOLOGY.alteration],"agua":["agua",GEOLOGY.water],"estrutura":["estrutura",GEOLOGY.structure],"dureza":["dureza",GEOLOGY.hardness],"objetivo":["objetivo",["Melhorar uniformidade da fragmentação","Reduzir custo global","Reduzir matacões","Reduzir finos excessivos","Aumentar produtividade","Avaliação inicial do embocamento","Outro"]],
    orientacaoFace:["orientacao_face",GEOMETRY.orientation],condicaoFace:["condicao_face",GEOMETRY.face],condicaoCrista:["condicao_crista",GEOMETRY.crest],faceLivre:["face_livre",GEOMETRY.freeFace],
    diametro:["diametro",DRILLING.diameter],equipamento:["equipamento",["Epiroc","Sandvik","Furukawa","Atlas Copco","Cat","Outro / informar"]],bitAtual:["bit",["Epiroc","Sandvik","Mincon","Rockmore","Outro / informar"]],metodoFuracao:["metodo_furacao",DRILLING.method],condicaoFuracao:["condicao_furacao",DRILLING.condition],
    matacoes:["matacoes",HISTORY.boulders],finos:["finos",HISTORY.fines],uniformidade:["uniformidade",HISTORY.uniformity],origemHistorico:["origem_historico",["Relatórios pós-detonação","Medições de campo","Fotografias / imagens","Dados de britagem","Dados de produção","Relatos operacionais","Múltiplas fontes","Sem histórico disponível"]]
   };
  const profileEditor=app.querySelector("#ei-profile-fields");
  const renderProfileFields=(category,values={})=>{
   const definition=PROFILE_FIELDS[category];if(!profileEditor||!definition)return;
   profileEditor.innerHTML='<div class="ei-wide"><strong style="color:#f2c400;font-size:12px">Campos do perfil — '+esc(definition.label)+'</strong><p style="color:#9eabb2;font-size:11px;margin:5px 0 0">Preencha aqui os dados que deseja guardar. Não é necessário preencher o formulário principal.</p></div>'+definition.fields.map(name=>{
    const label=profileFieldLabels[name]||name,value=values[name]??"";
    if(profileLongFields.has(name))return '<label class="ei-field ei-wide"><span>'+esc(label)+'</span><textarea name="'+esc(name)+'" rows="3" placeholder="Informe '+esc(label.toLowerCase())+'...">'+esc(value)+'</textarea></label>';
     const dropdown=profileDropdowns[name];if(dropdown){const options=opts(dropdown[0],dropdown[1]);return '<label class="ei-field"><span>'+esc(label)+'</span><select name="'+esc(name)+'"><option value="">Selecione uma opção...</option>'+options.map(option=>'<option value="'+esc(option)+'" '+(String(value)===String(option)?'selected':'')+' >'+esc(option)+'</option>').join("")+'</select></label>';}
    return '<label class="ei-field"><span>'+esc(label)+'</span><input name="'+esc(name)+'" '+(profileNumericFields.has(name)?'type="number" step="any" inputmode="decimal"':'type="text"')+' value="'+esc(value)+'" placeholder="Informe '+esc(label.toLowerCase())+'..."></label>';
   }).join("");
  };
  renderProfileFields(app.querySelector("#ei-profile-category").value);
  app.querySelector("#ei-profile-category").addEventListener("change",event=>renderProfileFields(event.target.value));
  app.querySelector("#ei-profile-load").addEventListener("change",event=>{
   const selected=itensBiblioteca().find(item=>String(item.id)===String(event.target.value));
   if(selected?.entry_type==="profile"){app.querySelector("#ei-profile-category").value=selected.category;app.querySelector("#ei-profile-name").value=selected.name||"";renderProfileFields(selected.category,selected.payload||{});}
  });
  const refreshLibrary=()=>{const list=app.querySelector("#ei-library-items");if(list)list.innerHTML=itensBiblioteca().map(item=>`<div class="ei-library-item"><span><strong>${esc(item.name)}</strong><small>${item.entry_type==="profile"?"Perfil · "+esc(PROFILE_FIELDS[item.category]?.label||item.category)+" · revisão "+(Number(item.revision)||1)+" · "+(Array.isArray(item.revision_history)?item.revision_history.length:0)+" versão(ões) anterior(es)":"Catálogo · "+esc(LIBRARY_CATEGORIES[item.category]||item.category)} · ${item.project_id?"Projeto atual":"Biblioteca geral"}</small></span>${item.entry_type==="profile"?`<button type="button" class="ei-btn secondary" data-library-history="${esc(item.id)}">Histórico</button>`:""}<button type="button" class="ei-btn secondary" data-library-archive="${esc(item.id)}">Arquivar</button></div>`).join("")||'<p class="app-empty">Sua biblioteca ainda está vazia. Adicione uma opção ou salve um perfil abaixo.</p>';const profileSelect=app.querySelector("#ei-profile-load");if(profileSelect){const selected=profileSelect.value;profileSelect.innerHTML='<option value="">Selecione um perfil salvo...</option>'+itensBiblioteca().filter(item=>item.entry_type==="profile").map(item=>`<option value="${esc(item.id)}">${esc(PROFILE_FIELDS[item.category]?.label||item.category)} · ${esc(item.name)} · rev. ${Number(item.revision)||1}</option>`).join("");if(itensBiblioteca().some(item=>String(item.id)===selected))profileSelect.value=selected;}};
  const persistLibraryItem=async item=>{if(typeof salvarItemBiblioteca!=="function")throw new Error("A gravação da biblioteca não está configurada.");if(commercial){const result=await salvarItemBiblioteca(item);const i=biblioteca.findIndex(existing=>String(existing.id)===String(item.id));if(i>=0)biblioteca[i]={...item};else biblioteca.push(item);return result||{};}const index=biblioteca.findIndex(existing=>String(existing.id)===String(item.id));if(index>=0)biblioteca[index]={...biblioteca[index],...item};else biblioteca.push(item);try{return (await salvarItemBiblioteca(item))||{};}catch(error){return {synced:false,localOnly:true,syncError:String(error?.message||error)};}};
  app.querySelector("#ei-catalog-save").onclick=async()=>{const category=app.querySelector("#ei-catalog-category").value;const name=app.querySelector("#ei-catalog-name").value.trim();if(!name){libraryStatus.textContent="Informe o nome da opção que deseja cadastrar.";return;}try{const item=createLibraryEntry({entryType:"catalog_option",category,name,projectId:escopoAtual(),description:"Opção personalizada cadastrada pelo usuário."});const result=await persistLibraryItem(item);app.querySelector("#ei-catalog-name").value="";const message=result.setupRequired?"Salvo neste aparelho. Para sincronizar entre sessões, execute a migração supabase/engineering-library.sql no Supabase.":result.queued?"Salvo neste aparelho; sincronização será retomada quando houver conexão.":"Opção adicionada à biblioteca.";render();app.querySelector("#ei-library-status").textContent=message;}catch(error){libraryStatus.textContent=error.message;}};
  app.querySelector("#ei-profile-save").onclick=async()=>{const category=app.querySelector("#ei-profile-category").value;const name=app.querySelector("#ei-profile-name").value.trim();try{const payload=profilePayload(Object.fromEntries([...profileEditor.querySelectorAll("[name]")].map(control=>[control.name,control.value])),category);const item=createLibraryEntry({entryType:"profile",category,name,payload,projectId:escopoAtual(),description:PROFILE_FIELDS[category].label});const result=await persistLibraryItem(item);refreshLibrary();app.querySelector("#ei-profile-load").value=item.id;const message=result.setupRequired?"Perfil salvo neste aparelho. Execute a migração SQL para habilitar a sincronização em nuvem.":result.queued?"Perfil salvo localmente; sincronização pendente.":result.localOnly?"Perfil salvo neste aparelho, mas não sincronizado com a nuvem"+(result.syncError?": "+result.syncError:"."):"Perfil salvo e disponível para carregar.";app.querySelector("#ei-library-status").textContent=message;}catch(error){libraryStatus.textContent=error.message;}};
  app.querySelector("#ei-profile-update").onclick=async()=>{const id=app.querySelector("#ei-profile-load").value;const existing=itensBiblioteca().find(item=>String(item.id)===String(id));if(!existing||existing.entry_type!=="profile"){libraryStatus.textContent="Selecione um perfil salvo para atualizar.";return;}const name=app.querySelector("#ei-profile-name").value.trim()||existing.name;if(!confirm("Atualizar o perfil \""+existing.name+"\"? A revisão atual será incrementada e os relatórios já emitidos permanecerão inalterados."))return;try{const payload=profilePayload(Object.fromEntries([...profileEditor.querySelectorAll("[name]")].map(control=>[control.name,control.value])),existing.category);const revised=reviseLibraryProfile(existing,{name,payload,description:PROFILE_FIELDS[existing.category].label});const result=await persistLibraryItem(revised);refreshLibrary();app.querySelector("#ei-profile-load").value=revised.id;const message=result.setupRequired?"Nova revisão salva neste aparelho. A sincronização em nuvem depende da configuração do Supabase.":result.queued?"Nova revisão salva localmente; sincronização pendente.":result.localOnly?"Nova revisão salva neste aparelho, mas não sincronizada com a nuvem"+(result.syncError?": "+result.syncError:"."):"Perfil atualizado para a revisão "+revised.revision+".";app.querySelector("#ei-library-status").textContent=message;}catch(error){libraryStatus.textContent=error.message;}};
  app.querySelector("#ei-profile-apply").onclick=()=>{const id=app.querySelector("#ei-profile-load").value;const item=itensBiblioteca().find(entry=>String(entry.id)===String(id));if(!item){libraryStatus.textContent="Selecione um perfil da biblioteca.";return;}const editablePayload=Object.fromEntries(Object.entries(item.payload||{}).filter(([key])=>{const c=form.elements.namedItem(key);return c&&c.type!=="hidden";}));const applied=applyProfileToForm(form,{...item,payload:editablePayload});draftData=Object.fromEntries(new FormData(form).entries());updateCosts();libraryStatus.textContent=applied.length+" campo(s) editável(is) preenchido(s) pelo perfil. Dados de origem e custos atuais são carregados exclusivamente dos módulos vinculados.";};
  app.querySelector("#ei-library-items").addEventListener("click",async event=>{const historyButton=event.target.closest("[data-library-history]");if(historyButton){const profile=biblioteca.find(entry=>String(entry.id)===historyButton.dataset.libraryHistory);if(!profile)return;const versions=[...(Array.isArray(profile.revision_history)?profile.revision_history:[]),{revision:Number(profile.revision)||1,name:profile.name,description:profile.description,payload:profile.payload,updated_at:profile.updated_at||profile.created_at,captured_at:"Versão atual"}];const summary=versions.map(version=>"REV. "+version.revision+" · "+(version.captured_at==="Versão atual"?"ATUAL":version.captured_at?new Date(version.captured_at).toLocaleString("pt-BR"):"data não registrada")+"\\n"+(version.name||"Sem nome")+"\\n"+Object.entries(version.payload||{}).map(([key,value])=>key+": "+String(value)).join("\\n")).join("\\n\\n--------------------\\n\\n");alert("Histórico do perfil: "+profile.name+"\\n\\n"+summary);return;}const button=event.target.closest("[data-library-archive]");if(!button)return;const item=biblioteca.find(entry=>String(entry.id)===button.dataset.libraryArchive);if(!item)return;if(!confirm("Arquivar este item? Ele deixará de aparecer nas seleções, mas o histórico de análises já emitidas será preservado."))return;button.disabled=true;try{if(commercial&&typeof arquivarItemBiblioteca!=="function")throw Error("Sem permissão de arquivamento.");if(typeof arquivarItemBiblioteca==="function")await arquivarItemBiblioteca(item);item.is_active=false;item.updated_at=new Date().toISOString();refreshLibrary();libraryStatus.textContent="Item arquivado. Análises antigas não foram alteradas.";}catch(error){button.disabled=false;libraryStatus.textContent="Não foi possível arquivar: "+error.message;}});
  refreshLibrary();
  for(const [name,value] of Object.entries(draftData)){const control=form.elements.namedItem(name);if(control)control.value=value;}
  atualizarCamposVinculados();
  const costArea=app.querySelector("#ei-cost-preview");
  const basisArea=app.querySelector("#ei-cost-basis");
  const scenarioArea=app.querySelector("#ei-scenario-preview");
  const readinessSummary=app.querySelector("#ei-readiness-summary");
  const readinessItems=app.querySelector("#ei-readiness-items");
  const geomechPreview=app.querySelector("#ei-geomech-preview");
  const updateGeomechanicalPreview=()=>{
   const values=Object.fromEntries(new FormData(form).entries());
   const result=validateGeomechanicalCharacterization(values);
   geomechPreview.textContent=!result.hasCharacterization?"Sem dados geomecânicos complementares registrados.":result.valid?"Dados registrados com método e fonte declarados; valores permanecem observacionais.":result.errors.join(" ");
   return result;
  };
  const fragmentationPreview=app.querySelector("#ei-fragmentation-preview");
  const updateFragmentationPreview=()=>{
   const values=Object.fromEntries(new FormData(form).entries());
   const result=validateFragmentationMeasurement(values);
   if(!result.hasMeasurement){fragmentationPreview.textContent="Sem medição granulométrica registrada.";return result;}
   fragmentationPreview.textContent=result.valid
    ? "Medição registrada. D10/D50/D80 e percentuais serão identificados como observados, não previstos."
    : result.errors.join(" ");
   return result;
  };
  const updateEngineeringReadiness=()=>{
   const data=Object.fromEntries(new FormData(form).entries());
   const linked=Object.keys(fontesSelecionadas);
   const sourceFor=(keys)=>linked.some(type=>keys.includes(type))?"Registro vinculado: "+keys.filter(type=>fontesSelecionadas[type]).map(type=>nomesModulosFonte[type]+" ("+fontesSelecionadas[type].identificacao+")").join(", "):"";
   const fields=[
    {key:"projeto",label:"Projeto / identificação",value:data.projeto||data.bancada,required:true,source:sourceFor(["bancada","perfuracao","qualidade","posDetonacao","custos","sismografia"])},
    {key:"litologia",label:"Litologia",value:data.litologia,required:true,source:sourceFor(selectedRecords().bancada?.material?["bancada"]:["posDetonacao"])},
    {key:"maciço",label:"Condição do maciço",value:data.maciço,required:true,source:sourceFor(["bancada"])},
    {key:"altura",label:"Altura da bancada",value:data.altura,required:true,requiresUnit:true,unit:"m",validate:value=>Number(value)>0,source:sourceFor(["bancada"])},
    {key:"extensao",label:"Extensão da frente",value:data.extensao,required:true,requiresUnit:true,unit:"m",validate:value=>Number(value)>0,source:sourceFor(["bancada"])},
    {key:"largura",label:"Largura da praça",value:data.largura,required:true,requiresUnit:true,unit:"m",validate:value=>Number(value)>0,source:sourceFor(["bancada"])},
    {key:"diametro",label:"Diâmetro de perfuração existente",value:data.diametro,required:modo==="bancada",source:sourceFor(["perfuracao"])},
    {key:"profundidade",label:"Profundidade medida/informada",value:data.profundidade,required:modo==="bancada",requiresUnit:true,unit:"m",validate:value=>Number(value)>0,source:sourceFor(["perfuracao"])},
    {key:"fragmentacao",label:"Resultado pós-detonação",value:data.fragmentacao,required:modo==="bancada",source:sourceFor(["posDetonacao"])},
    {key:"historico",label:"Histórico/evidências",value:data.historico||data.descricao,required:modo==="bancada",source:sourceFor(data.historico?["posDetonacao","qualidade","sismografia"]:["bancada"])},
    {key:"rqdObservado",label:"RQD observado",value:data.rqdObservado,requiresUnit:true,unit:"%",validate:value=>Number(value)>=0&&Number(value)<=100,source:data.fonteCaracterizacao},
    {key:"ucsObservada",label:"UCS observada",value:data.ucsObservada,requiresUnit:true,unit:"MPa",validate:value=>Number(value)>0,source:data.fonteCaracterizacao},
    {key:"espacamentoDescontinuidades",label:"Espaçamento de descontinuidades",value:data.espacamentoDescontinuidades,requiresUnit:true,unit:"m",validate:value=>Number(value)>0,source:data.fonteCaracterizacao},
    {key:"persistenciaDescontinuidades",label:"Persistência de descontinuidades",value:data.persistenciaDescontinuidades,requiresUnit:true,unit:"m",validate:value=>Number(value)>0,source:data.fonteCaracterizacao},
    {key:"aberturaDescontinuidades",label:"Abertura de descontinuidades",value:data.aberturaDescontinuidades,requiresUnit:true,unit:"mm",validate:value=>Number(value)>0,source:data.fonteCaracterizacao},
    {key:"mergulhoDescontinuidades",label:"Mergulho das descontinuidades",value:data.mergulhoDescontinuidades,requiresUnit:true,unit:"graus",validate:value=>Number(value)>=0&&Number(value)<=90,source:data.fonteCaracterizacao},
    {key:"direcaoMergulho",label:"Direção do mergulho",value:data.direcaoMergulho,requiresUnit:true,unit:"graus",validate:value=>Number(value)>=0&&Number(value)<=360,source:data.fonteCaracterizacao},
    {key:"alteracaoRocha",label:"Grau de alteração",value:data.alteracaoRocha,source:data.fonteCaracterizacao},
    {key:"condicaoAguaGeomecanica",label:"Condição de água",value:data.condicaoAguaGeomecanica,source:data.fonteCaracterizacao},
    {key:"tipoDescontinuidade",label:"Estruturas / descontinuidades",value:data.tipoDescontinuidade,source:data.fonteCaracterizacao},
    {key:"metodoCaracterizacao",label:"Método de caracterização",value:data.metodoCaracterizacao,source:data.fonteCaracterizacao},
    {key:"fonteCaracterizacao",label:"Fonte documental da caracterização",value:data.fonteCaracterizacao,source:data.fonteCaracterizacao},
    {key:"objetivo",label:"Objetivo principal",value:data.objetivo,required:true,source:"Informado no formulário"},
    {key:"responsavel",label:"Responsável pela análise",value:data.responsavel,required:true,source:"Informado no formulário"}
   ];
   const selected=selectedRecords();
   const economics=linkedEconomics(selected.custos,data);
   const costsRequired=data.objetivo==="Reduzir custo global";
   const costSource=selected.custos?nomesModulosFonte.custos+" · "+labelFonte(selected.custos,"custos"):"";
   fields.push(
    {key:"custosCompletos",label:"Apuração integral de custos",value:economics.current.total,required:costsRequired,requiresUnit:true,unit:"BRL",source:costSource},
    {key:"massaCustos",label:"Massa correspondente à apuração",value:economics.current.tons,required:costsRequired,requiresUnit:true,unit:"t",source:costSource},
    {key:"periodoCustos",label:"Período de apuração",value:economics.current.period,required:costsRequired,source:costSource},
    {key:"criterioCustos",label:"Critério de apuração",value:economics.current.criterion,required:costsRequired,source:costSource}
   );
   for(const item of fields){
    const direct=Object.entries(mapasFontes).filter(([type,mapping])=>selected[type]&&Object.hasOwn(mapping,item.key));
    if(direct.length===1){
     const [type,mapping]=direct[0],record=selected[type],origin=mapping[item.key];
     const value=typeof origin==="function"?origin(record):record[origin];
     if(value!=null&&String(value).trim()!==""&&String(item.value)===String(value)){
      item.source=nomesModulosFonte[type]+" · "+labelFonte(record,type);
      item.sourceType="Registro vinculado";item.capturedAt=record.data||record.dataInspecao||record.dataAnalise;item.responsible=record.responsavel;
     }
    }
    if(item.key==="fonteCaracterizacao"||["rqdObservado","ucsObservada","espacamentoDescontinuidades","persistenciaDescontinuidades","aberturaDescontinuidades","mergulhoDescontinuidades","direcaoMergulho","alteracaoRocha","condicaoAguaGeomecanica","tipoDescontinuidade"].includes(item.key)){
      item.method=data.metodoCaracterizacao;item.capturedAt=data.dataCaracterizacao;item.sourceType=data.fonteCaracterizacao?"Fonte documental declarada":null;
    }
   }
   const quality=assessDataQuality([{id:"Análise",fields}]);
   const labels={complete:"Registrado",missing_required:"Obrigatório ausente",missing_optional:"Opcional ausente",missing_unit:"Unidade ausente",invalid:"Valor inválido",source_unverified:"Origem documental pendente"};
   const summaryLabel=quality.readiness==="insuficiente"?"Dados insuficientes":quality.readiness==="revisao_necessaria"?"Revisão necessária":"Pronto para revisão";
   readinessSummary.innerHTML=`<div class="ei-metric"><small>Estado da análise</small><strong>${summaryLabel}</strong></div><div class="ei-metric"><small>Campos obrigatórios</small><strong>${quality.completeRequired}/${quality.required}</strong></div><div class="ei-metric"><small>Pendências bloqueantes</small><strong>${quality.blockingCount}</strong></div>`;
   readinessItems.innerHTML=quality.items.map(item=>`<div class="ei-quality-item"><span><strong>${esc(item.label)}</strong><br><small>${esc(item.section)}</small></span><b class="${item.status==="complete"?"ei-good":"ei-warn"}">${labels[item.status]||item.status}</b></div>`).join("");
   return quality;
  };
  const modelStatus=app.querySelector("#ei-model-status");
  modelStatus.innerHTML=ENGINEERING_MODELS.map(model=>`<div class="ei-model-row"><span><strong>${esc(model.name)}</strong><br><small>${esc(model.domain)}</small></span><b class="ei-warn">Não implementado</b></div>`).join("");
  const registrosComparados=data=>selectRecordedAnalyses(analisesRegistradas,[data.comparacaoRegistro1,data.comparacaoRegistro2,data.comparacaoRegistro3]);
  const evidenciaSelecionada=data=>evidenciasFragmentacao.find(r=>r.key===data.evidenciaFragmentacao)||null;
  const renderComparacao=rows=>rows.length?'<p>Valores individuais em ordem de seleção, sem ranking. Confira período, critérios de apuração e condições de cada registro.</p>'+rows.map(r=>`<div class="ei-quality-item"><div><strong>${esc(r.label)}</strong><br>${esc(r.bench||"Bancada não informada")} · ${esc(r.lithology||"Litologia não informada")}<br><small>ID: ${esc(r.id)} · ${esc(r.date||"Data não informada")}<br>Base de custos: ${esc(r.basis||"Não informada")}</small></div><div>${r.costPerTon===null?"R$/t indisponível":money(r.costPerTon)+"/t"}<br>${r.tons===null?"Massa pendente":number(r.tons)+" t"}</div></div>`).join(""):'<p>Nenhum registro selecionado. Cadastre e salve uma análise em Bancada em Operação com a identificação da malha no projeto atual.</p>';
  const renderEvidencia=r=>r?`<p><strong>${esc(r.bench||"Bancada não identificada")} · ${esc(r.date||"Data não informada")}</strong> · ${esc(r.imageName||"Fotografia")} · ${r.count} fragmentos<br>ID: ${esc(r.recordId)} / foto ${r.photoIndex+1} · versão ${esc(r.engineVersion||"Não informada")}<br>${["P20","P50","P80","P90"].map((p,i)=>p+": "+number(r.percentilesCm[i])+" cm").join(" · ")}<br>${esc(r.basis)} ${esc(r.status)}. Confira se a evidência corresponde à bancada e à data da análise.</p>`:'<p>Nenhuma fotografia vinculada. Salve uma análise de fragmentação no projeto atual para disponibilizá-la aqui.</p>';
  const outputCurrent=()=>snapshotAnalysis(Object.fromEntries(new FormData(form).entries()),indicesFontes,nivel,modo);
  const invalidateReport=()=>{
   if(!ultimoRelatorio||generatedSnapshot===outputCurrent())return;
   ultimoRelatorio=null;generatedSnapshot=null;
   const output=app.querySelector("#ei-output");output.replaceChildren();output.classList.add("ei-hidden");output.classList.remove("ei-report");
   app.querySelector("#ei-print-current").disabled=true;
   app.querySelector("#ei-analysis-status").textContent="Dados alterados. Gere novamente a análise antes de salvar ou emitir o PDF.";
  };
  const econCards=(item,label)=>`<div class="ei-metric"><small>${label} — ${item.complete?"total apurado":"subtotal informado"}</small><strong>${money(item.complete?item.total:item.subtotal)}</strong><small>${item.supplied}/${COST_CATEGORIES.length} categorias</small></div><div class="ei-metric"><small>${label} — custo por tonelada</small><strong>${item.perTon===null?"Não calculável":money(item.perTon)+"/t"}</strong></div><div class="ei-metric"><small>${label} — massa</small><strong>${item.tons===null?"Pendente":number(item.tons)+" t"}</strong></div>`;
  const costDetails=economics=>`<p><strong>Base atual:</strong> ${esc(economics.current.period||"Período pendente")} · ${esc(economics.current.criterion||"Critério pendente")}.</p><p>${economics.comparable?"Bases declaradas equivalentes; comparação exclusivamente contábil.":economics.reasons.map(esc).join(" ")}</p>`;
  const renderIntegrity=integrity=>[...integrity.errors,...integrity.warnings].map(esc).join(" ");
  const updateCosts=()=>{
   invalidateReport();
   const data=Object.fromEntries(new FormData(form).entries()),selected=selectedRecords();
   app.querySelector("#ei-comparacao-registros").innerHTML=renderComparacao(registrosComparados(data));
   app.querySelector("#ei-evidencia-fragmentacao").innerHTML=renderEvidencia(evidenciaSelecionada(data));
   const quality=updateEngineeringReadiness();
   updateGeomechanicalPreview();updateFragmentationPreview();
   const errors=validateNumericInputs(data);
   const integrity=linkedSourceIntegrity(selected,projectId,evidenciaSelecionada(data));
   const economics=linkedEconomics(selected.custos,data);
   const missing=quality.items.filter(item=>item.required&&item.status!=="complete").map(item=>item.label);
   const live=app.querySelector("#ei-live-summary");
   const inspection=isQualityInspection(selected.qualidade)?qualityMetrics(selected.qualidade):null;
   live.innerHTML=`<strong>${integrity.errors.length?"Vínculos incompatíveis":quality.completeRequired+"/"+quality.required+" campos obrigatórios registrados"}</strong> · ${Object.keys(selected).length}/6 fontes vinculadas.<p>${missing.length?"A conferir: "+missing.map(esc).join(", ")+".":"Dados mínimos registrados; revisão técnica necessária."}</p><p>${renderIntegrity(integrity)}</p><p>${economics.current.perTon===null?"Custo/t indisponível — confira Gestão de Custos.":"Custo/t apurado: "+money(economics.current.perTon)+"/t."}</p>${inspection?"<p>Inspeção vinculada: "+inspection.checkCount+"/"+inspection.checkTotal+" verificações registradas; "+inspection.open+" ocorrência(s) aberta(s). Confira no módulo Qualidade da Perfuração.</p>":""}`;
   if(errors.length){costArea.textContent="Revise os campos numéricos.";scenarioArea.textContent="";basisArea.textContent=errors.join(" ");return;}
   costArea.innerHTML=econCards(economics.current,"Atual");
   scenarioArea.innerHTML=econCards(economics.alternative,"Alternativa")+(economics.comparable?`<div class="ei-metric"><small>Variação por tonelada</small><strong>${money(economics.deltaPerTon)}/t${economics.percentageChange===null?"": " ("+number(economics.percentageChange)+"%)"}</strong></div>`:"");
   basisArea.innerHTML=costDetails(economics);
  };
  form.querySelectorAll("input,select,textarea").forEach(el=>{const refresh=()=>{if((el.name.startsWith("alt")&&el.name!=="altBaseEquivalente")||el.name==="cenarioNome")form.elements.namedItem("altBaseEquivalente").value="";updateCosts();};el.addEventListener("input",refresh);el.addEventListener("change",refresh);});
  form.addEventListener("reset",()=>{for(const tipo of Object.keys(indicesFontes)){delete indicesFontes[tipo];delete fontesSelecionadas[tipo];const control=app.querySelector("#ei-source-"+tipo);if(control)control.value="";}ultimoRelatorio=null;generatedSnapshot=null;app.querySelector("#ei-print-current").disabled=true;app.querySelector("#ei-analysis-status").textContent="";const out=app.querySelector("#ei-output");out?.replaceChildren();out?.classList.add("ei-hidden");out?.classList.remove("ei-report");atualizarResumoFontes();if(sourceStatus)sourceStatus.textContent="Vínculos removidos.";setTimeout(()=>{if(form.isConnected){draftData=Object.fromEntries(new FormData(form).entries());updateCosts();}},0);});
  updateCosts();
  form.onsubmit=async event=>{
   event.preventDefault();
   const data=Object.fromEntries(new FormData(form).entries());
   const selected=selectedRecords();
   const integrity=linkedSourceIntegrity(selected,projectId,evidenciaSelecionada(data));
   const validationErrors=[...validateNumericInputs(data),...integrity.errors];
   if(data.statusRevisao==="Revisado — sem aprovação operacional"&&(!data.revisorTecnico?.trim()||!data.referenciaRevisao?.trim()))validationErrors.push("Para declarar revisão documental, informe revisor e referência da revisão.");
   const validationBox=app.querySelector("#ei-validation-errors");
   if(validationBox){validationBox.innerHTML=validationErrors.length?`<div class="ei-notice" role="alert"><strong>Confira os dados e vínculos:</strong><ul>${validationErrors.map(error=>`<li>${esc(error)}</li>`).join("")}</ul></div>`:"";}
   if(validationErrors.length){validationBox?.scrollIntoView({behavior:"smooth",block:"center"});return;}
   const geomechanicalValidation=validateGeomechanicalCharacterization(data);
   if(!geomechanicalValidation.valid){validationBox.innerHTML=`<div class="ei-notice" role="alert"><strong>Revise a caracterização geomecânica:</strong><ul>${geomechanicalValidation.errors.map(error=>`<li>${esc(error)}</li>`).join("")}</ul></div>`;validationBox.scrollIntoView({behavior:"smooth",block:"center"});return;}
   const fragmentationValidation=validateFragmentationMeasurement(data);
   if(!fragmentationValidation.valid){validationBox.innerHTML=`<div class="ei-notice" role="alert"><strong>Revise a medição de fragmentação:</strong><ul>${fragmentationValidation.errors.map(error=>`<li>${esc(error)}</li>`).join("")}</ul></div>`;validationBox.scrollIntoView({behavior:"smooth",block:"center"});return;}
   const integracaoDados=montarIntegracaoDados();
   const qualityAssessment=updateEngineeringReadiness();
   const auditAssessment=summarizeEngineeringAudit({
    quality:qualityAssessment,
    operationalEvents:integracaoDados.historicoEventos,
    geologicalHistory:integracaoDados.historicoGeologico,
    vibrationHistory:integracaoDados.historicoSismografia,
    blastOutcomeHistory:integracaoDados.historicoPosDetonacao,
    economicHistory:integracaoDados.historicoEconomico
   });
   const economics=linkedEconomics(selected.custos,data);
   const {current,alternative,comparable:comparavel,deltaPerTon:variacaoPorTonelada,percentageChange:variacaoPercentual}=economics;
   const total=current.total,tons=current.tons,altTotal=alternative.total,atualPorTonelada=current.perTon,alternativaPorTonelada=alternative.perTon;
   const dims=["altura","extensao","largura"];
   const missing=dims.filter(id=>!(Number(data[id])>0));
   const completeness=qualityAssessment.items.filter(item=>item.required).map(item=>[item.label,item.status==="complete"]);
   const percent=qualityAssessment.required?Math.round(qualityAssessment.completeRequired/qualityAssessment.required*100):0;
   const documentControl=createDocumentControl(data,new Date().toISOString());
   const report={...data,comparacaoRegistros:registrosComparados(data),evidenciaFragmentacaoVinculada:evidenciaSelecionada(data),_projectId:projectId||null,controleDocumental:documentControl,qualidadeDados:qualityAssessment,validacaoFragmentacao:fragmentationValidation,validacaoGeomecanica:geomechanicalValidation,integracaoDados,fontesRelacionadas:{...fontesSelecionadas},_id:commercial?crypto.randomUUID():"ei-"+Date.now()+"-"+Math.random().toString(36).slice(2),modo,nivel,dataAnalise:documentControl.createdAt,integridadeVinculos:integrity,economiaAuditada:economics,custoSubtotalInformado:current.subtotal,custoTotal:total,custoPorTonelada:atualPorTonelada,custoAlternativo:altTotal,custoAlternativoPorTonelada:alternativaPorTonelada,comparacaoEconomica:comparavel?{atualPorTonelada,alternativaPorTonelada,variacaoPorTonelada,variacaoPercentual,criterio:"Categorias idênticas; base declarada equivalente"}:null,volumeGeometrico:calculateGeometricReference(data),completude:percent,pendencias:qualityAssessment.items.filter(item=>item.required&&item.status!=="complete").map(item=>item.label)};
   ultimoRelatorio=report;generatedSnapshot=outputCurrent();
   app.querySelector("#ei-print-current").disabled=false;app.querySelector("#ei-analysis-status").textContent="Análise atual gerada. Confira, salve ou emita o PDF.";
   const out=app.querySelector("#ei-output");
   out.classList.remove("ei-hidden");out.classList.add("ei-report");
   out.innerHTML=`<div class="app-section-heading"><div><span class="app-eyebrow">RESULTADO DA ANÁLISE</span><h2>Relatório preliminar — ${esc(data.bancada||data.projeto||"Sem identificação")}</h2><p>${modo==="embocamento"?"Embocamento · sem histórico consolidado":"Bancada em operação"} · ${nivel==="avancado"?"Modo avançado":"Modo simplificado"}</p></div><span class="app-status-tag">${percent}% dos campos obrigatórios registrados</span></div>
    <h3>Governança e controle documental</h3>
    <p>Documento v${documentControl.documentVersion} · Revisão ${documentControl.revision} · Identificador: ${esc(report._id)}.</p>
    <p>Responsável pela análise: ${esc(documentControl.responsible||"Não informado")}. Revisor técnico: ${esc(documentControl.reviewer||"Não informado")}. Situação: <strong>${esc(documentControl.reviewStatus)}</strong>.</p>
    <p>Referência da revisão: ${esc(documentControl.reviewReference||"Não informada")}. Registro inicial: ${new Date(documentControl.createdAt).toLocaleString("pt-BR")}.</p>
    <p id="ei-audit-trail">Trilha de auditoria: ${documentControl.auditTrail.map(item=>esc(item.event)+" — "+esc(item.actor||"Não identificado")+" — "+new Date(item.timestamp).toLocaleString("pt-BR")).join("; ")}.</p>
    <p>Este controle não equivale a assinatura digital, validação independente ou autorização operacional.</p>
    <div class="ei-result-grid">${econCards(current,"Atual")}</div>
    <div class="ei-notice"><strong>Diagnóstico:</strong> ${percent===100?"Os campos obrigatórios desta triagem estão registrados; isso não equivale a validação técnica.":"Há dados faltantes ou insuficientes. Complete os itens pendentes antes de considerar qualquer comparação técnica."} ${missing.length?"Geometria incompleta: "+missing.join(", ")+".":""}</div>
    <h3>Verificação de dados</h3><ul>${completeness.map(([label,ok])=>`<li class="${ok?"ei-good":"ei-warn"}">${ok?"✓":"○"} ${label}: ${ok?"informação registrada":"informação pendente / insuficiente"}</li>`).join("")}</ul>
    <h3>Conferência dos vínculos</h3><p>${renderIntegrity(integrity)||"Nenhuma divergência de identificação detectada nos vínculos selecionados; isso não comprova equivalência dos eventos."}</p>${integrity.entries.length?'<ul>'+integrity.entries.map(item=>'<li>'+esc(nomesModulosFonte[item.type]||item.type)+' · '+esc(item.bench||"Bancada não identificada")+' · '+esc(item.date||"Data não informada")+' · ID '+esc(item.id||"não informado")+'</li>').join("")+'</ul>':""}
    ${renderDataProvenance(qualityAssessment)}
    ${renderEngineeringAudit(auditAssessment)}
    <h3>Qualidade e rastreabilidade dos dados</h3><p>Estado: <strong>${qualityAssessment.readiness==="insuficiente"?"Dados insuficientes":qualityAssessment.readiness==="revisao_necessaria"?"Revisão necessária":"Pronto para revisão"}</strong>. Campos obrigatórios registrados: ${qualityAssessment.completeRequired}/${qualityAssessment.required}. Pendências bloqueantes: ${qualityAssessment.blockingCount}. A avaliação verifica preenchimento, unidade e origem declarada; não certifica a veracidade das medições.</p>
    <h3>Indicadores descritivos</h3><ul><li>Litologia: ${esc(data.litologia||"Não informada")}</li><li>Condição do maciço: ${esc(data.maciço||"Não informada")}</li><li>Altura informada: ${esc(data.altura||"—")} m</li><li>Diâmetro existente: ${esc(data.diametro||"—")}</li><li>Malha atual declarada: ${esc(data.malhaAtual||"Não informada")}</li><li>Volume geométrico de referência: ${report.volumeGeometrico?number(report.volumeGeometrico)+" m³ (produto das dimensões informadas; não representa volume efetivamente desmontável)":"Não calculável com os dados informados"}</li></ul>
    <h3>Caracterização geológica e geomecânica observada</h3><p>${geomechanicalValidation.hasCharacterization?"Alteração: "+esc(data.alteracaoRocha||"Não informada")+". Água: "+esc(data.condicaoAguaGeomecanica||"Não informada")+". Estruturas: "+esc(data.tipoDescontinuidade||"Não informadas")+". RQD: "+esc(data.rqdObservado||"—")+"%. UCS: "+esc(data.ucsObservada||"—")+" MPa. Espaçamento: "+esc(data.espacamentoDescontinuidades||"—")+" m. Persistência: "+esc(data.persistenciaDescontinuidades||"—")+" m. Abertura: "+esc(data.aberturaDescontinuidades||"—")+" mm. Mergulho: "+esc(data.mergulhoDescontinuidades||"—")+"°. Direção: "+esc(data.direcaoMergulho||"—")+"°. Preenchimento: "+esc(data.preenchimentoDescontinuidades||"Não informado")+". Método: "+esc(data.metodoCaracterizacao||"Não informado")+". Data: "+esc(data.dataCaracterizacao||"Não informada")+". Fonte: "+esc(data.fonteCaracterizacao||"Não informada")+".":"Nenhuma caracterização geomecânica complementar registrada."} O sistema não calcula RMR, Q, GSI ou outra classificação nesta etapa.</p>
    <h3>Fragmentação observada</h3><p>${fragmentationValidation.hasMeasurement?"Método: "+esc(data.metodoMedicaoFragmentacao||"Não informado")+". D10: "+esc(data.d10Observado||"—")+" mm; D50: "+esc(data.d50Observado||"—")+" mm; D80: "+esc(data.d80Observado||"—")+" mm. Finos: "+esc(data.percentualFinosObservado||"—")+"%; matacões: "+esc(data.percentualMatacoesObservado||"—")+"%. Amostras: "+esc(data.amostrasFragmentacao||"Não informado")+". Fonte: "+esc(data.fonteMedicaoFragmentacao||"Não informada")+".":"Nenhuma medição granulométrica quantitativa registrada."}</p>
    <h3>Integração com perfuração e monitoramento sismográfico</h3>
    <p><strong>Perfuração:</strong> ${integracaoDados.perfuracao?"Registro "+esc(integracaoDados.perfuracao.identificacao)+". Equipamento: "+esc(integracaoDados.perfuracao.dados.equipamento||"Não informado")+". Diâmetro: "+esc(integracaoDados.perfuracao.dados.diametro||"—")+". Profundidade registrada: "+esc(integracaoDados.perfuracao.dados.profundidade||"—")+" m. Quantidade: "+esc(integracaoDados.perfuracao.dados.quantidade||"—")+". Validação: "+(integracaoDados.perfuracao.validacao.valid?"sem inconsistências numéricas detectadas":integracaoDados.perfuracao.validacao.errors.map(esc).join("; "))+".":"Nenhum registro de perfuração vinculado."}</p>
    <p><strong>Controle de qualidade:</strong> ${integracaoDados.controleQualidade?(isQualityInspection(integracaoDados.controleQualidade.dados)?"Inspeção "+esc(integracaoDados.controleQualidade.identificacao)+" · "+esc(integracaoDados.controleQualidade.dados.resumoInspecao||"Registro documental")+". Sem liberação automática.":"Registro "+esc(integracaoDados.controleQualidade.identificacao)+". Profundidade planejada/executada: "+esc(integracaoDados.controleQualidade.dados.profundidadePlanejada||"—")+" / "+esc(integracaoDados.controleQualidade.dados.profundidadeExecutada||"—")+" m. Quantidade planejada/executada: "+esc(integracaoDados.controleQualidade.dados.quantidadePlanejada||"—")+" / "+esc(integracaoDados.controleQualidade.dados.quantidadeExecutada||"—")+". Conformidade declarada: "+esc(integracaoDados.controleQualidade.dados.conformidade||"Não informada")+"."):"Nenhuma inspeção de qualidade vinculada."}</p>
    <p><strong>Sismografia:</strong> ${integracaoDados.sismografia?"Registro "+esc(integracaoDados.sismografia.identificacao)+". PPV: "+esc(integracaoDados.sismografia.dados.ppv||"—")+" mm/s. Frequência: "+esc(integracaoDados.sismografia.dados.frequencia||"—")+" Hz. Distância: "+esc(integracaoDados.sismografia.dados.distancia||"—")+" m. Equipamento: "+esc(integracaoDados.sismografia.dados.sismografo||"Não informado")+". Certificado: "+esc(integracaoDados.sismografia.dados.certificadoCalibracao||"Não informado")+". Critério: "+esc(integracaoDados.sismografia.dados.criterioReferencia||"Não informado")+". "+(integracaoDados.sismografia.validacao.errors.length?"Pendências de consistência: "+integracaoDados.sismografia.validacao.errors.map(esc).join("; "):"Sem inconsistências numéricas detectadas.")+" "+(integracaoDados.sismografia.validacao.warnings.length?"Alertas de rastreabilidade: "+integracaoDados.sismografia.validacao.warnings.map(esc).join("; "):"Metadados essenciais registrados."):"Nenhum monitoramento sismográfico vinculado."}</p>
    <p>Os registros são reproduzidos como dados de origem. A validação verifica consistência e rastreabilidade; não estima vibração, não interpreta conformidade normativa e não recomenda parâmetros operacionais.</p>
    <h4>Série histórica disponível — estatística descritiva</h4>
    <p>Registros disponíveis: ${integracaoDados.historicoSismografia.totalRecords}. Medições completas consideradas: ${integracaoDados.historicoSismografia.measuredRecords}. Excluídas por ausência/inconsistência: ${integracaoDados.historicoSismografia.excludedRecords}.</p>
    <p>PPV (mm/s) — mínimo: ${integracaoDados.historicoSismografia.ppv.min??"—"}; média: ${integracaoDados.historicoSismografia.ppv.average===null?"—":integracaoDados.historicoSismografia.ppv.average.toFixed(2)}; mediana: ${integracaoDados.historicoSismografia.ppv.median===null?"—":integracaoDados.historicoSismografia.ppv.median.toFixed(2)}; máximo: ${integracaoDados.historicoSismografia.ppv.max??"—"}.</p>
    <p>Frequência (Hz): ${integracaoDados.historicoSismografia.frequency.min??"—"} a ${integracaoDados.historicoSismografia.frequency.max??"—"}. Distância sensor-fonte (m): ${integracaoDados.historicoSismografia.distance.min??"—"} a ${integracaoDados.historicoSismografia.distance.max??"—"}.</p>
    <p><strong>Ressalvas:</strong> ${integracaoDados.historicoSismografia.warnings.length?integracaoDados.historicoSismografia.warnings.map(esc).join(" "):"Nenhuma ressalva automática identificada na série."} Os indicadores são descritivos e não permitem, isoladamente, concluir conformidade, causalidade ou equivalência entre desmontes.</p>
    <p>${integracaoDados.controleQualidade?.metricas?"Inspeção estruturada: "+integracaoDados.controleQualidade.metricas.checkCount+"/"+integracaoDados.controleQualidade.metricas.checkTotal+" verificações registradas · "+integracaoDados.controleQualidade.metricas.open+" ocorrência(s) aberta(s) · "+integracaoDados.controleQualidade.metricas.closed+" fechada(s). Cobertura de unidades: "+(integracaoDados.controleQualidade.metricas.coverage===null?"não calculável":number(integracaoDados.controleQualidade.metricas.coverage)+"%")+". Não constitui aprovação operacional.":""}</p>
    <h3>Histórico de resultados pós-detonação — comparação descritiva</h3>
    <p>Registros disponíveis: ${integracaoDados.historicoPosDetonacao.totalRecords}. Com resultados observados: ${integracaoDados.historicoPosDetonacao.recordsWithOutcomes}. Sem resultado registrado: ${integracaoDados.historicoPosDetonacao.excludedRecords}.</p>
    ${integracaoDados.historicoPosDetonacao.groups.length?integracaoDados.historicoPosDetonacao.groups.map(group=>`<div class="ei-quality-item"><strong>${esc(group.bancada)} · ${esc(group.litologia)}</strong><span>${group.records.length} registro(s)</span></div><ul>${group.records.map(record=>`<li>${esc(record.data||"Data não informada")}: ${Object.entries(record.outcomes).map(([key,value])=>esc(key)+": "+esc(value)).join(" · ")}</li>`).join("")}</ul>`).join(""):"<p>Não há grupos com identificação simultânea de bancada e litologia.</p>"}
    <p><strong>Ressalvas:</strong> ${integracaoDados.historicoPosDetonacao.warnings.map(esc).join(" ")}</p>
    <p>Esta seção apenas organiza os registros qualitativos existentes. Não substitui medição granulométrica, não atribui causa aos resultados e não declara qual desmonte foi superior.</p>
         ${renderGeologicalHistory(integracaoDados.historicoGeologico)}
      <h3>Vínculo histórico entre módulos operacionais</h3>
     <p>${integracaoDados.historicoEventos.totalRecords} registros avaliados · ${integracaoDados.historicoEventos.multiModuleGroups.length} evento(s) com mais de um módulo · ${integracaoDados.historicoEventos.repeatedModuleGroups.length} evento(s) com possível repetição · ${integracaoDados.historicoEventos.identityReviewGroups.length} com divergência de litologia · ${integracaoDados.historicoEventos.benchIdentityReviewGroups.length} com variação de grafia da bancada · ${integracaoDados.historicoEventos.unlinkedRecords} sem vínculo por falta de bancada/data.</p>
     ${integracaoDados.historicoEventos.eventGroups.length?'<ul>'+integracaoDados.historicoEventos.eventGroups.map(group=>'<li><strong>'+esc(group.bancada)+' · '+esc(group.date)+'</strong><br>Com registros: '+group.modules.map(module=>esc(module)+' ('+group.moduleCounts[module]+')').join(' · ')+'<br>Rastreabilidade: '+group.records.map(record=>esc(record.module)+' — '+(record.id?'ID '+esc(record.id):'registro #'+(record.index+1))).join(' · ')+'<br>Sem registro associado: '+(group.modulesWithoutRecord.length?group.modulesWithoutRecord.map(esc).join(' · '):'nenhum dos módulos monitorados')+'</li>').join('')+'</ul>':'<p>Nenhum evento possui bancada e data suficientes para agrupamento.</p>'}
     ${integracaoDados.historicoEventos.benchIdentityReviewGroups.length?'<p><strong>Conferir identificação da bancada:</strong> '+integracaoDados.historicoEventos.benchIdentityReviewGroups.map(group=>esc(group.date)+' — '+group.benchLabelVariants.map(esc).join(' / ')).join('; ')+'</p>':''}
     <p><strong>Ressalvas:</strong> ${integracaoDados.historicoEventos.warnings.map(esc).join(' ')}</p>
         <h3>Histórico econômico — Gestão de Custos</h3>
     <p>Registros no projeto: ${integracaoDados.historicoEconomico.totalRecords}. Com categorias de custo completas e produção válida: ${integracaoDados.historicoEconomico.usableRecords}. Incompletos ou inválidos: ${integracaoDados.historicoEconomico.excludedRecords}.</p>
     ${integracaoDados.historicoEconomico.records.length?'<ul>'+integracaoDados.historicoEconomico.records.map(record=>'<li>'+esc(record.bancada||'Bancada não identificada')+' · '+esc(record.date||'Data não informada')+' · '+(record.costPerTon===null?'Custo/t não calculado':money(record.costPerTon)+'/t')+' · '+(record.valid?'custos e produção completos':'pendências: '+esc([...record.missingCostCategories,...record.errors].join('; ')))+'</li>').join('')+'</ul>':'<p>Nenhum lançamento de Gestão de Custos disponível para este projeto.</p>'}
     ${integracaoDados.historicoEconomico.comparableGroups.length?integracaoDados.historicoEconomico.comparableGroups.map(group=>'<div class="ei-quality-item"><strong>Base coincidente · '+esc(group.basis.period)+' · '+esc(group.basis.scope)+'</strong><span>'+group.records.length+' registros</span></div><ul>'+group.records.map(record=>'<li>'+esc(record.bancada||'Bancada não identificada')+': '+money(record.costPerTon)+'/t ('+number(record.tons)+' t)</li>').join('')+'</ul>').join(''):'<p>Não há dois ou mais lançamentos completos com período, projeto e critério de apuração coincidentes.</p>'}
     <p><strong>Ressalvas:</strong> ${integracaoDados.historicoEconomico.warnings.map(esc).join(' ')}</p>
<h3>Apuração e comparação econômica</h3><div class="ei-table-wrap"><table><thead><tr><th>Categoria</th><th>Atual (R$)</th><th>Alternativa (R$)</th></tr></thead><tbody>${current.rows.map((row,i)=>'<tr><td>'+esc(row.label)+'</td><td>'+money(row.value)+'</td><td>'+money(alternative.rows[i].value)+'</td></tr>').join("")}</tbody></table></div>${costDetails(economics)}<p>${comparavel?"Atual: "+money(atualPorTonelada)+"/t; alternativa: "+money(alternativaPorTonelada)+"/t; variação: "+money(variacaoPorTonelada)+"/t"+(variacaoPercentual===null?" (percentual indisponível para base zero)":" ("+number(variacaoPercentual)+"%)")+". Não comprova equivalência técnica.":"Comparação não calculada."}</p><h3>Referências e memória técnica</h3><p>Modelos selecionados: ${esc(data.modelos||"Não selecionados")}. Referências declaradas: ${esc(data.referencias||"Não informadas")}. A aplicabilidade, calibração e validade de cada modelo ainda exigem avaliação técnica específica.</p>
    <h3>Registros técnicos comparados</h3>${renderComparacao(report.comparacaoRegistros)}
    <h3>Evidência fotográfica de fragmentação</h3>${renderEvidencia(report.evidenciaFragmentacaoVinculada)}
    <h3>Conclusão preliminar</h3><p>Este relatório organiza as informações fornecidas e os indicadores calculáveis. Não constitui plano de fogo, não prescreve alteração de malha ou diâmetro de bit e não autoriza execução operacional. As alternativas de engenharia devem ser avaliadas por profissional habilitado, com documentação das premissas, riscos, requisitos legais e aprovação formal.</p>
    <div class="ei-actions ei-no-print"><button type="button" class="ei-btn" id="ei-print">Imprimir / salvar PDF</button><button type="button" class="ei-btn secondary" id="ei-save">Salvar análise</button></div>`;
   if(nivel==="simplificado"){const actions=out.querySelector(".ei-actions");const heading=out.querySelector(".app-section-heading");if(actions&&heading){actions.classList.add("ei-quick-report-actions");heading.after(actions);}}
   if(!commercial||commercial.canWrite)mountEngineeringReview(out,report,historico,commercial);
   out.scrollIntoView({behavior:"smooth",block:"start"});
   out.querySelector("#ei-print").onclick=printCurrentAnalysis;
   out.querySelector("#ei-save").onclick=async buttonEvent=>{
    if(ultimoRelatorio!==report||generatedSnapshot!==outputCurrent()){invalidateReport();return;}
    const button=buttonEvent.currentTarget;button.disabled=true;button.textContent="Salvando...";
    const saveEvent={event:"Registro salvo",actor:documentControl.responsible||"Usuário autenticado",timestamp:new Date().toISOString()};
     documentControl.auditTrail.push(saveEvent);
     let result;
     try{result=await salvarRegistro(report);}
     catch(error){documentControl.auditTrail.pop();button.disabled=false;button.textContent="Tentar salvar novamente";alert("Não foi possível salvar a análise: "+error.message);return;}
     historico=upsertAnalysisHistory(historico,report);
     analisesRegistradas=recordedAnalyses(historico,projectId);
     button.textContent=commercial?"Análise confirmada na nuvem":result?.queued?"Salva no aparelho · sincronização pendente":"Análise salva no aparelho";
     if(ultimoRelatorio===report){const trail=out.querySelector("#ei-audit-trail");if(trail)trail.textContent="Trilha de auditoria: "+documentControl.auditTrail.map(item=>item.event+" — "+item.actor+" — "+new Date(item.timestamp).toLocaleString("pt-BR")).join("; ")+ ".";}
     refreshCurrentHistory?.();
   };
  };
  const refreshHistory=()=>{
   if(!form.isConnected)return;
   const historyEl=app.querySelector("#ei-history");
   if(!historyEl)return;
   const currentReuse=reuse.value;
   reuse.innerHTML='<option value="">Começar um cadastro novo</option>'+historico.map((item,index)=>`<option value="${index}">${esc(item.bancada||item.projeto||"Análise")} · ${item.dataAnalise?new Date(item.dataAnalise).toLocaleDateString("pt-BR"):"sem data"} · ${esc(item.modo||"")}</option>`).join("");
   reuse.value=currentReuse;
   for(let i=1;i<=3;i++){
    const select=form.elements.namedItem("comparacaoRegistro"+i);if(!select)continue;
    const current=select.value;
    select.innerHTML='<option value="">Não selecionar</option>'+analisesRegistradas.map(r=>`<option value="${esc(r.id)}">${esc([r.bench,r.label,r.date].filter(Boolean).join(" · "))}</option>`).join("");
    select.value=analisesRegistradas.some(r=>r.id===current)?current:"";
   }
   historyEl.innerHTML=historico.length?historico.slice().reverse().map(item=>`<div class="ei-history-item"><span><strong>${esc(item.bancada||item.projeto||"Análise sem nome")}</strong><br><small>${esc(item.modo||"")} · ${esc(item.nivel||"")} · ${item.dataAnalise?new Date(item.dataAnalise).toLocaleString("pt-BR"):""}</small></span><b>${Number(item.completude)||0}%</b></div>`).join(""):'<p class="app-empty">Nenhuma análise salva ainda.</p>';
  };
  function printCurrentAnalysis(){
   const status=app.querySelector("#ei-print-status"),output=app.querySelector("#ei-output");
   try{
    commercial?.check();
    if(generatedSnapshot!==outputCurrent())invalidateReport();
    if(!ultimoRelatorio||!output?.classList.contains("ei-report")){status.textContent="Gere uma análise antes de emitir o relatório.";return;}
    const clone=output.cloneNode(true);
    clone.querySelectorAll(".ei-no-print,button,input,textarea,select,script").forEach(node=>node.remove());
    const win=window.open("","_blank");
    if(!win)throw new Error("Permita a abertura de janelas para gerar o PDF.");
    const heading="Relatório · Engenharia Inteligente";
    writePrintableWindow(win,'<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>'+reportEscape(heading)+'</title><style>'+REPORT_PRINT_CSS+' .ei-report img{max-width:100%;max-height:120mm;object-fit:contain}.ei-result-grid,.ei-quality-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.ei-result-grid>div,.ei-quality-item{border:1px solid #c5ccd0;padding:8px;break-inside:avoid}.ei-report table{width:100%;border-collapse:collapse;table-layout:fixed}.ei-report td,.ei-report th{border:1px solid #c5ccd0;padding:5px;overflow-wrap:anywhere}</style></head><body><header><div class="brand">BLAST DESIGN</div><h1>'+reportEscape(heading)+'</h1></header>'+clone.outerHTML+'</body></html>');
    status.textContent="Relatório aberto para conferência.";
   }catch(error){status.textContent=error.message;}
  }
  app.querySelector("#ei-print-current").onclick=printCurrentAnalysis;
  app.querySelector("#ei-print-history").onclick=()=>{
   const status=app.querySelector("#ei-print-status");
   try{
    commercial?.check();
    if(!historico.length){status.textContent="Salve pelo menos uma análise antes de emitir o histórico.";return;}
    openModuleReport({title:"Histórico · Engenharia Inteligente",scopeLabel:projectId?"Análises do projeto aberto":"Análises disponíveis nesta área",sections:[{name:"Engenharia Inteligente",records:historico}],note:"Histórico dos valores e resultados salvos. O relatório analítico detalhado da análise atual pode ser emitido pelo botão correspondente."});
    status.textContent="Histórico aberto para conferência.";
   }catch(error){status.textContent=error.message;}
  };
  refreshCurrentHistory=refreshHistory;
  refreshHistory();
 };
 render();
}




