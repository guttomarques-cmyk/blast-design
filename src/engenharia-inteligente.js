import { calculateEconomics, calculateGeometricReference, validateNumericInputs, COST_FIELDS, ALTERNATIVE_COST_FIELDS } from "./engenharia-inteligente-calculos.js";
import { assessBlastPlanReadiness, mergeLinkedSourceData } from "./engenharia-plano-fogo-assistido.js";
import { assessDataQuality, ENGINEERING_DATA_DICTIONARY, ENGINEERING_MODELS, validateFragmentationMeasurement, validateGeomechanicalCharacterization, validateDrillingRecord, validateVibrationMeasurement, summarizeVibrationHistory, summarizeBlastOutcomeHistory, summarizeEconomicHistory, summarizeOperationalEventHistory, summarizeGeologicalHistory, summarizeEngineeringAudit, createDocumentControl } from "./engenharia-inteligente-engine.js";
import { LIBRARY_CATEGORIES, PROFILE_FIELDS, createLibraryEntry, libraryOptions, visibleLibraryEntries, profilePayload, applyProfileToForm, reviseLibraryProfile } from "./engenharia-biblioteca.js";

const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
const money = value => Number(value || 0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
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
 @media(max-width:760px){.ei-form-grid{grid-template-columns:1fr 1fr}.ei-result-grid{grid-template-columns:1fr 1fr}.ei-library-tools{grid-template-columns:1fr 1fr}.ei-panel{padding:15px}.ei-hero{padding:18px}.ei-hero h1{font-size:22px}}
 @media(max-width:480px){.ei-form-grid,.ei-selector-grid,.ei-result-grid,.ei-library-tools{grid-template-columns:1fr}.ei-wide{grid-column:auto}}
 @page{size:A4;margin:16mm 14mm 18mm}@media print{body *{visibility:hidden!important}html,body{background:#fff!important;color:#111!important}.ei-page{margin:0!important;padding:0!important}.ei-report,.ei-report *{visibility:visible!important}.ei-report{position:absolute;left:0;top:0;width:100%;max-width:none!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;background:#fff!important;color:#111!important;box-shadow:none!important}.ei-report h2{font-size:19pt!important;margin:0 0 8mm!important}.ei-report h3{font-size:12pt!important;margin:7mm 0 2mm!important;break-after:avoid-page}.ei-report h4{break-after:avoid-page}.ei-report p,.ei-report li{font-size:9pt!important;line-height:1.45!important;color:#111!important}.ei-report table{width:100%!important;min-width:0!important;font-size:7.5pt!important;table-layout:fixed;overflow-wrap:anywhere}.ei-report th,.ei-report td{padding:4pt!important;vertical-align:top;overflow-wrap:anywhere}.ei-report .ei-metric,.ei-report .ei-quality-item,.ei-report .ei-notice{break-inside:avoid-page;background:#fff!important;color:#111!important;border-color:#bbb!important}.ei-report .ei-table-wrap{overflow:visible!important;max-width:none!important}.ei-no-print{display:none!important}}
 `;document.head.append(style);
}

function renderDataProvenance(quality={}) {
 const items=Array.isArray(quality.items)?quality.items:[];
 const labels={complete:"Registrado",missing_required:"Obrigatório ausente",missing_optional:"Opcional ausente",missing_unit:"Unidade pendente",invalid:"Valor inválido",source_unverified:"Origem pendente"};
 if(!items.length)return '<p>Nenhum campo foi incluído na matriz de rastreabilidade.</p>';
 return '<h3>Matriz de rastreabilidade por campo</h3><p>Valores e metadados reproduzidos conforme o cadastro disponível. Campos não registrados permanecem identificados como pendentes; o sistema não presume unidade, método, data, responsável ou origem.</p><div class="ei-table-wrap"><table><thead><tr><th>Campo</th><th>Valor</th><th>Unidade</th><th>Origem declarada</th><th>Registros de origem</th><th>Tipo de origem</th><th>Método</th><th>Data</th><th>Responsável</th><th>Situação</th></tr></thead><tbody>'+items.map(item=>'<tr><td>'+esc(item.label)+'</td><td>'+esc(item.valuePresent?item.value:'—')+'</td><td>'+esc(item.unit||'—')+'</td><td>'+esc(item.source||'Não informada')+'</td><td>'+esc((item.sourceRecords||[]).map(source=>(source.sourceModule||"")+" · "+(source.sourceLabel||"Registro")+(source.sourceRecordId?" · "+source.sourceRecordId:"")+(source.sourceField?" · campo "+source.sourceField:"")).join("; ")||"Não vinculados")+'</td><td>'+esc(item.sourceType||'Não informado')+'</td><td>'+esc(item.method||'Não informado')+'</td><td>'+esc(item.capturedAt||'Não informada')+'</td><td>'+esc(item.responsible||'Não informado')+'</td><td>'+esc(labels[item.status]||item.status)+'</td></tr>').join('')+'</tbody></table></div>';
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
export function iniciarEngenharia({app,voltar,registros=[],fontes={},biblioteca: bibliotecaInicial=[],projectId=null,salvarRegistro,salvarItemBiblioteca,arquivarItemBiblioteca}){
 styles();
 let nivel="simplificado",modo="embocamento",ultimoRelatorio=null,draftData={};
 let biblioteca=Array.isArray(bibliotecaInicial)?bibliotecaInicial:[];
 const historico=Array.isArray(registros)?registros:[];
 const fontesOperacionais={
  bancadas:Array.isArray(fontes.bancadas)?fontes.bancadas:[],
  perfuracao:Array.isArray(fontes.perfuracao)?fontes.perfuracao:[],
  qualidade:Array.isArray(fontes.qualidade)?fontes.qualidade:[],
  posDetonacao:Array.isArray(fontes.posDetonacao)?fontes.posDetonacao:[],
  custos:Array.isArray(fontes.custos)?fontes.custos:[],
  sismografia:Array.isArray(fontes.sismografia)?fontes.sismografia:[]
 };
 const registrosFonte=tipo=>fontesOperacionais[tipo==="bancada"?"bancadas":tipo]||[];
 const fontesSelecionadas={};
 let avisosIntegracaoFontes=[];
 const labelFonte=(item,tipo)=>[item.codigo||item.bancada||item.frente||item.projeto||"Registro",item.data||item.dataInspecao||item.dataAnalise||""].filter(Boolean).join(" · ");
 const opcoesFonte=(tipo)=>fontesOperacionais[tipo].map((item,index)=>'<option value="'+index+'">'+esc(labelFonte(item,tipo))+'</option>').join("");
 const itensBiblioteca=()=>visibleLibraryEntries(biblioteca,projectId);
 const opts=(category,defaults=[])=>libraryOptions(itensBiblioteca(),category,defaults);
 const escopoAtual=()=>{const value=app.querySelector("#ei-library-scope")?.value||"personal";return value==="project"&&projectId?projectId:null;};
 const render=()=>{
  const previousForm=app.querySelector("#ei-form");
  if(previousForm) draftData=Object.fromEntries(new FormData(previousForm).entries());
  app.innerHTML=`<section class="app-page ei-page">
   <div class="app-page-head"><div><span class="app-eyebrow">MÓDULO DE ENGENHARIA</span><h1>Engenharia Inteligente</h1><p>Análise integrada de bancada, perfuração, fragmentação e custos.</p></div><button class="app-btn secondary" id="ei-back">← Voltar</button></div>
   <section class="ei-hero"><span class="ei-kicker">BLAST DESIGN · INTELLIGENT ENGINEERING</span><h1>Transforme dados de campo em análise técnica</h1><p>Preencha as informações disponíveis. O sistema organiza os dados, calcula indicadores geométricos e econômicos que tenham base suficiente, identifica lacunas e prepara um relatório para revisão técnica.</p>
   <div class="ei-selector-grid">
    <button type="button" class="ei-choice ${nivel==="simplificado"?"active":""}" data-level="simplificado"><strong>01 · Modo Simplificado</strong><small>Cadastro orientado, diagnóstico de dados, indicadores automáticos e relatório resumido.</small></button>
    <button type="button" class="ei-choice ${nivel==="avancado"?"active":""}" data-level="avancado"><strong>02 · Modo Avançado</strong><small>Memória técnica, referências, premissas, incertezas e histórico de revisão.</small></button>
   </div>
   <div class="ei-selector-grid">
    <button type="button" class="ei-choice ${modo==="embocamento"?"active":""}" data-mode="embocamento"><strong>Embocamento</strong><small>Primeira detonação, sem histórico operacional anterior disponível.</small></button>
    <button type="button" class="ei-choice ${modo==="bancada"?"active":""}" data-mode="bancada"><strong>Bancada em Operação</strong><small>Análise de uma situação existente e comparação de custos e resultados observados.</small></button>
   </div></section>
   <div class="ei-panel ei-no-print"><h2>Cadastro inteligente</h2><p>Recupere dados de uma análise anterior para evitar digitar novamente. Os campos carregados podem ser revisados e alterados antes de gerar uma nova análise.</p><div class="ei-form-grid"><label class="ei-field ei-wide"><span>Reaproveitar dados de análise anterior</span><select id="ei-reuse"><option value="">Começar um cadastro novo</option>${historico.map((item,index)=>`<option value="${index}">${esc(item.bancada||item.projeto||"Análise") } · ${item.dataAnalise?new Date(item.dataAnalise).toLocaleDateString("pt-BR"):"sem data"} · ${esc(item.modo||"")}</option>`).join("")}</select></label></div></div>
   <section class="ei-panel ei-no-print"><h2>Dados já cadastrados</h2><p>Vincule os registros existentes. A Engenharia consulta esses dados como referência; a origem continua sendo o módulo responsável. Não é necessário recadastrar as mesmas informações.</p><div class="ei-form-grid">
    <label class="ei-field"><span>Bancada caracterizada</span><select id="ei-source-bancada"><option value="">Não vincular</option>${opcoesFonte("bancadas")}</select></label>
    <label class="ei-field"><span>Registro de perfuração</span><select id="ei-source-perfuracao"><option value="">Não vincular</option>${opcoesFonte("perfuracao")}</select></label>
    <label class="ei-field"><span>Inspeção de qualidade</span><select id="ei-source-qualidade"><option value="">Não vincular</option>${opcoesFonte("qualidade")}</select></label>
    <label class="ei-field"><span>Resultado pós-detonação</span><select id="ei-source-posDetonacao"><option value="">Não vincular</option>${opcoesFonte("posDetonacao")}</select></label>
    <label class="ei-field"><span>Lançamento de custos</span><select id="ei-source-custos"><option value="">Não vincular</option>${opcoesFonte("custos")}</select></label>
    <label class="ei-field"><span>Monitoramento sismográfico</span><select id="ei-source-sismografia"><option value="">Não vincular</option>${opcoesFonte("sismografia")}</select></label>
   </div><div id="ei-source-status" class="ei-library-status" aria-live="polite">Selecione os registros disponíveis para carregar os dados correspondentes.</div><div id="ei-source-summary" class="ei-result-grid" aria-live="polite"></div></section>
   <section class="ei-panel ei-no-print"><h2>Biblioteca técnica</h2><p>Guarde catálogos próprios e perfis reutilizáveis. Os itens podem ser gerais da sua biblioteca ou vinculados ao projeto atual. Os perfis apenas preenchem campos; revise todos os dados antes de salvar uma nova análise.</p>
    <div class="ei-library-tools">
     <label class="ei-field"><span>Escopo do cadastro</span><select id="ei-library-scope"><option value="personal">Minha biblioteca geral</option>${projectId?'<option value="project" selected>Somente este projeto</option>':""}</select></label>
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
   </section><form id="ei-form">
    <section class="ei-panel" id="ei-assisted-calculation"><h2>Pré-análise do cálculo de plano de fogo</h2><p>Etapa assistida para verificar se os dados da bancada estão organizados e rastreáveis antes de qualquer memória de cálculo. Não gera parâmetros operacionais nem substitui o projeto e a aprovação do responsável técnico.</p><div class="ei-actions"><button type="button" class="ei-btn" id="ei-assess-plan">Avaliar prontidão dos dados</button></div><div id="ei-plan-readiness" class="ei-library-status" aria-live="polite">Preencha os dados da análise e execute a avaliação preliminar.</div></section>
    <section class="ei-panel"><h2>Dados próprios da análise</h2><p>A identificação da bancada, sua caracterização, geometria, execução da perfuração, resultados pós-detonação, medições sismográficas e custos são consultados nos módulos de origem acima. Aqui ficam somente os dados específicos da avaliação de engenharia e os parâmetros complementares que ainda não possuem cadastro próprio.</p><div class="ei-form-grid">
     ${field("responsavel","Responsável pela análise")}${select("objetivo","Objetivo principal",opts("objetivo",["Melhorar uniformidade da fragmentação","Reduzir custo global","Reduzir matacões","Reduzir finos excessivos","Aumentar produtividade","Avaliação inicial do embocamento","Outro"]))}${field("malhaAtual","Identificação da referência de malha / croqui")}${fieldList("bitAtual","Bit — fabricante e modelo",opts("bit",["Epiroc","Sandvik","Mincon","Rockmore","Outro / informar"]))}${select("metodoFuracao","Método de perfuração complementar",opts("metodo_furacao",DRILLING.method))}${select("condicaoFuracao","Condição da furação complementar",opts("condicao_furacao",DRILLING.condition))}${field("vidaBit","Vida útil observada do bit (m ou furos)","number")}${field("numeroFogos","Quantidade de desmontes anteriores comparáveis","number")}${field("metaVariacao","Limite de variação de custo desejado (%)","number")}
     ${field("revisorTecnico","Revisor técnico (se aplicável)")}
     ${select("statusRevisao","Situação documental",["Rascunho","Pendente de revisão","Revisado","Aprovado pelo responsável técnico"])}
     ${field("referenciaRevisao","Referência / observação da revisão")}
    </div><p>Os estados “Revisado” e “Aprovado pelo responsável técnico” exigem identificação e referência documental. O registro não equivale a assinatura digital, certificação independente ou autorização de execução.</p></section>
    <section class="ei-panel"><h2>Caracterização geológica e geomecânica</h2><p>Registre observações e resultados de ensaios existentes. Os valores não são estimados pelo sistema e não geram classificação geomecânica automática. Informe método e fonte documental sempre que houver dados.</p><div class="ei-form-grid">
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
    </div><div id="ei-geomech-preview" class="ei-library-status" aria-live="polite">Sem dados geomecânicos complementares registrados.</div></section>
    <section class="ei-panel"><h2>Fragmentação observada — dados medidos</h2><p>Registre somente resultados obtidos em campo, peneiramento ou análise de imagem. Não são previsões do sistema. Informe os percentis D10, D50 e D80 em milímetros quando houver medição representativa.</p><div class="ei-form-grid">
     ${select("metodoMedicaoFragmentacao","Método de medição",["Peneiramento","Análise de imagem","Relatório granulométrico de terceiro","Estimativa visual — não quantitativa"])}
     ${field("dataMedicaoFragmentacao","Data da medição","date")}
     ${field("amostrasFragmentacao","Número de amostras / imagens","number")}
     ${field("d10Observado","D10 observado (mm)","number")}
     ${field("d50Observado","D50 observado (mm)","number")}
     ${field("d80Observado","D80 observado (mm)","number")}
     ${field("percentualFinosObservado","Finos observados (%)","number")}
     ${field("percentualMatacoesObservado","Matacões observados (%)","number")}
     ${area("fonteMedicaoFragmentacao","Fonte, escala, peneiras ou software utilizado","Identifique relatório, escala de imagem, abertura das peneiras, método de amostragem e limitações.")}
    </div><div id="ei-fragmentation-preview" class="ei-library-status" aria-live="polite">Sem medição granulométrica registrada.</div></section>
    <section class="ei-panel"><h2>Complementos do cenário atual</h2><p>Informe somente custos que não estejam incluídos no lançamento vinculado de Gestão de Custos. As categorias de bits/ferramentas, britagem/processamento e matacões/retrabalho devem ser preenchidas com valor ou zero explícito para fechar a composição, evitando duplicidade com equipamentos, transporte e outros custos. Confirme também o período, o projeto/escopo e o critério de apuração usados no lançamento atual.</p><div class="ei-form-grid">${field("custoBits","Bits / ferramentas não incluídos em equipamentos (R$)","number")}${field("custoBritagem","Britagem / processamento não incluído em transporte (R$)","number")}${field("custoRetrabalho","Matacões / retrabalho não incluídos em outros custos (R$)","number")}${field("periodoCusto","Período de apuração do cenário atual")}${field("escopoCusto","Identificador do projeto / escopo atual")}${field("criterioCusto","Critério de apuração dos custos atuais")}</div></section>\n   <section class="ei-panel"><h2>Comparação com cenário alternativo</h2><p>Preencha somente valores de uma alternativa já estudada ou orçada. Os valores do cenário atual são consultados no módulo Gestão de Custos, sem novo lançamento nesta tela. A comparação exige composição completa e igualdade declarada de período, projeto/escopo e critério de apuração.</p><div class="ei-form-grid">
     ${field("cenarioNome","Identificação do cenário alternativo")}${field("altCustoPerfuracao","Perfuração — alternativa (R$)","number")}${field("altCustoBits","Bits / ferramentas — alternativa (R$)","number")}${field("altCustoInsumos","Explosivos, acessórios e equipamentos — alternativa (R$)","number")}${field("altCustoCarregamento","Carregamento — alternativa (R$)","number")}${field("altCustoTransporte","Transporte — alternativa (R$)","number")}${field("altCustoBritagem","Britagem / processamento — alternativa (R$)","number")}${field("altCustoRetrabalho","Matacões / retrabalho — alternativa (R$)","number")}${field("altOutrosCustos","Outros custos — alternativa (R$)","number")}${field("altProducao","Toneladas correspondentes (t)","number")}${field("altPeriodo","Período da alternativa — deve coincidir com o atual")}${field("altEscopo","Identificador do projeto/escopo — igual ao atual")}${field("altCriterioApuracao","Critério de apuração — deve coincidir com o atual")}
    </div><div id="ei-cost-preview" class="ei-result-grid"></div><div id="ei-scenario-preview" class="ei-result-grid"></div></section>
    <section class="ei-panel"><h2>Memória técnica e referências</h2><p>Documente os critérios e as fontes que sustentam a avaliação.</p><div class="ei-form-grid">
     ${select("modelos","Biblioteca de modelos",["Langefors–Kihlström","Ash","Kuz-Ram","Avaliação geomecânica complementar","Comparação de modelos"])}${select("fonteDados","Origem predominante dos dados",["Medições de campo","Mapeamento geológico","Sondagens / testemunhos","Histórico operacional","Dados do cliente","Múltiplas fontes"])}${select("confianca","Qualidade dos dados",["Alta — medidos e rastreáveis","Média — parcialmente estimados","Baixa — preliminares","Ainda não avaliada"])}${area("referencias","Referências, normas e documentos aplicáveis","Informe norma, edição, documento técnico e critérios internos utilizados.")}${area("premissas","Premissas, limitações e incertezas","Registre hipóteses e informações que precisam ser verificadas.")}
    </div></section>
    <div class="ei-hidden" aria-hidden="true">${["projeto","bancada","litologia","maciço","alteracao","agua","estrutura","dureza","descricao","altura","extensao","largura","orientacaoFace","condicaoFace","condicaoCrista","profundidade","diametro","equipamento","descontinuidades","faceLivre","fragmentacao","toneladas","matacoes","finos","uniformidade","origemHistorico","historico","custoPerfuracao","custoInsumos","custoCarregamento","custoTransporte","outrosCustos","producaoCusto","premissasCustos"].map(name=>`<input type="hidden" name="${name}">`).join("")}</div>
    <section class="ei-panel" id="ei-readiness-panel"><h2>Diagnóstico de qualidade dos dados</h2><p>Esta verificação acompanha o preenchimento e diferencia campos ausentes, unidades não informadas e dados que ainda precisam de origem documental. A prontidão não é aprovação de projeto.</p><div id="ei-readiness-summary" class="ei-result-grid" aria-live="polite"></div><div id="ei-readiness-items" class="ei-quality-list"></div><h2 style="margin-top:20px">Estado dos modelos técnicos</h2><p>Os modelos abaixo estão catalogados, mas não executam cálculos nesta versão. Serão habilitados individualmente somente após implementação documentada, testes independentes e validação técnica.</p><div id="ei-model-status" class="ei-model-status"></div></section>
    <div id="ei-validation-errors" aria-live="assertive"></div><div class="ei-actions ei-no-print"><button class="ei-btn" type="submit">Gerar análise e relatório</button><button class="ei-btn secondary" type="reset">Limpar formulário</button></div>
   </form>
   <section id="ei-output" class="ei-panel ei-hidden"></section>
   <section class="ei-panel ei-no-print"><h2>Histórico de análises</h2><p>Registros salvos neste ambiente.</p><div id="ei-history"></div></section>
   <div class="ei-notice"><strong>Limite de utilização desta versão:</strong> este módulo organiza dados, verifica sua completude e calcula indicadores descritivos e econômicos. Ainda não executa nem valida dimensionamento de malha, escolha operacional de bit, carga ou sequência de iniciação. Qualquer alternativa de projeto deverá ser elaborada e aprovada pelo responsável técnico, com base em dados suficientes, normas aplicáveis e avaliação de risco.</div>
  </section>`;
  app.querySelector("#ei-back").onclick=voltar;
  app.querySelectorAll("[data-level]").forEach(b=>b.onclick=()=>{nivel=b.dataset.level;render();});
  app.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>{modo=b.dataset.mode;render();});
  const form=app.querySelector("#ei-form");
  app.querySelector("#ei-assess-plan")?.addEventListener("click",()=>{
   const values=Object.fromEntries(new FormData(form).entries());
   const readiness=assessBlastPlanReadiness(values,{mode:modo,level:nivel});
   const target=app.querySelector("#ei-plan-readiness");
   const items = [
    ...readiness.blockers.map(item => `<li><strong>Pendente:</strong> ${esc(item)}</li>`),
    ...readiness.warnings.map(item => `<li><strong>Atenção:</strong> ${esc(item)}</li>`),
    ...avisosIntegracaoFontes.map(item => `<li><strong>Conferência entre fontes:</strong> ${esc(item)}</li>`)
   ];
   target.innerHTML=`<div class="ei-notice"><strong>${esc(readiness.label)}</strong><p>${esc(readiness.summary)}</p><p>Campos essenciais registrados: ${readiness.completed}/${readiness.required}.</p>${items.length?"<ul>"+items.join("")+"</ul>":"<p>Não foram identificadas pendências cadastrais nesta triagem.</p>"}<p><strong>Modelos operacionais:</strong> permanecem desabilitados até documentação verificável, testes independentes e validação técnica específica.</p></div>`;
  });
  const reuse=app.querySelector("#ei-reuse");
  reuse?.addEventListener("change",()=>{const item=historico[Number(reuse.value)];if(!item)return;for(const [name,value] of Object.entries(item)){const control=form.elements.namedItem(name);if(control&&typeof value!=="object"&&value!==null)control.value=String(value);}draftData=Object.fromEntries(new FormData(form).entries());updateCosts();});
  const sourceStatus=app.querySelector("#ei-source-status");
   const sourceSummary=app.querySelector("#ei-source-summary");
   const atualizarResumoFontes=()=>{if(!sourceSummary)return;const labels={bancada:"Bancada",perfuracao:"Perfuração",qualidade:"Controle de Qualidade",posDetonacao:"Pós-Detonação",custos:"Gestão de Custos",sismografia:"Sismografia"};sourceSummary.innerHTML=Object.entries(fontesSelecionadas).map(([tipo,ref])=>{const item=registrosFonte(tipo)[Number(app.querySelector("#ei-source-"+tipo)?.value)];if(!item)return "";const campos=Object.entries(item).filter(([key,value])=>!key.startsWith("_")&&value!==null&&value!==undefined&&String(value).trim()!==""&&!["fotos"].includes(key)).slice(0,8);return `<div class="ei-metric"><small>${esc(labels[tipo])} · ${esc(ref.identificacao)}</small><strong>${campos.length} dados</strong><small>${campos.map(([key,value])=>esc(key)+": "+esc(value)).join(" · ")}</small></div>`;}).join("")||"";};
  const textoEvidencias=(item,campos)=>campos.filter(([rotulo,chave])=>item[chave]!==undefined&&item[chave]!==null&&String(item[chave]).trim()!=="").map(([rotulo,chave])=>rotulo+": "+item[chave]).join(" · ");
  const mapasFontes={
   bancada:{bancada:item=>item.codigo||item.bancada||item.frente,projeto:"projeto",litologia:"material",maciço:"resistencia",alteracao:"grauAlteracao",agua:"agua",altura:"altura",extensao:"extensao",largura:"largura",condicaoFace:"condicaoFace",estrutura:item=>[item.fraturas,item.falhas].filter(Boolean).join(" · "),descricao:item=>[item.descricaoMaterial,item.orientacaoFraturas,item.detalheTrincas,item.detalheFalhas,item.observacoes].filter(Boolean).join(" · ")},
   perfuracao:{bancada:"bancada",equipamento:"equipamento",diametro:"diametro",profundidade:"profundidade"},
   qualidade:{bancada:"bancada",equipamento:"equipamento",diametro:"diametro",profundidade:item=>item.profundidadeExecutada,historico:item=>textoEvidencias(item,[["Profundidade planejada (m)","profundidadePlanejada"],["Profundidade medida (m)","profundidadeExecutada"],["Quantidade planejada","quantidadePlanejada"],["Quantidade executada","quantidadeExecutada"],["Afastamento planejado (m)","afastamentoPlanejado"],["Espaçamento planejado (m)","espacamentoPlanejado"],["Inclinação planejada (°)","inclinacaoPlanejada"],["Inclinação medida (°)","inclinacaoExecutada"],["Azimute planejado (°)","azimutePlanejado"],["Azimute medido (°)","azimuteExecutado"],["Conformidade","conformidade"],["Desvios","naoConformidade"],["Ação corretiva","acaoCorretiva"]])},
   posDetonacao:{bancada:"bancada",litologia:"litologia",fragmentacao:"fragmentacao",historico:item=>textoEvidencias(item,[["Distribuição granulométrica / matacões","distribuicao"],["Deslocamento da pilha","deslocamento"],["Condição do piso","piso"],["Backbreak","backbreak"],["Projeção","projecao"],["Ocorrências","ocorrencia"],["Observações","observacoes"],["Conclusão","conclusao"]])},
   custos:{bancada:"bancada",custoPerfuracao:"custoPerfuracao",custoInsumos:item=>[item.custoExplosivos,item.custoAcessorios,item.custoEquipamentos].every(value=>value!==""&&value!=null&&Number.isFinite(Number(value))&&Number(value)>=0)?[item.custoExplosivos,item.custoAcessorios,item.custoEquipamentos].reduce((total,value)=>total+Number(value),0):"",producaoCusto:"producaoToneladas",toneladas:"producaoToneladas",periodoCusto:"periodo",escopoCusto:item=>item._projectId||"",criterioCusto:"criterioApuracao",premissasCustos:"criterioApuracao"},
   sismografia:{bancada:"bancada",historico:item=>textoEvidencias(item,[["PPV (mm/s)","ppv"],["Frequência (Hz)","frequencia"],["Distância (m)","distancia"],["Sismógrafo","sismografo"],["Número de série","numeroSerie"],["Certificado de calibração","certificadoCalibracao"],["Ponto de monitoramento","pontoMonitoramento"],["Critério de referência","criterioReferencia"],["Resultado","resultado"],["Observações","observacoes"]])}
  };
  const nomesModulosFonte={bancada:"Bancadas",perfuracao:"Perfuração",qualidade:"Controle de Qualidade da Perfuração",posDetonacao:"Pós-Detonação",custos:"Gestão de Custos",sismografia:"Sismografia"};
  const reconstruirCamposFonte=()=>{
   const selectedRecords={};
   for(const tipo of Object.keys(mapasFontes)){
    const selected=app.querySelector("#ei-source-"+tipo)?.value;
    if(selected===undefined||selected==="")continue;
    const item=registrosFonte(tipo)[Number(selected)];
    if(item)selectedRecords[tipo]=item;
   }
   const merged=mergeLinkedSourceData(selectedRecords,mapasFontes);
   const mappedFields=new Set(Object.values(mapasFontes).flatMap(mapping=>Object.keys(mapping)));
   for(const name of mappedFields){const control=form.elements.namedItem(name);if(control)control.value="";}
   for(const [name,value] of Object.entries(merged.values)){
    const control=form.elements.namedItem(name);if(!control)continue;
    if(control.tagName==="SELECT"&&!Array.from(control.options).some(option=>option.value===value))continue;
    control.value=value;
   }
   avisosIntegracaoFontes=merged.conflicts.map(item=>{
    const modules=item.sources.map(type=>nomesModulosFonte[type]||type).join(" / ");
    return "Divergência entre registros vinculados no campo "+item.field+" ("+modules+"). Confira a bancada e os valores de origem antes da revisão.";
   });
   return merged;
  };
  const dadosFonteSelecionada=(tipo)=>{
   const selected=app.querySelector("#ei-source-"+tipo)?.value;
   if(selected===undefined||selected==="")return null;
   const item=registrosFonte(tipo)[Number(selected)];
   if(!item)return null;
   const {fotos,...dados}=item;
   return {modulo:nomesModulosFonte[tipo],registroId:item._id||null,identificacao:labelFonte(item,tipo),dados:{...dados}};
  };
  const montarIntegracaoDados=()=>{
   const perfuracao=dadosFonteSelecionada("perfuracao");
   const qualidade=dadosFonteSelecionada("qualidade");
   const sismografia=dadosFonteSelecionada("sismografia");
   return {
    perfuracao:perfuracao?{...perfuracao,validacao:validateDrillingRecord(perfuracao.dados)}:null,
    controleQualidade:qualidade?{...qualidade,validacao:validateDrillingRecord(qualidade.dados)}:null,
    sismografia:sismografia?{...sismografia,validacao:validateVibrationMeasurement(sismografia.dados)}:null,
    custosAtuais:dadosFonteSelecionada("custos"),
    historicoSismografia:summarizeVibrationHistory(fontesOperacionais.sismografia),
    historicoPosDetonacao:summarizeBlastOutcomeHistory(fontesOperacionais.posDetonacao),
     historicoEconomico:summarizeEconomicHistory(fontesOperacionais.custos),
     historicoEventos:summarizeOperationalEventHistory({postDetonation:fontesOperacionais.posDetonacao,drilling:fontesOperacionais.perfuracao,drillingQuality:fontesOperacionais.qualidade,vibration:fontesOperacionais.sismografia,costs:fontesOperacionais.custos}),
      historicoGeologico:summarizeGeologicalHistory(fontesOperacionais.bancadas)
   };
  };
  for(const tipo of Object.keys(mapasFontes)){
   const control=app.querySelector("#ei-source-"+tipo);
   control?.addEventListener("change",()=>{
    const index=control.value;
    if(index===""){
     delete fontesSelecionadas[tipo];
     reconstruirCamposFonte();
     draftData=Object.fromEntries(new FormData(form).entries());
     if(sourceStatus)sourceStatus.textContent="Vínculo removido. Os campos foram reconstruídos apenas com os registros que continuam selecionados.";
     atualizarResumoFontes();
     updateCosts();
     return;
    }
    const item=registrosFonte(tipo)[Number(index)];if(!item)return;
    fontesSelecionadas[tipo]={id:item._id||null,modulo:nomesModulosFonte[tipo],identificacao:labelFonte(item,tipo)};
    const merged=reconstruirCamposFonte();
    draftData=Object.fromEntries(new FormData(form).entries());
    if(sourceStatus)sourceStatus.textContent="Dados de "+labelFonte(item,tipo)+" vinculados a "+nomesModulosFonte[tipo]+". "+(merged.conflicts.length?"Foram identificadas divergências entre fontes; confira os alertas da pré-análise.":"Os campos foram recompostos a partir de todas as fontes atualmente selecionadas.");
    atualizarResumoFontes();
    updateCosts();
   });
  }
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
  const persistLibraryItem=async item=>{if(typeof salvarItemBiblioteca!=="function")throw new Error("A gravação da biblioteca não está configurada.");const index=biblioteca.findIndex(existing=>String(existing.id)===String(item.id));if(index>=0)biblioteca[index]={...biblioteca[index],...item};else biblioteca.push(item);try{return (await salvarItemBiblioteca(item))||{};}catch(error){return {synced:false,localOnly:true,syncError:String(error?.message||error)};}};
  app.querySelector("#ei-catalog-save").onclick=async()=>{const category=app.querySelector("#ei-catalog-category").value;const name=app.querySelector("#ei-catalog-name").value.trim();if(!name){libraryStatus.textContent="Informe o nome da opção que deseja cadastrar.";return;}try{const item=createLibraryEntry({entryType:"catalog_option",category,name,projectId:escopoAtual(),description:"Opção personalizada cadastrada pelo usuário."});const result=await persistLibraryItem(item);app.querySelector("#ei-catalog-name").value="";const message=result.setupRequired?"Salvo neste aparelho. Para sincronizar entre sessões, execute a migração supabase/engineering-library.sql no Supabase.":result.queued?"Salvo neste aparelho; sincronização será retomada quando houver conexão.":"Opção adicionada à biblioteca.";render();app.querySelector("#ei-library-status").textContent=message;}catch(error){libraryStatus.textContent=error.message;}};
  app.querySelector("#ei-profile-save").onclick=async()=>{const category=app.querySelector("#ei-profile-category").value;const name=app.querySelector("#ei-profile-name").value.trim();try{const payload=profilePayload(Object.fromEntries([...profileEditor.querySelectorAll("[name]")].map(control=>[control.name,control.value])),category);const item=createLibraryEntry({entryType:"profile",category,name,payload,projectId:escopoAtual(),description:PROFILE_FIELDS[category].label});const result=await persistLibraryItem(item);refreshLibrary();app.querySelector("#ei-profile-load").value=item.id;const message=result.setupRequired?"Perfil salvo neste aparelho. Execute a migração SQL para habilitar a sincronização em nuvem.":result.queued?"Perfil salvo localmente; sincronização pendente.":result.localOnly?"Perfil salvo neste aparelho, mas não sincronizado com a nuvem"+(result.syncError?": "+result.syncError:"."):"Perfil salvo e disponível para carregar.";app.querySelector("#ei-library-status").textContent=message;}catch(error){libraryStatus.textContent=error.message;}};
  app.querySelector("#ei-profile-update").onclick=async()=>{const id=app.querySelector("#ei-profile-load").value;const existing=itensBiblioteca().find(item=>String(item.id)===String(id));if(!existing||existing.entry_type!=="profile"){libraryStatus.textContent="Selecione um perfil salvo para atualizar.";return;}const name=app.querySelector("#ei-profile-name").value.trim()||existing.name;if(!confirm("Atualizar o perfil \""+existing.name+"\"? A revisão atual será incrementada e os relatórios já emitidos permanecerão inalterados."))return;try{const payload=profilePayload(Object.fromEntries([...profileEditor.querySelectorAll("[name]")].map(control=>[control.name,control.value])),existing.category);const revised=reviseLibraryProfile(existing,{name,payload,description:PROFILE_FIELDS[existing.category].label});const result=await persistLibraryItem(revised);refreshLibrary();app.querySelector("#ei-profile-load").value=revised.id;const message=result.setupRequired?"Nova revisão salva neste aparelho. A sincronização em nuvem depende da configuração do Supabase.":result.queued?"Nova revisão salva localmente; sincronização pendente.":result.localOnly?"Nova revisão salva neste aparelho, mas não sincronizada com a nuvem"+(result.syncError?": "+result.syncError:"."):"Perfil atualizado para a revisão "+revised.revision+".";app.querySelector("#ei-library-status").textContent=message;}catch(error){libraryStatus.textContent=error.message;}};
  app.querySelector("#ei-profile-apply").onclick=()=>{const id=app.querySelector("#ei-profile-load").value;const item=itensBiblioteca().find(entry=>String(entry.id)===String(id));if(!item){libraryStatus.textContent="Selecione um perfil da biblioteca.";return;}if(item.category==="economia"&&!confirm("Este modelo contém valores econômicos de referência. Eles não são custos atuais confirmados. Deseja carregar os valores para conferência e atualização?"))return;const applied=applyProfileToForm(form,item);draftData=Object.fromEntries(new FormData(form).entries());updateCosts();libraryStatus.textContent=applied.length+" campo(s) preenchido(s) pelo perfil. Confira os dados e confirme os valores reais antes de gerar o relatório.";};
  app.querySelector("#ei-library-items").addEventListener("click",async event=>{const historyButton=event.target.closest("[data-library-history]");if(historyButton){const profile=biblioteca.find(entry=>String(entry.id)===historyButton.dataset.libraryHistory);if(!profile)return;const versions=[...(Array.isArray(profile.revision_history)?profile.revision_history:[]),{revision:Number(profile.revision)||1,name:profile.name,description:profile.description,payload:profile.payload,updated_at:profile.updated_at||profile.created_at,captured_at:"Versão atual"}];const summary=versions.map(version=>"REV. "+version.revision+" · "+(version.captured_at==="Versão atual"?"ATUAL":version.captured_at?new Date(version.captured_at).toLocaleString("pt-BR"):"data não registrada")+"\\n"+(version.name||"Sem nome")+"\\n"+Object.entries(version.payload||{}).map(([key,value])=>key+": "+String(value)).join("\\n")).join("\\n\\n--------------------\\n\\n");alert("Histórico do perfil: "+profile.name+"\\n\\n"+summary);return;}const button=event.target.closest("[data-library-archive]");if(!button)return;const item=biblioteca.find(entry=>String(entry.id)===button.dataset.libraryArchive);if(!item)return;if(!confirm("Arquivar este item? Ele deixará de aparecer nas seleções, mas o histórico de análises já emitidas será preservado."))return;button.disabled=true;try{if(typeof arquivarItemBiblioteca==="function")await arquivarItemBiblioteca(item);item.is_active=false;item.updated_at=new Date().toISOString();refreshLibrary();libraryStatus.textContent="Item arquivado. Análises antigas não foram alteradas.";}catch(error){button.disabled=false;libraryStatus.textContent="Não foi possível arquivar: "+error.message;}});
  refreshLibrary();
  for(const [name,value] of Object.entries(draftData)){const control=form.elements.namedItem(name);if(control)control.value=value;}
  const costArea=app.querySelector("#ei-cost-preview");
  const costIds=COST_FIELDS;
  const altCostIds=ALTERNATIVE_COST_FIELDS;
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
  const provenienciaFontesSelecionadas=()=>{
   const records={};
   for(const tipo of Object.keys(mapasFontes)){
    const selected=app.querySelector("#ei-source-"+tipo)?.value;
    if(selected===undefined||selected==="")continue;
    const item=registrosFonte(tipo)[Number(selected)];
    if(item)records[tipo]=item;
   }
   return mergeLinkedSourceData(records,mapasFontes).provenance;
  };
  const updateEngineeringReadiness=()=>{
   const data=Object.fromEntries(new FormData(form).entries());
   const fieldProvenance=provenienciaFontesSelecionadas();
   const provenanceFor=(key,fallbackUnit=null)=>{
    const entries=fieldProvenance[key]||[];
    const unique=property=>[...new Set(entries.map(item=>item[property]).filter(value=>value!==undefined&&value!==null&&String(value).trim()!==""))];
    const units=unique("unitOriginal");
    return {
     source:entries.map(item=>(nomesModulosFonte[item.sourceModule]||item.sourceModule)+" · "+item.sourceLabel+(item.sourceRecordId?" · ID "+item.sourceRecordId:"")).join("; "),
     sourceType:unique("sourceModule").map(type=>nomesModulosFonte[type]||type).join(", "),
     method:unique("method").join(", "),
     capturedAt:unique("capturedAt").join(", "),
     responsible:unique("responsible").join(", "),
     unit:entries.length?(units.length===1?units[0]:(units.length===0?fallbackUnit:null)):fallbackUnit,
     sourceRecords:entries
    };
   };
   const fields=[
    {...provenanceFor("projeto"),key:"projeto",label:"Projeto / identificação",value:data.projeto||data.bancada,required:true},
    {...provenanceFor("litologia"),key:"litologia",label:"Litologia",value:data.litologia,required:true},
    {...provenanceFor("maciço"),key:"maciço",label:"Condição do maciço",value:data.maciço,required:true},
    {...provenanceFor("altura","m"),key:"altura",label:"Altura da bancada",value:data.altura,required:true,requiresUnit:true,validate:value=>Number(value)>0},
    {...provenanceFor("extensao","m"),key:"extensao",label:"Extensão da frente",value:data.extensao,required:true,requiresUnit:true,validate:value=>Number(value)>0},
    {...provenanceFor("largura","m"),key:"largura",label:"Largura da praça",value:data.largura,required:true,requiresUnit:true,validate:value=>Number(value)>0},
    {...provenanceFor("diametro",/mm/i.test(String(data.diametro||""))&&/(pol|polegada)/i.test(String(data.diametro||""))?"pol / mm (explícita no valor)":/mm/i.test(String(data.diametro||""))?"mm":/(pol|polegada)/i.test(String(data.diametro||""))?"pol":null),key:"diametro",label:"Diâmetro de perfuração existente",value:data.diametro,required:modo==="bancada",requiresUnit:true},
    {...provenanceFor("profundidade","m"),key:"profundidade",label:"Profundidade medida/informada",value:data.profundidade,required:modo==="bancada",requiresUnit:true,validate:value=>Number(value)>0},
    {...provenanceFor("fragmentacao"),key:"fragmentacao",label:"Resultado pós-detonação",value:data.fragmentacao,required:modo==="bancada"},
    {...provenanceFor("historico"),key:"historico",label:"Histórico/evidências",value:data.historico||data.descricao,required:modo==="bancada"},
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
    {key:"responsavel",label:"Responsável pela análise",value:data.responsavel,required:true,source:"Informado no formulário"}
   ];;
   const quality=assessDataQuality([{id:"Análise",fields}]);
   const labels={complete:"Registrado e rastreável",missing_required:"Obrigatório ausente",missing_optional:"Opcional ausente",missing_unit:"Unidade ausente",invalid:"Valor inválido",source_unverified:"Origem documental pendente",provenance_incomplete:"Rastreabilidade incompleta"};
   const summaryLabel=quality.readiness==="insuficiente"?"Dados insuficientes":quality.readiness==="revisao_necessaria"?"Revisão necessária":"Pronto para revisão";
   readinessSummary.innerHTML=`<div class="ei-metric"><small>Estado da análise</small><strong>${summaryLabel}</strong></div><div class="ei-metric"><small>Campos obrigatórios</small><strong>${quality.completeRequired}/${quality.required}</strong></div><div class="ei-metric"><small>Pendências bloqueantes</small><strong>${quality.blockingCount}</strong></div><div class="ei-metric"><small>Rastreabilidade pendente</small><strong>${quality.provenancePendingCount}</strong></div><div class="ei-metric"><small>Campos com origem completa</small><strong>${quality.provenanceCompleteCount}</strong></div>`;
   readinessItems.innerHTML=quality.items.map(item=>{const definition=ENGINEERING_DATA_DICTIONARY.find(entry=>entry.key===item.key);const details=[definition&&"Categoria: "+definition.category,definition&&"Natureza: "+definition.nature,item.source&&"Origem: "+item.source,item.sourceType&&"Tipo: "+item.sourceType,item.method&&"Método: "+item.method,item.capturedAt&&"Data: "+item.capturedAt,item.responsible&&"Responsável: "+item.responsible,item.unit&&"Unidade: "+item.unit].filter(Boolean);const gaps=(item.metadataGaps||[]).map(key=>({source:"origem",sourceType:"tipo de fonte",method:"método",capturedAt:"data de registro",responsible:"responsável"}[key]||key));return `<div class="ei-quality-item"><span><strong>${esc(item.label)}</strong><br><small>${esc(item.section)}${details.length?" · "+esc(details.join(" · ")):""}${gaps.length?" · Pendente: "+esc(gaps.join(", ")): ""}</small></span><b class="${item.status==="complete"?"ei-good":"ei-warn"}">${labels[item.status]||item.status}</b></div>`;}).join("");
   return quality;
  };
  const modelStatus=app.querySelector("#ei-model-status");
  modelStatus.innerHTML=ENGINEERING_MODELS.map(model=>`<div class="ei-model-row"><span><strong>${esc(model.name)}</strong><br><small>${esc(model.domain)}</small></span><b class="ei-warn">Não implementado</b></div>`).join("");
  const updateCosts=()=>{
   const data=Object.fromEntries(new FormData(form).entries());
   const economics=calculateEconomics(data);
   const {currentTotal:total,currentTons:tons,alternativeTotal:altTotal,alternativeTons:altTons,comparable,deltaPerTon:delta,percentageChange:pct,currentCostComplete,alternativeCostComplete,currentMissingCostFields,alternativeMissingCostFields,basisDifferences}=economics;
   updateEngineeringReadiness();
   updateGeomechanicalPreview();
   updateFragmentationPreview();
   costArea.innerHTML=`<div class="ei-metric"><small>${currentCostComplete?"Custo total informado":"Subtotal parcial — custos pendentes"}</small><strong>${total===null?"—":money(total)}</strong></div><div class="ei-metric"><small>Custo por tonelada</small><strong>${economics.currentPerTon===null?"Não calculável":money(economics.currentPerTon)+"/t"}</strong></div><div class="ei-metric"><small>Base de produção</small><strong>${tons>0?number(tons)+" t":"Pendente"}</strong></div><div class="ei-notice"><strong>Composição do cenário atual:</strong> ${(currentCostComplete?"todas as categorias foram informadas.":"categorias pendentes: "+currentMissingCostFields.join(", ")+". Informe zero quando a categoria não se aplicar; campo vazio não será considerado custo zero.")+" Base atual — período: "+(data.periodoCusto||"não informado")+" · escopo: "+(data.escopoCusto||"não informado")+" · critério: "+(data.criterioCusto||"não informado")+"."}</div>`;
   scenarioArea.innerHTML=`<div class="ei-metric"><small>${alternativeCostComplete?"Custo total alternativo":"Subtotal alternativo parcial"}</small><strong>${altTotal===null?"—":money(altTotal)}</strong></div><div class="ei-metric"><small>Custo alternativo por tonelada</small><strong>${economics.alternativePerTon===null?"Não calculável":money(economics.alternativePerTon)+"/t"}</strong></div><div class="ei-metric"><small>Variação por tonelada</small><strong>${comparable?(delta>0?"+":"")+money(delta)+"/t ("+(pct===null?"% não calculável":(pct>0?"+":"")+number(pct)+"%")+")":"Não comparável"}</strong></div><div class="ei-notice"><strong>Base de comparação:</strong> ${comparable?"custos completos, toneladas e bases declaradas coincidentes.": "pendências: "+[...(!alternativeCostComplete?["categorias alternativas: "+alternativeMissingCostFields.join(", ")]:[]),...basisDifferences.map(item=>item.key+": atual "+(item.current||"não informado")+" / alternativa "+(item.alternative||"não informado"))].join("; ")+". A variação não será calculada até que as bases sejam equivalentes."}</div>`;
  };
  form.querySelectorAll("input,select,textarea").forEach(el=>{el.addEventListener("input",updateCosts);el.addEventListener("change",updateCosts);});
  updateCosts();
  form.onsubmit=async event=>{
   event.preventDefault();
   const data=Object.fromEntries(new FormData(form).entries());
   const validationErrors=validateNumericInputs(data);
   const validationBox=app.querySelector("#ei-validation-errors");
   if(validationBox){validationBox.innerHTML=validationErrors.length?`<div class="ei-notice" role="alert"><strong>Corrija os campos numéricos:</strong><ul>${validationErrors.map(error=>`<li>${esc(error)}</li>`).join("")}</ul></div>`:"";}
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
   const economics=calculateEconomics(data);
   const {currentTotal:total,currentTons:tons,alternativeTotal:altTotal,alternativeTons:altTons,currentPerTon:atualPorTonelada,alternativePerTon:alternativaPorTonelada,comparable:comparavel,deltaPerTon:variacaoPorTonelada,percentageChange:variacaoPercentual}=economics;
   const dims=["altura","extensao","largura"];
   const missing=dims.filter(id=>!(Number(data[id])>0));
   const completeness=[
    ["Identificação",Boolean(data.projeto||data.bancada)],
    ["Caracterização geológica",Boolean(data.litologia&&data.maciço)],
    ["Geometria",missing.length===0],
    ["Perfuração",Boolean(data.diametro&&data.equipamento&&Number(data.profundidade)>0)],
    ["Histórico",modo==="embocamento"?Boolean(data.descricao||data.historico):Boolean(data.numeroFogos||data.historico)],
    ["Custos",economics.currentCostComplete&&economics.currentPerTon!==null]
   ];
   const percent=Math.round(completeness.filter(x=>x[1]).length/completeness.length*100);
   const documentControl=createDocumentControl(data,new Date().toISOString());
   const report={...data,controleDocumental:documentControl,qualidadeDados:qualityAssessment,validacaoFragmentacao:fragmentationValidation,validacaoGeomecanica:geomechanicalValidation,integracaoDados,fontesRelacionadas:{...fontesSelecionadas},_id:"ei-"+Date.now()+"-"+Math.random().toString(36).slice(2),modo,nivel,dataAnalise:documentControl.createdAt,custoTotal:total,custoPorTonelada:atualPorTonelada,custoAlternativo:altTotal,custoAlternativoPorTonelada:alternativaPorTonelada,indicadoresEconomicos:economics,comparacaoEconomica:comparavel?{atualPorTonelada,alternativaPorTonelada,variacaoPorTonelada,variacaoPercentual,bases:economics.currentBasis,criterio:"custos completos, massas e bases declaradas equivalentes"}:null,volumeGeometrico:calculateGeometricReference(data),completude:percent,pendencias:missing};
   ultimoRelatorio=report;
   const out=app.querySelector("#ei-output");
   out.classList.remove("ei-hidden");out.classList.add("ei-report");
   out.innerHTML=`<div class="app-section-heading"><div><span class="app-eyebrow">RESULTADO DA ANÁLISE</span><h2>Relatório preliminar — ${esc(data.bancada||data.projeto||"Sem identificação")}</h2><p>${modo==="embocamento"?"Embocamento · sem histórico consolidado":"Bancada em operação"} · ${nivel==="avancado"?"Modo avançado":"Modo simplificado"}</p></div><span class="app-status-tag">${percent}% dos grupos de dados preenchidos</span></div>
    <h3>Governança e controle documental</h3>
    <p>Documento v${documentControl.documentVersion} · Revisão ${documentControl.revision} · Identificador: ${esc(report._id)}.</p>
    <p>Responsável pela análise: ${esc(documentControl.responsible||"Não informado")}. Revisor técnico: ${esc(documentControl.reviewer||"Não informado")}. Situação: <strong>${esc(documentControl.reviewStatus)}</strong>.</p>${documentControl.reviewStatusWarning?`<div class="ei-notice">${esc(documentControl.reviewStatusWarning)}</div>`:""}
    <p>Referência da revisão: ${esc(documentControl.reviewReference||"Não informada")}. Registro inicial: ${new Date(documentControl.createdAt).toLocaleString("pt-BR")}.</p>
    <p>Trilha de auditoria: ${documentControl.auditTrail.map(item=>esc(item.event)+" — "+esc(item.actor||"Não identificado")+" — "+new Date(item.timestamp).toLocaleString("pt-BR")).join("; ")}.</p>
    <p>Este controle não equivale a assinatura digital, validação independente ou autorização operacional.</p>
    <div class="ei-result-grid"><div class="ei-metric"><small>Completude dos dados</small><strong>${percent}%</strong></div><div class="ei-metric"><small>${economics.currentCostComplete?"Custo total informado":"Subtotal parcial — composição pendente"}</small><strong>${total===null?"Não informado":money(total)}</strong></div><div class="ei-metric"><small>Custo por tonelada</small><strong>${atualPorTonelada===null?"Não calculável":money(atualPorTonelada)+"/t"}</strong></div></div>
    <div class="ei-notice"><strong>Diagnóstico:</strong> ${percent===100?"Os grupos mínimos desta triagem estão preenchidos; isso não equivale a validação técnica.":"Há dados faltantes ou insuficientes. Complete os itens pendentes antes de considerar qualquer comparação técnica."} ${missing.length?"Geometria incompleta: "+missing.join(", ")+".":""}</div>
    <h3>Verificação de dados</h3><ul>${completeness.map(([label,ok])=>`<li class="${ok?"ei-good":"ei-warn"}">${ok?"✓":"○"} ${label}: ${ok?"informação registrada":"informação pendente / insuficiente"}</li>`).join("")}</ul>
    ${renderDataProvenance(qualityAssessment)}
    ${renderEngineeringAudit(auditAssessment)}
    <h3>Qualidade e rastreabilidade dos dados</h3><p>Estado: <strong>${qualityAssessment.readiness==="insuficiente"?"Dados insuficientes":qualityAssessment.readiness==="revisao_necessaria"?"Revisão necessária":"Pronto para revisão"}</strong>. Campos obrigatórios registrados: ${qualityAssessment.completeRequired}/${qualityAssessment.required}. Pendências bloqueantes: ${qualityAssessment.blockingCount}. A avaliação verifica preenchimento, unidade e origem declarada; não certifica a veracidade das medições.</p>
    <h3>Indicadores descritivos</h3><ul><li>Litologia: ${esc(data.litologia||"Não informada")}</li><li>Condição do maciço: ${esc(data.maciço||"Não informada")}</li><li>Altura informada: ${esc(data.altura||"—")} m</li><li>Diâmetro existente: ${esc(data.diametro||"—")}</li><li>Malha atual declarada: ${esc(data.malhaAtual||"Não informada")}</li><li>Volume geométrico de referência: ${report.volumeGeometrico?number(report.volumeGeometrico)+" m³ (produto das dimensões informadas; não representa volume efetivamente desmontável)":"Não calculável com os dados informados"}</li></ul>
    <h3>Caracterização geológica e geomecânica observada</h3><p>${geomechanicalValidation.hasCharacterization?"Alteração: "+esc(data.alteracaoRocha||"Não informada")+". Água: "+esc(data.condicaoAguaGeomecanica||"Não informada")+". Estruturas: "+esc(data.tipoDescontinuidade||"Não informadas")+". RQD: "+esc(data.rqdObservado||"—")+"%. UCS: "+esc(data.ucsObservada||"—")+" MPa. Espaçamento: "+esc(data.espacamentoDescontinuidades||"—")+" m. Persistência: "+esc(data.persistenciaDescontinuidades||"—")+" m. Abertura: "+esc(data.aberturaDescontinuidades||"—")+" mm. Mergulho: "+esc(data.mergulhoDescontinuidades||"—")+"°. Direção: "+esc(data.direcaoMergulho||"—")+"°. Preenchimento: "+esc(data.preenchimentoDescontinuidades||"Não informado")+". Método: "+esc(data.metodoCaracterizacao||"Não informado")+". Data: "+esc(data.dataCaracterizacao||"Não informada")+". Fonte: "+esc(data.fonteCaracterizacao||"Não informada")+".":"Nenhuma caracterização geomecânica complementar registrada."} O sistema não calcula RMR, Q, GSI ou outra classificação nesta etapa.</p>\n    <h3>Fragmentação observada</h3><p>${fragmentationValidation.hasMeasurement?"Método: "+esc(data.metodoMedicaoFragmentacao||"Não informado")+". D10: "+esc(data.d10Observado||"—")+" mm; D50: "+esc(data.d50Observado||"—")+" mm; D80: "+esc(data.d80Observado||"—")+" mm. Finos: "+esc(data.percentualFinosObservado||"—")+"%; matacões: "+esc(data.percentualMatacoesObservado||"—")+"%. Amostras: "+esc(data.amostrasFragmentacao||"Não informado")+". Fonte: "+esc(data.fonteMedicaoFragmentacao||"Não informada")+".":"Nenhuma medição granulométrica quantitativa registrada."}</p>\n    <h3>Integração com perfuração e monitoramento sismográfico</h3>
    <p><strong>Perfuração:</strong> ${integracaoDados.perfuracao?"Registro "+esc(integracaoDados.perfuracao.identificacao)+". Equipamento: "+esc(integracaoDados.perfuracao.dados.equipamento||"Não informado")+". Diâmetro: "+esc(integracaoDados.perfuracao.dados.diametro||"—")+". Profundidade registrada: "+esc(integracaoDados.perfuracao.dados.profundidade||"—")+" m. Quantidade: "+esc(integracaoDados.perfuracao.dados.quantidade||"—")+". Validação: "+(integracaoDados.perfuracao.validacao.valid?"sem inconsistências numéricas detectadas":integracaoDados.perfuracao.validacao.errors.map(esc).join("; "))+".":"Nenhum registro de perfuração vinculado."}</p>
    <p><strong>Controle de qualidade:</strong> ${integracaoDados.controleQualidade?"Registro "+esc(integracaoDados.controleQualidade.identificacao)+". Profundidade planejada/executada: "+esc(integracaoDados.controleQualidade.dados.profundidadePlanejada||"—")+" / "+esc(integracaoDados.controleQualidade.dados.profundidadeExecutada||"—")+" m. Quantidade planejada/executada: "+esc(integracaoDados.controleQualidade.dados.quantidadePlanejada||"—")+" / "+esc(integracaoDados.controleQualidade.dados.quantidadeExecutada||"—")+". Conformidade declarada: "+esc(integracaoDados.controleQualidade.dados.conformidade||"Não informada")+".":"Nenhuma inspeção de qualidade vinculada."}</p>
    <p><strong>Sismografia:</strong> ${integracaoDados.sismografia?"Registro "+esc(integracaoDados.sismografia.identificacao)+". PPV: "+esc(integracaoDados.sismografia.dados.ppv||"—")+" mm/s. Frequência: "+esc(integracaoDados.sismografia.dados.frequencia||"—")+" Hz. Distância: "+esc(integracaoDados.sismografia.dados.distancia||"—")+" m. Equipamento: "+esc(integracaoDados.sismografia.dados.sismografo||"Não informado")+". Certificado: "+esc(integracaoDados.sismografia.dados.certificadoCalibracao||"Não informado")+". Critério: "+esc(integracaoDados.sismografia.dados.criterioReferencia||"Não informado")+". "+(integracaoDados.sismografia.validacao.errors.length?"Pendências de consistência: "+integracaoDados.sismografia.validacao.errors.map(esc).join("; "):"Sem inconsistências numéricas detectadas.")+" "+(integracaoDados.sismografia.validacao.warnings.length?"Alertas de rastreabilidade: "+integracaoDados.sismografia.validacao.warnings.map(esc).join("; "):"Metadados essenciais registrados."):"Nenhum monitoramento sismográfico vinculado."}</p>
    <p>Os registros são reproduzidos como dados de origem. A validação verifica consistência e rastreabilidade; não estima vibração, não interpreta conformidade normativa e não recomenda parâmetros operacionais.</p>
    <h4>Série histórica disponível — estatística descritiva</h4>
    <p>Registros disponíveis: ${integracaoDados.historicoSismografia.totalRecords}. Medições completas consideradas: ${integracaoDados.historicoSismografia.measuredRecords}. Excluídas por ausência/inconsistência: ${integracaoDados.historicoSismografia.excludedRecords}.</p>
    <p>PPV (mm/s) — mínimo: ${integracaoDados.historicoSismografia.ppv.min??"—"}; média: ${integracaoDados.historicoSismografia.ppv.average===null?"—":integracaoDados.historicoSismografia.ppv.average.toFixed(2)}; mediana: ${integracaoDados.historicoSismografia.ppv.median===null?"—":integracaoDados.historicoSismografia.ppv.median.toFixed(2)}; máximo: ${integracaoDados.historicoSismografia.ppv.max??"—"}.</p>
    <p>Frequência (Hz): ${integracaoDados.historicoSismografia.frequency.min??"—"} a ${integracaoDados.historicoSismografia.frequency.max??"—"}. Distância sensor-fonte (m): ${integracaoDados.historicoSismografia.distance.min??"—"} a ${integracaoDados.historicoSismografia.distance.max??"—"}.</p>
    <p><strong>Ressalvas:</strong> ${integracaoDados.historicoSismografia.warnings.length?integracaoDados.historicoSismografia.warnings.map(esc).join(" "):"Nenhuma ressalva automática identificada na série."} Os indicadores são descritivos e não permitem, isoladamente, concluir conformidade, causalidade ou equivalência entre desmontes.</p>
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
<h3>Composição econômica e origem dos dados</h3><p>Registro atual vinculado: ${integracaoDados.custosAtuais?esc(integracaoDados.custosAtuais.identificacao)+" · ID "+esc(integracaoDados.custosAtuais.registroId||"não disponível"):"Nenhum lançamento atual vinculado"}. As categorias são reproduzidas sem preencher ausências por estimativa.</p><div class="ei-table-wrap"><table><thead><tr><th>Categoria</th><th>Cenário atual (R$)</th><th>Cenário alternativo (R$)</th></tr></thead><tbody>${COST_FIELDS.map((key,index)=>{const labels={custoPerfuracao:"Perfuração",custoBits:"Bits / ferramentas",custoInsumos:"Explosivos, acessórios e equipamentos",custoCarregamento:"Carregamento",custoTransporte:"Transporte",custoBritagem:"Britagem / processamento",custoRetrabalho:"Matacões / retrabalho",outrosCustos:"Outros custos"};const current=data[key];const alternative=data[ALTERNATIVE_COST_FIELDS[index]];return "<tr><td>"+esc(labels[key]||key)+"</td><td>"+(current===""||current===undefined?"Pendente":money(current))+"</td><td>"+(alternative===""||alternative===undefined?"Pendente":money(alternative))+"</td></tr>";}).join("")}</tbody></table></div><p><strong>Base atual:</strong> período ${esc(data.periodoCusto||"não informado")} · escopo ${esc(data.escopoCusto||"não informado")} · critério ${esc(data.criterioCusto||"não informado")} · produção ${tons>0?number(tons)+" t":"não informada"}.</p><p><strong>Base alternativa:</strong> período ${esc(data.altPeriodo||"não informado")} · escopo ${esc(data.altEscopo||"não informado")} · critério ${esc(data.altCriterioApuracao||"não informado")} · produção ${altTons>0?number(altTons)+" t":"não informada"}.</p><h3>Comparação econômica</h3><p>${comparavel?"Cenário atual: "+money(atualPorTonelada)+"/t. Alternativa ("+esc(data.cenarioNome||"sem identificação")+"): "+money(alternativaPorTonelada)+"/t. Variação: "+(variacaoPorTonelada>0?"+":"")+money(variacaoPorTonelada)+"/t ("+(variacaoPercentual===null?"percentual não calculável":(variacaoPercentual>0?"+":"")+number(variacaoPercentual)+"%") + "). Bases coincidentes: BRL, toneladas, período, escopo e critério de apuração. A comparação não comprova equivalência geológica, operacional ou de desempenho.":"Comparação não calculada. Categorias atuais pendentes: "+economics.currentMissingCostFields.join(", ")+"; categorias alternativas pendentes: "+economics.alternativeMissingCostFields.join(", ")+"; diferenças de base: "+economics.basisDifferences.map(item=>item.key).join(", ")+". Informe zero explicitamente quando uma categoria não se aplicar."}</p><h3>Memória técnica, premissas e referências</h3><p><strong>Objetivo:</strong> ${esc(data.objetivo||"Não informado")}. <strong>Origem predominante dos dados:</strong> ${esc(data.fonteDados||"Não informada")}. <strong>Qualidade declarada:</strong> ${esc(data.confianca||"Não avaliada")}.</p><p><strong>Premissas, limitações e incertezas:</strong> ${esc(data.premissas||"Não registradas")}.</p><p><strong>Modelos selecionados:</strong> ${esc(data.modelos||"Não selecionados")} — modelos catalogados permanecem não implementados nesta versão. <strong>Referências declaradas:</strong> ${esc(data.referencias||"Não informadas")}.</p><p>A aplicabilidade, calibração e validade de cada modelo ainda exigem avaliação técnica específica. As premissas são declarações do usuário e não são verificadas automaticamente pelo sistema.</p>
    <h3>Conclusão preliminar</h3><p>Este relatório organiza as informações fornecidas e os indicadores calculáveis. Não constitui plano de fogo, não prescreve alteração de malha ou diâmetro de bit e não autoriza execução operacional. As alternativas de engenharia devem ser avaliadas por profissional habilitado, com documentação das premissas, riscos, requisitos legais e aprovação formal.</p>
    <div class="ei-actions ei-no-print"><button type="button" class="ei-btn" id="ei-print">Imprimir / salvar PDF</button><button type="button" class="ei-btn secondary" id="ei-save">Salvar análise</button></div>`;
   out.scrollIntoView({behavior:"smooth",block:"start"});
   out.querySelector("#ei-print").onclick=()=>window.print();
   out.querySelector("#ei-save").onclick=async buttonEvent=>{
    const button=buttonEvent.currentTarget;button.disabled=true;button.textContent="Salvando...";
    const saveEvent={event:"Registro salvo",actor:documentControl.responsible||"Usuário autenticado",timestamp:new Date().toISOString()};documentControl.auditTrail.push(saveEvent);try{await salvarRegistro(report);button.textContent="Análise salva";}catch(error){documentControl.auditTrail.pop();button.disabled=false;button.textContent="Tentar salvar novamente";alert("Não foi possível salvar a análise: "+error.message);}
   };
  };
  const historyEl=app.querySelector("#ei-history");
  historyEl.innerHTML=historico.length?historico.slice().reverse().map(item=>`<div class="ei-history-item"><span><strong>${esc(item.bancada||item.projeto||"Análise sem nome")}</strong><br><small>${esc(item.modo||"")} · ${esc(item.nivel||"")} · ${item.dataAnalise?new Date(item.dataAnalise).toLocaleString("pt-BR"):""}</small></span><b>${item.completude??0}%</b></div>`).join(""):'<p class="app-empty">Nenhuma análise salva ainda.</p>';
 };
 render();
}
