import {REQUEST_MODULE,REQUEST_FIELDS} from "./service-request.js";
import {mountServiceRequests} from "./service-request-ui.js";
import {VOLUME_MODULE,VOLUME_FIELDS} from "./volumetry.js";
import {mountVolumeProjectStart} from "./volumetry-project-start.js";
import "./project-profile.css";
import {PROJECT_FIELDS,archiveProject,projectArchived,projectDeletionDependencies,projectRecord,projectDate} from "./project-profile.js";
import {mountProjectForm,mountProjectList,projectOverview} from "./project-profile-ui.js";
import "./quality-inspection.css";
import "./post-blast.css";
import {POST_MODULE,POST_SOURCES,isPostInspection,postSources} from "./post-blast-inspection.js";
import {mountPostBlast} from "./post-blast-ui.js";
import {registerPwaUpdate} from "./pwa-update.js";
import {setupWorkspaceShell} from "./workspace-shell.js";
import {mountLegalLibrary} from "./legal-library.js";
registerPwaUpdate();

import { telaCroqui, iniciarCroqui } from "./croqui.js";
import {mountComparisonWorkspace} from "./comparison-workspace.js";
import {comparisonSourceOptions,newerComparisonDocument,isPendingPlan} from "./comparison-workflow.js";
import "./comparison-workspace.css";
import {QUALITY_MODULE,isQualityInspection,qualitySources,inspectionSummary} from "./quality-inspection.js";
import {mountQualityInspection} from "./quality-inspection-ui.js";
import {TEAM_MODULE,teamRoster,attendanceRows,mountTeamAttendance,addAttendanceReportSelect} from "./team-attendance.js";
import {COMPARISON_MODULE,COMPARISON_METRICS,comparisonNotice} from "./comparison-record.js";
import { abrirPortal } from "./portal.js";
import { supabase, initialRecoveryRedirect, observePasswordRecovery } from "./supabase.js";
import {registerCustomer,registrationInput,registrationError} from "./customer-registration.js";
import {recoveryEmail,recoveryPassword,recoveryIntent,requestPasswordRecovery,changeRecoveredPassword,closeRecoverySession} from "./password-recovery.js";
import { bdStorage, inicializarArmazenamento } from "./storage.js";
import { iniciarEngenharia } from "./engenharia-inteligente.js";
import {reportScopeRecords, reportPhotos, reportFragmentationRecord, hasCroquiEvidence, REPORT_PRINT_CSS} from "./report-presentation.js";
import {finalReportProject, finalReportChoices, selectFinalReportChoices} from "./final-report-selection.js";
import {prepareReportAssets, installReportPrintControls} from "./report-readiness.js";
import {openModuleReport,moduleRecordHtml} from "./module-report.js";
import {moduleHash,workspaceRoute,scopedRecords} from "./workspace-navigation.js";
import {accountTechnician,bindBenchForm,localDate} from "./bench-registration.js";
import {recordSummary,recordPage} from "./record-list.js";
import {COST_FIELDS,summarizeCosts,costRecordsCsv} from "./cost-record-summary.js";
import {engineeringDraftKey,parseEngineeringDraft} from "./engineering-draft.js";
import {bindPhotoPicker, appendPhotoAttachments} from "./photo-attachments.js";
import {decodeMemberships,mountCommercialWorkspace} from "./commercial-online-workspace.js";
import { OFFLINE_QUEUE_KEY, parseRecordList, persistOperationalChange, enqueuePendingOperation, updatePendingQueue, acknowledgeOperation, markOperationFailed, createQueueSynchronizer, mergeOperationalRecords } from "./record-integrity.js";

const app = document.getElementById("app");
const painel = document.getElementById("painel-original");
const shell = document.querySelector(".bd-layout");
function finishBoot(){const boot=document.getElementById("bd-boot-status");if(boot)boot.hidden=true;}
let usuarioAtual = null;
let perfilAtual = null;
let interfaceIniciada = false;
let workspaceAuthorized = false;
let disposeCommercialWorkspace=null;
let validatedLegacyAdmin=null;
function closeCommercialWorkspace(){if(disposeCommercialWorkspace){disposeCommercialWorkspace();disposeCommercialWorkspace=null;}document.getElementById("bd-commercial-workspace")?.remove();}
const DEMO_MODE = (()=>{try{return sessionStorage.getItem("bd-demo-active")==="1";}catch{return false;}})();
const PROFILE_CACHE_PREFIX = "blast-design-profile-";
const RECOVERY_MARKER="bd:recovery-pending";
let recoveryPending=initialRecoveryRedirect||recoveryIntent(location),recoveryActor=null,recoveryUpdated=false,recoveryNotice="";
try{recoveryPending=recoveryPending||sessionStorage.getItem(RECOVERY_MARKER)==="1";}catch{}
function markRecoveryPending(value){
 recoveryPending=value;
 try{if(value)sessionStorage.setItem(RECOVERY_MARKER,"1");else sessionStorage.removeItem(RECOVERY_MARKER);}catch{}
}
function clearRecoveryLocation(){
 const u=new URL(location.href);
 if(u.searchParams.get("recuperar")==="1")u.searchParams.delete("recuperar");
 if(recoveryIntent({hash:u.hash}))u.hash="";
 history.replaceState(null,"",u.pathname+u.search+u.hash);
}
if(recoveryPending&&!DEMO_MODE)markRecoveryPending(true);
function falhaDeConexao(error){
 const msg=String(error?.message||error||"").toLowerCase();
 return !navigator.onLine || error instanceof TypeError || /failed to fetch|network|offline|fetch failed|internet|connection|conexão/.test(msg);
}
function lerFilaOffline(){return parseRecordList(bdStorage.getItem(OFFLINE_QUEUE_KEY));}
async function enfileirarOperacao(operacao){
 await enqueuePendingOperation(bdStorage,usuarioAtual?.id,operacao);
 atualizarStatusConexao();
}
async function enviarOperacao(item,ownerId){
 if(usuarioAtual?.id!==ownerId||validatedLegacyAdmin!==ownerId)throw new Error("Sessão alterada.");
 let resposta;
 if(item.entity==="engineering-library"){
  resposta=item.action==="delete"
   ? await supabase.from("bd_engineering_library").update({is_active:false,updated_at:new Date().toISOString()}).eq("id",item.id).eq("owner_id",ownerId)
   : await supabase.from("bd_engineering_library").upsert({...item.data,owner_id:ownerId,updated_at:new Date().toISOString()});
 }else{
  resposta=item.action==="delete"
   ? await supabase.from("bd_operational_records").delete().eq("id",item.id).eq("owner_id",ownerId)
   : await supabase.from("bd_operational_records").upsert({id:item.data._id,owner_id:ownerId,module:item.name,project_id:item.data._projectId||null,payload:item.data});
 }
 if(resposta.error)throw resposta.error;
}
const executarSincronizacao=createQueueSynchronizer({
 read:lerFilaOffline,
 acknowledge:item=>updatePendingQueue(bdStorage,queue=>acknowledgeOperation(queue,item)),
 fail:(item,reason)=>updatePendingQueue(bdStorage,queue=>markOperationFailed(queue,item,reason)),
 send:enviarOperacao,isOnline:()=>navigator.onLine,currentOwner:()=>usuarioAtual?.id,isNetworkError:falhaDeConexao
});
async function sincronizarFilaOffline(){
 if(DEMO_MODE||!navigator.onLine||!usuarioAtual?.id||validatedLegacyAdmin!==usuarioAtual.id)return;
 try{await executarSincronizacao(usuarioAtual.id);}
 catch(error){console.error("BLAST 360: fila local preservada; não foi possível confirmar a sincronização.",error);}
 atualizarStatusConexao();
}
function atualizarStatusConexao(mensagem){
 const el=document.getElementById("bd-connection-status");if(!el)return;
 let pendentes;
 try{pendentes=lerFilaOffline().filter(item=>item.ownerId===usuarioAtual?.id);}
 catch{el.textContent="● Armazenamento local requer atenção · fila preservada";el.dataset.state="pending";return;}
 const bloqueados=pendentes.filter(item=>item.lastFailure==="schema"||item.lastFailure==="server").length;
 if(!navigator.onLine){el.textContent="● Offline · "+pendentes.length+" operação(ões) pendente(s)";el.dataset.state="offline";}
 else if(pendentes.length){el.textContent="● "+pendentes.length+" pendente(s)"+(bloqueados?" · sincronização requer revisão":" · clique para tentar sincronizar");el.dataset.state="pending";}
 else{el.textContent="● Online · "+(mensagem||"sem operações pendentes");el.dataset.state="online";}
}
const CAMPOS = {
  [REQUEST_MODULE]: REQUEST_FIELDS,
  [VOLUME_MODULE]: VOLUME_FIELDS,
  "Projetos": [...PROJECT_FIELDS.map(([key,label])=>[key,label]),["fotos","Fotos e anexos","photos"]],
  "Bancadas": [
   ["codigo","Código / identificação da bancada"],["projeto","Projeto relacionado"],["frente","Frente / setor / praça de trabalho"],["data","Data da caracterização","date"],["responsavel","Técnico responsável pela inspeção"],
   ["material","Litologia / tipo de rocha","select",["Basalto","Granito","Arenito","Calcário","Gnaisse","Quartzito","Minério","Material misto","Outro / não identificado"]],
   ["descricaoMaterial","Descrição do material e variações litológicas","textarea"],["grauAlteracao","Grau de alteração da rocha","select",["Sã","Pouco alterada","Medianamente alterada","Muito alterada","Completamente alterada / solo residual","Variável ao longo da bancada"]],
   ["resistencia","Condição / resistência aparente","select",["Muito competente","Competente","Moderadamente competente","Pouco competente","Friável / desagregável","Heterogênea"]],
   ["altura","Altura da bancada (m)","number"],["extensao","Extensão / comprimento da frente (m)","number"],["largura","Largura da praça / plataforma (m)","number"],["azimute","Azimute / orientação da frente (°)","number"],["anguloFace","Ângulo aparente da face (°)","number"],["larguraBerma","Largura da berma / praça (m)","number"],
   ["condicaoFace","Condição geral da face livre","select",["Regular e contínua","Irregular","Escalonada","Côncava","Convexa","Parcialmente obstruída","Sem face livre definida"]],
   ["trincas","Presença de trincas","select",["Não","Sim","Não avaliado"]],["detalheTrincas","Localização, direção, abertura e intensidade das trincas","textarea"],
   ["fraturas","Presença de fraturas / juntas","select",["Não identificadas","Poucas","Moderadas","Intensas","Muito fraturada","Não avaliado"]],["orientacaoFraturas","Orientação / mergulho / espaçamento das descontinuidades","textarea"],
   ["falhas","Presença de falhas, planos de fraqueza ou contatos geológicos","select",["Não identificados","Sim","Não avaliado"]],["detalheFalhas","Descrição e localização das falhas / contatos","textarea"],
   ["materialPe","Material solto ou acumulado no pé da bancada","select",["Ausente","Pouco","Moderado","Elevado","Não avaliado"]],["detalhePe","Descrição, altura aproximada e extensão do material no pé","textarea"],
   ["matacos","Presença de matacos / blocos soltos","select",["Não","Sim - isolados","Sim - diversos","Concentração significativa","Não avaliado"]],["detalheMatacos","Localização, dimensões aproximadas e condição dos matacos","textarea"],
   ["degraus","Presença de degraus / ressaltos / irregularidades na face","select",["Não","Sim - pequenos","Sim - moderados","Sim - acentuados","Não avaliado"]],["detalheDegraus","Altura, posição e extensão dos degraus ou ressaltos","textarea"],
   ["crista","Condição da crista da bancada","select",["Regular","Irregular","Com trincas","Com blocos soltos","Com material acumulado","Rebaixada / abatida","Não avaliado"]],["condicaoPe","Condição do pé / linha de base","select",["Regular","Irregular","Com material acumulado","Com blocos / matacos","Com água / lama","Não avaliado"]],
   ["agua","Presença de água / umidade","select",["Seca","Úmida","Infiltração pontual","Água acumulada","Fluxo contínuo","Não avaliado"]],["detalheAgua","Localização e intensidade da água / infiltração","textarea"],
   ["relevo","Relevo e topografia da praça","select",["Plano","Leve inclinação","Inclinação moderada","Muito irregular","Com depressões / elevações","Escalonado"]],["detalheRelevo","Descrever desníveis, inclinações e variações de cota","textarea"],
   ["obstrucoes","Interferências / obstruções na área","select",["Não identificadas","Equipamentos","Estruturas / instalações","Rede elétrica / tubulações","Drenagens / valetas","Acessos / vias","Outras"]],["detalheObstrucoes","Descrever interferências, distâncias e localização","textarea"],
   ["acesso","Condição de acesso e circulação","select",["Adequada","Restrita","Precária","Bloqueada / interditada","Não avaliado"]],
   ["observacoes","Parecer técnico / observações complementares","textarea"],["fotos","Fotos da bancada e dos pontos observados","photos"]
  ],
  "Perfuração": [["bancada","Bancada"],["data","Data","date"],["equipamento","Equipamento/perfuratriz"],["diametro","Diâmetro (pol.)"],["profundidade","Profundidade (m)","number"],["quantidade","Quantidade de furos","number"],["responsavel","Responsável"],["observacoes","Observações","textarea"],["fotos","Fotos da perfuração","photos"]],
  "Controle de Qualidade da Perfuração": [
   ["bancada","Bancada / identificação da frente"],["data","Data da inspeção","date"],["responsavel","Responsável pela conferência"],["equipamento","Equipamento / perfuratriz"],["diametro","Diâmetro nominal do furo (pol.)","number"],
   ["identificacaoFuro","Identificação / numeração dos furos"],["quantidadePlanejada","Quantidade de furos planejada","number"],["quantidadeExecutada","Quantidade de furos executada","number"],
   ["profundidadePlanejada","Profundidade planejada (m)","number"],["profundidadeExecutada","Profundidade medida (m)","number"],
   ["afastamentoPlanejado","Afastamento planejado (m)","number"],["espacamentoPlanejado","Espaçamento planejado (m)","number"],
   ["inclinacaoPlanejada","Inclinação planejada (°)","number"],["inclinacaoExecutada","Inclinação medida (°)","number"],
   ["azimutePlanejado","Azimute planejado (°)","number"],["azimuteExecutado","Azimute medido (°)","number"],
   ["posicaoColar","Conferência da posição do colarinho"],["desvioColarinho","Desvio observado no colarinho (cm)","number"],
   ["condicaoFuro","Condição interna do furo","select",["Livre / desobstruído","Parcialmente obstruído","Obstruído","Com água","Não verificado"]],
   ["integridadeBoca","Condição da boca do furo","select",["Íntegra","Com desmoronamento","Com material solto","Não avaliada"]],
   ["conformidade","Resultado da inspeção","select",["Conforme","Conforme com ressalvas","Não conforme","Aguardando medição"]],
   ["naoConformidade","Desvios / não conformidades identificados","textarea"],["acaoCorretiva","Ação corretiva ou recomendação","textarea"],
   ["observacoes","Observações técnicas da inspeção","textarea"],["fotos","Fotos e evidências da perfuração","photos"]
  ],
  "Comparativo Planejado × Executado": [["bancada","Bancada / identificação da frente"],["data","Data da comparação","date"],["responsavel","Responsável pela conferência"],["quantidadePlanejada","Quantidade de furos planejada","number"],["profundidadeMediaPlanejada","Profundidade média planejada (m)","number"],["afastamentoPlanejado","Afastamento planejado (m)","number"],["espacamentoPlanejado","Espaçamento planejado (m)","number"],["alturaPlanejada","Altura de bancada planejada (m)","number"],["quantidadeExecutada","Quantidade de furos executada","number"],["profundidadeMediaExecutada","Profundidade média executada (m)","number"],["afastamentoExecutado","Afastamento executado / medido (m)","number"],["espacamentoExecutado","Espaçamento executado / medido (m)","number"],["alturaExecutada","Altura de bancada executada / medida (m)","number"],["observacoes","Análise técnica, divergências e recomendações","textarea"]],
  "Carregamento": [["bancada","Bancada"],["data","Data","date"],["responsavel","Responsável"],["produto","Produto/material"],["quantidade","Quantidade de furos","number"],["observacoes","Registro técnico / observações","textarea"],["fotos","Fotos do carregamento","photos"]],
  "Pós-Detonação": [
   ["bancada","Bancada / identificação da frente"],["data","Data da detonação","date"],["hora","Horário da detonação","time"],["responsavel","Responsável pelo registro"],
   ["litologia","Litologia predominante","select",["Basalto","Granito","Arenito","Calcário","Gnaisse","Quartzito","Minério","Material misto","Outro / não identificado"]],
   ["fragmentacao","Resultado visual da fragmentação","select",["Muito fina","Fina","Adequada ao objetivo","Grosseira","Heterogênea","Não avaliada"]],
   ["distribuicao","Descrição da distribuição granulométrica e presença de matacos","textarea"],
   ["deslocamento","Deslocamento / acomodação da pilha","select",["Adequado","Parcial","Insuficiente","Excessivo","Não avaliado"]],
   ["piso","Condição do piso após o desmonte","select",["Regular","Irregular","Com repé","Com material espalhado","Não avaliado"]],
   ["backbreak","Condição da crista / ocorrência de backbreak","select",["Não observado","Leve","Moderado","Significativo","Não avaliado"]],
   ["projecao","Projeção de fragmentos observada","select",["Não observada","Dentro da área prevista","Além da área prevista","Não avaliada"]],
   
   ["ocorrencia","Ocorrências ou anomalias observadas","select",["Nenhuma identificada","Ocorrência identificada - requer avaliação técnica","Registro inconclusivo"]],
   ["observacoes","Observações técnicas e evidências de campo","textarea"],["conclusao","Conclusão / avaliação pós-detonação","textarea"],["fotos","Fotografias do resultado do desmonte","photos"]
  ],
  "Sismografia": [
   ["bancada","Bancada / identificação da frente"],["data","Data do monitoramento","date"],["hora","Horário do evento","time"],["responsavel","Responsável pelo monitoramento"],
   ["sismografo","Fabricante / modelo do sismógrafo"],["numeroSerie","Número de série do equipamento"],["certificadoCalibracao","Certificado de calibração / rastreabilidade"],["validadeCalibracao","Validade da calibração","date"],
   ["pontoMonitoramento","Identificação do ponto de monitoramento"],["distancia","Distância entre detonação e sensor (m)","number"],["coordenadas","Coordenadas / localização do sensor"],
   ["ppv","Velocidade de vibração de pico - PPV (mm/s)","number"],["frequencia","Frequência dominante (Hz)","number"],["componenteTransversal","Componente transversal (mm/s)","number"],["componenteVertical","Componente vertical (mm/s)","number"],["componenteLongitudinal","Componente longitudinal (mm/s)","number"],
   ["criterioReferencia","Critério / limite de referência utilizado"],["resultado","Resultado da avaliação","select",["Dentro do critério informado","Acima do critério informado","Aguardando avaliação","Não avaliado"]],
   ["observacoes","Observações técnicas / condições do monitoramento","textarea"],["fotos","Registros, gráficos e evidências do monitoramento","photos"]
  ],
  "Gestão de Custos": [
   ["bancada","Bancada / identificação da frente"],["data","Data do lançamento","date"],["periodo","Período de referência"],["responsavel","Responsável pelo lançamento"],
   ["custoPerfuracao","Custo de perfuração (R$)","number"],["custoExplosivos","Custo dos explosivos (R$)","number"],["custoAcessorios","Custo dos acessórios (R$)","number"],["custoCarregamento","Custo de carregamento / mão de obra (R$)","number"],["custoEquipamentos","Custo de equipamentos (R$)","number"],["custoTransporte","Custo de transporte (R$)","number"],["outrosCustos","Outros custos operacionais (R$)","number"],
   ["producaoToneladas","Produção / massa desmontada (t)","number"],
   ["criterioApuracao","Critério utilizado na apuração dos custos","textarea"],["observacoes","Observações / justificativas / documentos de referência","textarea"],["fotos","Notas, comprovantes e evidências","photos"]
  ],
  "Equipe": [["nome","Nome do colaborador"],["funcao","Função"],["documentoIdentificacao",'Documento de identificação "CPF/RG"',"digits"]],
  "Configurações": [["empresa","Empresa/unidade padrão"],["responsavel","Responsável padrão"],["unidade","Unidade de medida"],["emailRelatorios","E-mail para receber cópias dos PDFs","email"],["observacoes","Observações","textarea"]]
};

const DESCRICOES_MODULO = {
 "Projetos":"Identificação do empreendimento, cliente e responsabilidade técnica.",
 "Bancadas":"Caracterização da frente de lavra e das condições da bancada.",
 "Perfuração":"Registro da execução e dos parâmetros de perfuração.",
 "Controle de Qualidade da Perfuração":"Inspeção dos parâmetros planejados e medidos, conformidade e desvios da execução.",
 "Comparativo Planejado × Executado":"Compare o planejamento informado com os valores executados registrados no Croqui de Perfuração.",
 "Carregamento":"Registro operacional vinculado à bancada e à equipe responsável.",
 "Pós-Detonação":"Registro técnico dos resultados observados após o desmonte, com evidências, monitoramento e avaliação.",
 "Sismografia":"Registro dos monitoramentos de vibração, identificação dos equipamentos, pontos de medição, PPV, frequência e evidências.",
 "Gestão de Custos":"Lançamento e acompanhamento dos custos operacionais de perfuração, carregamento, explosivos, equipamentos e produção.",
 "Equipe":"Cadastro de funcionários e presença por operação.",
 "Configurações":"Preferências gerais e identificação da unidade de trabalho."
};
const GRUPOS_FORMULARIO = {
 "Projetos":[
  {titulo:"Identificação do projeto",ajuda:"Dados principais do empreendimento.",ids:["nome","cliente","unidade"]},
  {titulo:"Responsabilidade e planejamento",ajuda:"Responsável técnico e data de referência.",ids:["responsavel","data"]},
  {titulo:"Descrição e anexos",ajuda:"Contexto e referências visuais, quando necessário.",ids:["descricao","fotos"]}
 ],
 "Bancadas":[
  {titulo:"Identificação e responsabilidade",ajuda:"Identificação da frente, vínculo com o projeto e responsável pela caracterização.",ids:["codigo","projeto","frente","data","responsavel"]},
  {titulo:"Caracterização geológica e geomecânica",ajuda:"Litologia, alteração, competência do maciço e descrição das unidades presentes.",ids:["material","descricaoMaterial","grauAlteracao","resistencia"]},
  {titulo:"Geometria e configuração da bancada",ajuda:"Dimensões, orientação da frente e geometria observada em campo.",ids:["altura","extensao","largura","azimute","anguloFace","larguraBerma"]},
  {titulo:"Face livre e descontinuidades",ajuda:"Condição da face, trincas, fraturas, juntas, falhas e planos de fraqueza.",ids:["condicaoFace","trincas","detalheTrincas","fraturas","orientacaoFraturas","falhas","detalheFalhas"]},
  {titulo:"Condições da crista, pé e blocos",ajuda:"Material acumulado, matacos, blocos soltos e irregularidades da bancada.",ids:["materialPe","detalhePe","matacos","detalheMatacos","degraus","detalheDegraus","crista","condicaoPe"]},
  {titulo:"Relevo, água e interferências",ajuda:"Topografia da praça, drenagem, umidade, obstáculos e condições de acesso.",ids:["agua","detalheAgua","relevo","detalheRelevo","obstrucoes","detalheObstrucoes","acesso"]},
  {titulo:"Parecer técnico e documentação",ajuda:"Registro de condições relevantes, ressalvas e evidências fotográficas.",ids:["observacoes","fotos"]}
  ],
 "Perfuração":[
  {titulo:"Identificação da operação",ajuda:"Bancada, data, equipamento e responsável.",ids:["bancada","data","equipamento","responsavel"]},
  {titulo:"Parâmetros registrados",ajuda:"Dados medidos ou registrados em campo.",ids:["diametro","profundidade","quantidade"]},
  {titulo:"Observações e anexos",ajuda:"Notas e registros fotográficos da execução.",ids:["observacoes","fotos"]}
 ],
 "Controle de Qualidade da Perfuração":[
  {titulo:"Identificação da inspeção",ajuda:"Identifique a bancada, a data, o responsável e o equipamento inspecionado.",ids:["bancada","data","responsavel","equipamento","diametro","identificacaoFuro"]},
  {titulo:"Quantidade e profundidade",ajuda:"Compare a quantidade de furos e as profundidades planejadas com os valores executados e medidos.",ids:["quantidadePlanejada","quantidadeExecutada","profundidadePlanejada","profundidadeExecutada"]},
  {titulo:"Geometria e alinhamento",ajuda:"Registre os parâmetros geométricos previstos e as medições realizadas em campo.",ids:["afastamentoPlanejado","espacamentoPlanejado","inclinacaoPlanejada","inclinacaoExecutada","azimutePlanejado","azimuteExecutado","posicaoColar","desvioColarinho"]},
  {titulo:"Condição e conformidade",ajuda:"Avalie a condição dos furos e classifique o resultado da inspeção.",ids:["condicaoFuro","integridadeBoca","conformidade"]},
  {titulo:"Desvios, ações e evidências",ajuda:"Documente não conformidades, recomendações e fotografias.",ids:["naoConformidade","acaoCorretiva","observacoes","fotos"]}
 ],
 "Carregamento":[
  {titulo:"Identificação da operação",ajuda:"Bancada, data e responsável pelo registro.",ids:["bancada","data","responsavel"]},
  {titulo:"Dados do registro",ajuda:"Produto/material e quantidade informada.",ids:["produto","quantidade"]},
  {titulo:"Observações e anexos",ajuda:"Documentação complementar do acompanhamento.",ids:["observacoes","fotos"]}
 ],
 "Pós-Detonação":[
  {titulo:"Identificação do desmonte",ajuda:"Identifique a bancada, a data, o horário e o responsável pelo registro.",ids:["bancada","data","hora","responsavel","litologia"]},
  {titulo:"Avaliação da fragmentação e pilha",ajuda:"Registre somente as condições observadas após o desmonte.",ids:["fragmentacao","distribuicao","deslocamento","piso"]},
  {titulo:"Condições da frente e projeção",ajuda:"Documente as condições visuais observadas na crista e na área do desmonte.",ids:["backbreak","projecao","ocorrencia"]},
  
  {titulo:"Parecer técnico e evidências",ajuda:"Registre a avaliação, as observações e as fotografias do resultado.",ids:["observacoes","conclusao","fotos"]}
 ],
 "Comparativo Planejado × Executado":[
  {titulo:"Identificação da comparação",ajuda:"Identifique a bancada, a data e o responsável pela conferência.",ids:["bancada","data","responsavel"]},
  {titulo:"Planejado — preenchimento manual",ajuda:"Informe os valores originalmente planejados, sem copiar o croqui executado.",ids:COMPARISON_METRICS.map(x=>x.planned)},
  {titulo:"Executado — dados do croqui",ajuda:"Valores recuperados do croqui selecionado; confira a origem antes de salvar.",ids:COMPARISON_METRICS.map(x=>x.actual)},
  {titulo:"Análise técnica",ajuda:"Registre causas prováveis, impactos, ressalvas e recomendações.",ids:["observacoes"]}
 ],
 "Equipe":[{titulo:"Dados do colaborador",ajuda:"Identificação, função e documento de identificação.",ids:["nome","funcao","documentoIdentificacao"]}],
 "Configurações":[{titulo:"Preferências gerais",ajuda:"Dados padrão do ambiente de trabalho.",ids:["empresa","responsavel","unidade"]},{titulo:"Cópias de segurança dos relatórios",ajuda:"Defina o endereço que receberá as cópias dos PDFs emitidos. Você poderá alterá-lo quando quiser.",ids:["emailRelatorios","observacoes"]}]
};
const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const key = name => "blast-design-registros-"+(usuarioAtual?.id||"legacy")+"-"+name;
let projetoAtivoId=null;
let teamAttendanceUi=null;
function registrosDoProjeto(name){return scopedRecords(ler(name),projetoAtivoId,ler("Projetos"),name);}
function atualizarDashboard(){
 const valores={"metric-projetos":"Projetos","metric-bancadas":"Bancadas","metric-furos":"Perfuração","metric-relatorios":"Carregamento"};
 Object.entries(valores).forEach(([id,nome])=>{const el=document.getElementById(id);if(el)el.textContent=ler(nome).length;});
 const ultima=document.getElementById("metric-ultima-operacao");
 if(ultima){
  const registros=ler("Carregamento").filter(item=>item.data);
  const datas=registros.map(item=>String(item.data)).sort((a,b)=>b.localeCompare(a));
  if(datas.length){const partes=datas[0].split("-");ultima.textContent=partes.length===3?partes.reverse().join("/"):datas[0];}
  else ultima.textContent="Sem registros";
 }
 const qualidade=ler("Controle de Qualidade da Perfuração");
 const comparativos=ler("Comparativo Planejado × Executado");
 const posDetonacao=ler("Pós-Detonação");
 const novas=inspectionSummary(qualidade);
 const qualidadeLabel=document.getElementById("metric-qualidade")?.closest(".bd-kpi-card")?.querySelector("small");if(qualidadeLabel)qualidadeLabel.textContent=novas.inspections+" inspeção(ões) nova(s) · "+novas.open+" ocorrência(s) pendente(s)";
 const metricas={"metric-qualidade":qualidade.length,"metric-conformativos":novas.open,"metric-comparativos":comparativos.length,"metric-posdetonacao":posDetonacao.length,"metric-taxa-conformidade":novas.closed,"metric-inspecoes-avaliadas":novas.inspections};
 Object.entries(metricas).forEach(([id,value])=>{const el=document.getElementById(id);if(el)el.textContent=value;});
}
function marcarNavegacao(name){
 document.querySelectorAll(".bd-nav [data-module],.bd-nav [data-home]").forEach(b=>{const active=name?(b.dataset.module===name):b.hasAttribute("data-home");b.classList.toggle("active",active);if(active)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");});
 const crumb=document.getElementById("breadcrumb-current");if(crumb)crumb.textContent=name||"Dashboard";
}
function mostrarPainel(){projetoAtivoId=null;fragmentationFrame=null;app.innerHTML="";painel.hidden=false;marcarNavegacao(null);atualizarDashboard();window.scrollTo(0,0);}
function voltar(){if(projetoAtivoId){abrirAreaProjeto(projetoAtivoId);return;}if(location.hash.startsWith("#modulo=")){history.back();}else{mostrarPainel();}}
function campo([id,label,type="text",options=[]]){
 if(type==="photos")return `<div class="app-field app-field-upload" data-photo-picker><label><span>${label}</span><input name="fotos" type="file" accept="image/*" multiple></label><small>Escolha as fotos e aguarde a confirmação de que estão prontas. Você pode adicionar outras até o limite de 4.</small><p role="status" data-photo-status></p><div data-photo-list></div></div>`;
 if(type==="textarea")return `<label class="app-field app-field-wide"><span>${label}</span><textarea name="${id}" rows="3" placeholder="Descreva as condições observadas em campo..."></textarea></label>`;
 if(type==="select")return `<label class="app-field"><span>${label}</span><select name="${id}"><option value="">Selecione...</option>${options.map(option=>`<option value="${esc(option)}">${esc(option)}</option>`).join("")}</select></label>`;
 if(type==="digits")return `<label class="app-field"><span>${label}</span><input name="${id}" type="text" inputmode="numeric" autocomplete="off" maxlength="14" placeholder="Digite somente os números" data-digits-only></label>`;
 const step=type==="number"?' step="any" inputmode="decimal"':"";
 return `<label class="app-field"><span>${label}</span><input name="${id}" type="${type}"${step}></label>`;
}
function renderCampos(name,fields,{manualExecution=false}={}){
 const baseGrupos=GRUPOS_FORMULARIO[name]||[{titulo:"Dados do registro",ajuda:"Preencha as informações disponíveis.",ids:fields.map(([id])=>id)}];
 const grupos=manualExecution&&name===COMPARISON_MODULE?baseGrupos.map(g=>g.ids.includes("quantidadeExecutada")?{...g,titulo:"Executado — preenchimento manual",ajuda:"O croqui automático não está disponível neste ambiente comercial. Informe os dados efetivamente registrados."}:g):baseGrupos;
 return grupos.map((grupo,index)=>{
  const itens=fields.filter(([id])=>grupo.ids.includes(id));
  if(!itens.length)return "";
  return `<section class="app-form-section"><div class="app-form-section-head"><span>ETAPA ${String(index+1).padStart(2,"0")}</span><div><h3>${esc(grupo.titulo)}</h3><p>${esc(grupo.ajuda)}</p></div></div><div class="app-grid">${itens.map(campo).join("")}</div></section>`;
 }).join("");
}
async function carregarRegistrosSupabase(){
 if(DEMO_MODE){atualizarStatusConexao("ambiente demonstrativo · dados locais");return;}
 if(!navigator.onLine){atualizarStatusConexao();return;}
 const ownerAtLoad=usuarioAtual?.id;
 if(!ownerAtLoad)return;
 await sincronizarFilaOffline();
 if(usuarioAtual?.id!==ownerAtLoad)return;
 let data;
 try{
  const ownerId=ownerAtLoad;
  data=[];
  for(let offset=0;;offset+=500){
   const resposta=await supabase.from("bd_operational_records").select("id,module,payload").eq("owner_id",ownerId).order("created_at",{ascending:true}).order("id",{ascending:true}).range(offset,offset+499);
   if(resposta.error)throw resposta.error;
   if(usuarioAtual?.id!==ownerId)return;
   data.push(...(resposta.data||[]));
   if((resposta.data||[]).length<500)break;
  }
 }catch(error){if(falhaDeConexao(error)){atualizarStatusConexao();return;}throw error;}

 // Migração legada sem duplicar grandes registros no LocalStorage.
 // O conteúdo antigo é lido diretamente e enviado ao Supabase; nunca criamos
 // cópias integrais em "backup-*" e na chave por usuário (causa do quota exceeded).
 const legacyOwnerKey="blast-design-legacy-records-owner";
 let legacyOwner=null;
 try{legacyOwner=bdStorage.getItem(legacyOwnerKey);}catch{}
 const podeMigrarLegado=!legacyOwner||legacyOwner===usuarioAtual.id;
 let legadoMigradoIntegralmente=true;

 for(const name of [...Object.keys(CAMPOS),"Documentos","Engenharia Inteligente","Engenharia de Fragmentação"]){
  if(usuarioAtual?.id!==ownerAtLoad)return;
  const scopedKey=key(name);
  const legacyKey="blast-design-registros-"+name;
  let localItems=[];
  try{
   const scopedRaw=bdStorage.getItem(scopedKey);
   localItems=parseRecordList(scopedRaw);
  }catch(error){console.warn("BLAST 360: cache inválido preservado para "+name,error);legadoMigradoIntegralmente=false;continue;}
  let legacyItems=[];
  if(podeMigrarLegado){
   try{
    const legacyRaw=bdStorage.getItem(legacyKey);
    if(legacyRaw)legacyItems=JSON.parse(legacyRaw)||[];
    if(!Array.isArray(legacyItems))legacyItems=[];
   }catch(error){
    console.warn("BLAST 360: registro legado de "+name+" não pôde ser interpretado; conteúdo original preservado.",error);
    legadoMigradoIntegralmente=false;
   }
  }
  const idsLocais=new Set(localItems.map(item=>String(item._id||"")));
  for(const item of legacyItems){
   if(!item._id)item._id=(name==="Projetos"?"proj-":"reg-")+Date.now()+"-"+Math.random().toString(36).slice(2);
   if(!idsLocais.has(String(item._id))){localItems.push(item);idsLocais.add(String(item._id));}
  }
  const ownerId=usuarioAtual.id;
  const remoteItems=data.filter(row=>row.module===name).map(row=>({...row.payload,_id:row.id}));
  const remoteIds=new Set(remoteItems.map(item=>String(item._id)));
  let moduloSincronizado=true;
  // Recuperar registros locais de versões anteriores. Nunca recriar uma operação
  // que já esteja na fila (inclusive as exclusões pendentes).
  for(const item of localItems){
   if(usuarioAtual?.id!==ownerAtLoad)return;
   if(!item._id||remoteIds.has(String(item._id))||lerFilaOffline().some(op=>op.ownerId===ownerId&&op.name===name&&String(op.id)===String(item._id)))continue;
   try{await salvarRegistroSupabase(name,item,{sync:false});}
   catch(error){
    moduloSincronizado=false;legadoMigradoIntegralmente=false;
    console.warn("BLAST 360: registro local preservado; recuperação pendente.",error);
   }
  }
  if(usuarioAtual?.id!==ownerAtLoad)return;
  try{
   const keys=[scopedKey,OFFLINE_QUEUE_KEY,...(legacyItems.length&&moduloSincronizado?[legacyKey]:[])];
   await bdStorage.updateItems(keys,current=>{
    const pending=parseRecordList(current[OFFLINE_QUEUE_KEY]).filter(op=>op.ownerId===ownerId&&op.name===name);
    const merged=mergeOperationalRecords(remoteItems,[...localItems,...parseRecordList(current[scopedKey])],pending);
    const updates={[scopedKey]:JSON.stringify(merged)};
    // Só remover dados legados após confirmação atômica da cópia.
    if(legacyItems.length&&moduloSincronizado)updates[legacyKey]=null;
    return updates;
   });
  }catch(error){
   legadoMigradoIntegralmente=false;
   console.warn("BLAST 360: cache original preservado.",error);
  }
 }
 // A biblioteca usa uma tabela própria para não modificar a estrutura dos registros operacionais.
 if(usuarioAtual?.id!==ownerAtLoad)return;
 try{
  let respostaBiblioteca=await supabase.from("bd_engineering_library").select("id,project_id,entry_type,category,name,description,payload,source,revision,revision_history,is_active,created_at,updated_at").order("updated_at",{ascending:false});
  if(respostaBiblioteca.error){
   const message=String(respostaBiblioteca.error.message||"");
   const historyColumnMissing=respostaBiblioteca.error.code==="42703"||respostaBiblioteca.error.code==="PGRST204"||/revision_history|could not find the .*column|column .* does not exist/i.test(message);
   if(!historyColumnMissing)throw respostaBiblioteca.error;
   respostaBiblioteca=await supabase.from("bd_engineering_library").select("id,project_id,entry_type,category,name,description,payload,source,revision,is_active,created_at,updated_at").order("updated_at",{ascending:false});
   if(respostaBiblioteca.error)throw respostaBiblioteca.error;
  }
  if(usuarioAtual?.id!==ownerAtLoad)return;
  const locais=ler("Biblioteca Engenharia");
  const filaBiblioteca=lerFilaOffline().filter(item=>item.entity==="engineering-library"&&item.ownerId===usuarioAtual.id);
  const removidos=new Set(filaBiblioteca.filter(item=>item.action==="delete").map(item=>String(item.id)));
  const pendentes=new Map(filaBiblioteca.filter(item=>item.action==="upsert").map(item=>[String(item.id),item.data]));
  const remotos=(respostaBiblioteca.data||[]).filter(item=>!removidos.has(String(item.id))).map(item=>({...item,revision_history:Array.isArray(item.revision_history)?item.revision_history:[],_id:item.id}));
  const idsRemotos=new Set(remotos.map(item=>String(item.id)));
  const locaisPendentes=locais.filter(item=>!idsRemotos.has(String(item.id))||pendentes.has(String(item.id)));
  for(const item of locaisPendentes){
   try{
    const {error}=await supabase.from("bd_engineering_library").upsert({...item,owner_id:usuarioAtual.id});
    if(error)throw error;
   }catch(error){
    if(!falhaDeConexao(error))console.warn("BLAST 360: biblioteca local preservada; sincronização em nuvem requer a migração SQL da biblioteca.",error);
   }
  }
  const merged=[...remotos,...locaisPendentes.filter(item=>!remotos.some(remote=>String(remote.id)===String(item.id)))];
  bdStorage.setItem(key("Biblioteca Engenharia"),JSON.stringify(merged));
 }catch(error){
  if(!falhaDeConexao(error))console.warn("BLAST 360: biblioteca em nuvem indisponível. Os cadastros locais continuam acessíveis; confira a migração supabase/engineering-library.sql.",error);
 }
 if(legadoMigradoIntegralmente){
  try{bdStorage.setItem(legacyOwnerKey,usuarioAtual.id);}catch{}
 }
 atualizarStatusConexao("registros carregados da nuvem");
 void sincronizarFilaOffline();
}
async function salvarRegistroSupabase(name,data,{sync=true}={}){
 const ownerId=usuarioAtual?.id;
 const result=await persistOperationalChange({storage:bdStorage,recordKey:key(name),ownerId,name,action:"upsert",id:data._id,data,demo:DEMO_MODE});
 atualizarStatusConexao();
 if(sync&&!DEMO_MODE&&navigator.onLine)void sincronizarFilaOffline();
 return result;
}
async function salvarItemBibliotecaEngenharia(item){
 const items=ler("Biblioteca Engenharia");
 const index=items.findIndex(existing=>String(existing.id)===String(item.id));
 if(index>=0)items[index]={...items[index],...item};else items.push(item);
 await bdStorage.setItemDurable(key("Biblioteca Engenharia"),JSON.stringify(items));
 if(DEMO_MODE)return {synced:false,localOnly:true};
 if(!navigator.onLine){await enfileirarOperacao({entity:"engineering-library",action:"upsert",id:item.id,name:"Biblioteca Engenharia",data:item});return {synced:false,queued:true};}
 try{
  const {error}=await supabase.from("bd_engineering_library").upsert({...item,owner_id:usuarioAtual.id,updated_at:new Date().toISOString()});
  if(error)throw error;
  return {synced:true};
 }catch(error){
  if(falhaDeConexao(error)){await enfileirarOperacao({entity:"engineering-library",action:"upsert",id:item.id,name:"Biblioteca Engenharia",data:item});return {synced:false,queued:true};}
  const message=String(error?.message||"");
  if(error?.code==="42P01"||error?.code==="PGRST205"||/bd_engineering_library|schema cache|does not exist/i.test(message))return {synced:false,localOnly:true,setupRequired:true};
  if(error?.code==="42703"||error?.code==="PGRST204"||/revision_history|could not find the .*column|column .* does not exist/i.test(message)){await enfileirarOperacao({entity:"engineering-library",action:"upsert",id:item.id,name:"Biblioteca Engenharia",data:item});return {synced:false,queued:true,setupRequired:true};}
  throw error;
 }
}
async function arquivarItemBibliotecaEngenharia(item){
 const items=ler("Biblioteca Engenharia");
 const index=items.findIndex(existing=>String(existing.id)===String(item.id));
 if(index>=0){items[index]={...items[index],is_active:false,updated_at:new Date().toISOString()};await bdStorage.setItemDurable(key("Biblioteca Engenharia"),JSON.stringify(items));}
 if(DEMO_MODE)return {synced:false,localOnly:true};
 if(!navigator.onLine){await enfileirarOperacao({entity:"engineering-library",action:"delete",id:item.id,name:"Biblioteca Engenharia"});return {synced:false,queued:true};}
 try{
  const {error}=await supabase.from("bd_engineering_library").update({is_active:false,updated_at:new Date().toISOString()}).eq("id",item.id);
  if(error)throw error;
  return {synced:true};
 }catch(error){
  if(falhaDeConexao(error)){await enfileirarOperacao({entity:"engineering-library",action:"delete",id:item.id,name:"Biblioteca Engenharia"});return {synced:false,queued:true};}
  const message=String(error?.message||"");
  if(error?.code==="42P01"||error?.code==="PGRST205"||/bd_engineering_library|schema cache|does not exist/i.test(message))return {synced:false,localOnly:true,setupRequired:true};
  throw error;
 }
}
async function excluirRegistroSupabase(id,name){
 const result=await persistOperationalChange({storage:bdStorage,recordKey:key(name),ownerId:usuarioAtual?.id,name,action:"delete",id,demo:DEMO_MODE});
 atualizarStatusConexao();
 if(!DEMO_MODE&&navigator.onLine)void sincronizarFilaOffline();
 return result;
}
function ler(name){
 try{
  const items=JSON.parse(bdStorage.getItem(key(name))||"[]");
  let changed=false;items.forEach(p=>{if(!p._id){p._id=(name==="Projetos"?"proj-":"reg-")+Date.now()+"-"+Math.random().toString(36).slice(2);changed=true;}});if(changed)bdStorage.setItem(key(name),JSON.stringify(items));
  return items;
 }catch{return []}
}

let fragmentationFrame=null;
let fragmentationBridgeStarted=false;
let fragmentationReadyTimer=null;

// Compõe o módulo com o HTML da própria aplicação, empacotado como
// recurso estático no mesmo build. Não depende de navegar um iframe
// até uma página separada nem modifica as proteções do servidor.
async function carregarFragmentacao(frame,status,retry){
 const isCurrent=()=>fragmentationFrame===frame&&frame.isConnected;
 function fail(message){
  if(!isCurrent())return;
  clearTimeout(fragmentationReadyTimer);
  status.textContent=message;
  retry.hidden=false;
  frame.style.display="none";
 }
 let loadTimer;
 try{
  const embedUrl="/fragmentacao-embed.js";
  const source=import.meta.env.DEV
   ? import("../fragmentacao.html?raw")
   : import(/* @vite-ignore */ embedUrl);
  const {default:html}=await Promise.race([source,new Promise((_,reject)=>{
   loadTimer=setTimeout(()=>reject(new Error("Prazo excedido")),15000);
  })]);
  if(typeof html!=="string")throw new Error("Documento inválido.");
  const parsed=new DOMParser().parseFromString(html,"text/html");
  if(!parsed.querySelector("#canvas")||!parsed.querySelector("#runAI")||
     !parsed.querySelector('script[type="module"][src]')||parsed.querySelector("base"))throw new Error("Documento do módulo inválido.");
  if(!isCurrent())return;
  clearTimeout(fragmentationReadyTimer);
  fragmentationReadyTimer=setTimeout(()=>fail("O módulo não terminou de carregar. Tente reabrir a Engenharia de Fragmentação."),15000);
  frame.srcdoc=html;
 }catch{
  fail("Não foi possível carregar a Engenharia de Fragmentação. Confira a conexão e tente novamente.");
 }finally{clearTimeout(loadTimer);}
}
function iniciarPonteEngenhariaFragmentacao(){
 if(fragmentationBridgeStarted)return;
 fragmentationBridgeStarted=true;
 window.addEventListener("message",async event=>{
  if(event.origin!==location.origin||!fragmentationFrame||event.source!==fragmentationFrame.contentWindow)return;
  const message=event.data;
  if(!message||typeof message!=="object")return;
  const reply=(payload)=>{try{event.source.postMessage({type:"fragmentation:response",requestId:message.requestId||null,...payload},location.origin);}catch(error){console.warn("BLAST 360: não foi possível responder ao módulo de fragmentação.",error);}};
  if(message.type==="fragmentation:auth"){
   try{
    const {data:{session},error}=await supabase.auth.getSession();
    if(error||!session?.access_token)reply({ok:false,error:"Sessão administrativa não encontrada. Entre novamente no BLAST 360."});
    else reply({ok:true,accessToken:session.access_token});
   }catch{reply({ok:false,error:"Não foi possível validar a sessão do BLAST 360."});}
   return;
  }
  if(message.type==="fragmentation:ready"||message.type==="fragmentation:list"){
   if(message.type==="fragmentation:ready"){
    clearTimeout(fragmentationReadyTimer);
    const status=document.getElementById("fragmentation-loading");
    if(status)status.hidden=true;
    const retry=document.getElementById("fragmentation-retry");
    if(retry)retry.hidden=true;
    fragmentationFrame.style.display="block";
   }
   const project=projetoAtivoId?ler("Projetos").find(item=>item._id===projetoAtivoId):null;
   const records=ler("Engenharia de Fragmentação").filter(item=>!projetoAtivoId||item._projectId===projetoAtivoId);
   reply({type:"fragmentation:init",projectId:projetoAtivoId,projectName:project?.nome||"",records});
   return;
  }
  if(message.type==="fragmentation:save"){
   const incoming=message.record;
   if(!incoming||typeof incoming!=="object"||!incoming.calibration||!incoming.analysis){reply({ok:false,error:"Registro de fragmentação incompleto."});return;}
   try{
    const record={...incoming,_id:incoming._id||"frag-"+Date.now()+"-"+Math.random().toString(36).slice(2)};
    if(projetoAtivoId)record._projectId=projetoAtivoId;else delete record._projectId;
    const saveResult=await salvarRegistroSupabase("Engenharia de Fragmentação",record);
    atualizarStatusConexao("análise de fragmentação salva");
    reply({ok:true,record,syncQueued:saveResult.queued,localOnly:saveResult.localOnly});
   }catch(error){
    console.error("BLAST 360: falha ao salvar análise de fragmentação.",error);
    reply({ok:false,error:"Não foi possível salvar a análise: "+String(error?.message||error)});
   }
  }
 });
}
function renderLista(name,items){
 if(name===TEAM_MODULE){items=teamRoster(ler(name));teamAttendanceUi?.refresh();}
 const target=document.getElementById("registros");if(!target)return;
 const old=target.querySelector("[data-record-query]");
 const query=old?.value||"";
 const order=target.querySelector("[data-record-order]")?.value||"recent";
 const scopeAtOpen=projetoAtivoId,ownerAtOpen=usuarioAtual?.id;
 target.innerHTML=`<div class="bd-record-tools"><label class="app-field"><span>Pesquisar registros</span><input data-record-query type="search" placeholder="Nome, cliente, data, responsável…"></label><label class="app-field"><span>Ordenar</span><select data-record-order><option value="recent">Mais recentes</option><option value="oldest">Mais antigos</option><option value="name">Nome / identificação</option></select></label></div><p data-record-count role="status"></p><div data-record-results></div>${name==="Gestão de Custos"?'<button type="button" class="app-btn secondary" data-cost-export>Exportar custos filtrados (CSV)</button>':""}<div class="bd-record-pages"><button type="button" class="app-btn secondary" data-record-prev>Anterior</button><span data-record-page></span><button type="button" class="app-btn secondary" data-record-next>Próxima</button></div>`;
 const input=target.querySelector("[data-record-query]"),sort=target.querySelector("[data-record-order]"),results=target.querySelector("[data-record-results]");
 input.value=query;sort.value=order;
 let page=1;
 const draw=()=>{
  const part=recordPage(items,{query:input.value,order:sort.value,page});page=part.page;
  target.querySelector("[data-record-count]").textContent=part.count+" de "+part.total+" registro(s)";
  target.querySelector("[data-record-page]").textContent="Página "+part.page+" de "+part.pageCount;
  target.querySelector("[data-record-prev]").disabled=page<=1;target.querySelector("[data-record-next]").disabled=page>=part.pageCount;
  results.innerHTML=part.items.length?`<div class="app-table-wrap"><table class="app-table app-record-table" aria-label="Registros de ${esc(name)}"><thead><tr><th>Registro</th><th>Resumo</th><th>Ação</th></tr></thead><tbody>${part.items.map((x,i)=>`<tr><td data-label="Registro"><span class="app-record-index">${String((page-1)*part.pageSize+i+1).padStart(2,"0")}</span></td><td data-label="Resumo"><strong>${esc(recordSummary(x))}</strong>${name===COMPARISON_MODULE&&comparisonNotice(x)?`<small style="display:block">${esc(comparisonNotice(x))}</small>`:""}${Array.isArray(x.fotos)?`<small style="display:block;margin-top:5px;color:#aeb8bd">${x.fotos.length} fotografia(s) cadastrada(s)</small>`:""}</td><td data-label="Ação"><div class="bd-record-actions">${name==="Projetos"?`<button class="app-btn secondary" data-open-project="${esc(x._id)}">Abrir</button>`:""}${x._id?`<button class="app-btn secondary" data-delete="${esc(x._id)}">Excluir</button>`:""}</div></td></tr>`).join("")}</tbody></table></div>`:`<div class="app-empty"><strong>${part.total?"Nenhum registro encontrado":"Nenhum registro cadastrado"}</strong><span>${part.total?"Tente alterar os filtros.":"Os itens adicionados neste módulo aparecerão aqui."}</span></div>`;
  results.querySelectorAll("[data-open-project]").forEach(button=>button.onclick=()=>abrirAreaProjeto(button.dataset.openProject));
  results.querySelectorAll("[data-delete]").forEach(b=>{b.onclick=async()=>{
   const record=items.find(item=>String(item._id)===b.dataset.delete);if(!record)return;
   if(!window.confirm("Excluir este registro de "+name+"? Esta ação será sincronizada quando houver conexão."))return;
   if(usuarioAtual?.id!==ownerAtOpen||projetoAtivoId!==scopeAtOpen)return;
   b.disabled=true;
   try{await excluirRegistroSupabase(b.dataset.delete,name);if(usuarioAtual?.id!==ownerAtOpen||projetoAtivoId!==scopeAtOpen||!target.isConnected)return;renderLista(name,scopeAtOpen&&name!=="Projetos"?registrosDoProjeto(name):ler(name));atualizarDashboard();}
   catch(err){alert("Não foi possível excluir: "+err.message);b.disabled=false;}
  };});
 };
 input.addEventListener("input",()=>{page=1;draw();});sort.addEventListener("change",()=>{page=1;draw();});
 const exportButton=target.querySelector("[data-cost-export]");
 if(exportButton)exportButton.onclick=()=>{
  if(usuarioAtual?.id!==ownerAtOpen||projetoAtivoId!==scopeAtOpen)return;
  // Collect all filtered pages, not just the currently visible page.
  const first=recordPage(items,{query:input.value,order:sort.value,page:1,pageSize:100});
  const filtered=[...first.items];
  for(let p=2;p<=first.pageCount;p++)filtered.push(...recordPage(items,{query:input.value,order:sort.value,page:p,pageSize:100}).items);
  const url=URL.createObjectURL(new Blob([costRecordsCsv(filtered)],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download="blast-design-custos.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 target.querySelector("[data-record-prev]").onclick=()=>{page--;draw();};target.querySelector("[data-record-next]").onclick=()=>{page++;draw();};
 draw();
}
function exportarBackupRegistros(projectId=null){
 const projects=ler("Projetos"),project=projectId?projects.find(p=>p._id===projectId):null;
 if(projectId&&!project){alert("Projeto não encontrado.");return;}
 const names=[...new Set([...Object.keys(CAMPOS),"Engenharia Inteligente","Engenharia de Fragmentação","Documentos"])];
 const all=Object.fromEntries(names.map(name=>[name,name==="Projetos"&&project?[project]:reportScopeRecords(ler(name),project,projects,name)]));
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(all,null,2)],{type:"application/json"}));a.download="backup-blast-design.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function inserirRelatorioModulo(host,name,{projectId=null,projectDetails=false,backup=false}={}){
 const owner=usuarioAtual?.id,scopeAtOpen=projetoAtivoId;
 const panel=document.createElement("section");panel.className="app-panel";panel.dataset.moduleReport=name;
 panel.innerHTML='<div class="app-section-heading"><div><h2>Emitir relatório</h2><p>PDF somente de '+esc(name)+'. Inclui os registros e as fotografias salvos '+(projectId?'neste projeto.':'nesta área da sua conta.')+'</p></div></div><div class="app-actions"><button type="button" class="app-btn" data-module-pdf>Gerar relatório / salvar PDF</button>'+(backup?'<button type="button" class="app-btn secondary" data-project-backup>Exportar backup do projeto (JSON)</button>':'')+'</div><p class="app-feedback" role="status"></p>';
 host.append(panel);
 let teamReport=null;
 const teamRecords=()=>attendanceRows(reportScopeRecords(ler(TEAM_MODULE),projectId?ler("Projetos").find(p=>p._id===projectId):null,ler("Projetos"),TEAM_MODULE));
 if(name===TEAM_MODULE){
  const label=r=>ler("Projetos").find(p=>p._id===r._projectId)?.nome||"Sem projeto vinculado";
  teamReport=addAttendanceReportSelect(panel,teamRecords(),{projectLabel:label});
  panel.addEventListener("team-presence-saved",e=>teamReport.refresh(teamRecords(),e.detail));
 }
 const authorized=()=>workspaceAuthorized&&panel.isConnected&&usuarioAtual?.id===owner&&projetoAtivoId===scopeAtOpen;
 panel.querySelector("[data-module-pdf]").onclick=()=>{
  const feedback=panel.querySelector("[role=status]");
  if(!authorized())return;
  const projects=ler("Projetos"),project=projectId?projects.find(p=>p._id===projectId):null;
  if(projectId&&!project){feedback.textContent="Projeto não encontrado.";return;}
  const scoped=projectDetails?(project?[project]:[]):reportScopeRecords(ler(name),project,projects,name);
  const records=name===TEAM_MODULE?attendanceRows(scoped,teamReport?.select.value||""):scoped;
  if(!records.length){feedback.textContent=name===TEAM_MODULE?"Salve a presença da operação antes de emitir o PDF da equipe.":"Salve pelo menos um registro desta área antes de emitir o PDF.";return;}
  try{
   openModuleReport({title:"Relatório · "+name,project,scopeLabel:project?.nome||(name==="Projetos"?"Projetos cadastrados":"Todos os registros salvos nesta área da conta"),sections:[{name,records,fields:CAMPOS[name]||[],projectLabels:Object.fromEntries(projects.map(p=>[p._id,p.nome]))}]});
   feedback.textContent="Documento aberto para conferência e emissão. Apenas registros salvos foram incluídos.";
  }catch(error){feedback.textContent=error.message;}
 };
 if(backup)panel.querySelector("[data-project-backup]").onclick=()=>{if(authorized())exportarBackupRegistros(projectId);};
}

function mostrarCarteiraProjetos(editId=null){
 painel.hidden=true;const owner=usuarioAtual?.id;
 app.innerHTML='<section class="app-page"><div class="app-page-head"><div><h1>Projetos</h1><p>Organize os empreendimentos, complete suas fichas e acesse os registros de cada projeto.</p></div><button class="app-btn secondary" id="back">← Painel principal</button></div><div class="app-actions"><button class="app-btn secondary" id="project-jump-form">Novo projeto / ficha</button><button class="app-btn secondary" id="project-jump-list">Consultar projetos</button></div><div id="project-form-host"></div><div id="project-list-host"></div><p id="project-action-feedback" role="status"></p></section>';
 const formHost=app.querySelector("#project-form-host"),listHost=app.querySelector("#project-list-host"),status=app.querySelector("#project-action-feedback");
 const authorize=()=>{if(!formHost.isConnected||!workspaceAuthorized||usuarioAtual?.id!==owner||projetoAtivoId!==null)throw Error("A conta ou o contexto mudou. Reabra Projetos.");};
 const projects=()=>{authorize();return ler("Projetos");};
 let formUi=null,listUi=null,archiveBusy=false;
 const guard=()=>!archiveBusy&&!formUi?.isSaving()&&(!formUi?.isDirty()||confirm("Há alterações não salvas. Descartar?"));
 const renderForm=(record=null,focus=false)=>{
  authorize();formHost.replaceChildren();
  formUi=mountProjectForm({host:formHost,record,projects:projects(),getProjects:projects,legacyBenches:()=>ler("Bancadas"),profiles:ler("Biblioteca Engenharia").filter(item=>item&&item.entry_type==="profile"&&item.is_active!==false&&!item.project_id),technician:accountTechnician(usuarioAtual,perfilAtual),
   makeId:()=>globalThis.crypto?.randomUUID?.()||"proj-"+Date.now()+"-"+Math.random().toString(36).slice(2),
   onCancel:()=>renderForm(),externalBusy:()=>archiveBusy,
   save:async(updated,previous)=>{authorize();const current=projects().find(p=>p._id===updated._id);if(previous?JSON.stringify(current)!==JSON.stringify(previous):Boolean(current))throw Error("A ficha foi alterada em outra sessão. Reabra o projeto antes de salvar.");
    const result=await salvarRegistroSupabase("Projetos",updated);authorize();atualizarDashboard();return {record:updated,result};},
   onSaved:({record:updated,result})=>{renderForm();listUi.refresh();const feedback=formHost.querySelector("#registro-feedback");feedback.textContent=(result.localOnly?"Registro salvo neste aparelho (demonstração).":"Projeto salvo neste aparelho; consulte o indicador de conexão para confirmar a sincronização.")+" "+updated.codigoProjeto;},
  });
  if(focus){formHost.scrollIntoView({block:"start"});formUi.form.elements.namedItem("nome")?.focus({preventScroll:true});}
 };
 const localDependencies=p=>{
  const modules=Object.fromEntries([...new Set([...Object.keys(CAMPOS),"Documentos","Engenharia Inteligente","Engenharia de Fragmentação","Biblioteca Engenharia"])].map(name=>[name,parseRecordList(bdStorage.getItem(key(name)))]));
  return projectDeletionDependencies(p,modules,{croqui:bdStorage.getItem("blast-design-croqui-"+owner+"-"+p._id)!==null,draft:bdStorage.getItem(engineeringDraftKey(owner,p._id))!==null});
 };
 const assertEmpty=dependencies=>{if(dependencies.length)throw Error("Não é possível excluir: existem vínculos em "+dependencies.join(", ")+". Use Arquivar para retirar o projeto da lista sem perder registros.");};
 const showStatus=message=>{status.textContent=message;status.scrollIntoView({block:"nearest"});};
 const remove=async p=>{
  const recordKey=key("Projetos");
  if(!guard())return;archiveBusy=true;
  try{
   authorize();const current=projects().find(x=>x._id===p._id);
   if(!current||JSON.stringify(current)!==JSON.stringify(p))throw Error("A ficha mudou. Atualize a carteira.");
   assertEmpty(localDependencies(current));
   if(!DEMO_MODE){
    if(!navigator.onLine)throw Error("Conecte-se à internet para confirmar os vínculos antes de excluir. Você pode arquivar offline.");
    if(validatedLegacyAdmin!==owner)throw Error("Autorização de administrador indisponível.");
    await sincronizarFilaOffline();authorize();
    if(lerFilaOffline().some(x=>x.ownerId===owner))throw Error("Há alterações ainda não sincronizadas. Sincronize antes de excluir.");
   }
   if(!confirm("Excluir definitivamente o projeto “"+(p.nome||"Sem nome")+"”? A ficha e suas fotografias serão apagadas. Esta ação não pode ser desfeita. Registros vinculados impedem a exclusão."))return;
   authorize();assertEmpty(localDependencies(current));
   if(!DEMO_MODE){
    // Check every authoritative source before deleting, never queue destructive
    // project operations for later execution with potentially stale links.
    const table=supabase.from.bind(supabase),id=current._id;
    const queries=[
     ["Registros operacionais",table("bd_operational_records").select("id").eq("owner_id",owner).eq("project_id",id).neq("id",id).limit(1)],
     ["Registros operacionais (vínculo anterior)",table("bd_operational_records").select("id").eq("owner_id",owner).eq("payload->>_projectId",id).neq("id",id).limit(1)],
     ["Bancadas legadas",table("bd_operational_records").select("id").eq("owner_id",owner).eq("module","Bancadas").eq("payload->>projeto",current.nome||"").limit(1)],
     ["Biblioteca técnica",table("bd_engineering_library").select("id").eq("owner_id",owner).eq("project_id",id).limit(1)],
     ["Croqui de Perfuração",table("bd_croqui_documents").select("croqui_key").eq("owner_id",owner).eq("project_id",id).limit(1)],
     ["Portal do cliente",table("bd_portal_projects").select("id").eq("operational_project_id",id).limit(1)]
    ];
    const dependencies=await Promise.all(queries.map(async([label,query])=>{const {data,error}=await query;if(error)throw Error("Não foi possível confirmar os vínculos de "+label+". Nenhum projeto foi excluído.");return data?.length?label:null;}));
    authorize();assertEmpty(dependencies.filter(Boolean));assertEmpty(localDependencies(current));
    if(lerFilaOffline().some(x=>x.ownerId===owner))throw Error("Há alterações ainda não sincronizadas. Sincronize antes de excluir.");
    const {data:remote,error:readError}=await table("bd_operational_records").select("id,payload,updated_at").eq("owner_id",owner).eq("module","Projetos").eq("id",id).maybeSingle();
    if(readError||!remote||!remote.updated_at)throw Error("Não foi possível confirmar a ficha na nuvem. Atualize e tente novamente.");
    if(remote.payload?.nome!==current.nome||Number(remote.payload?.revisaoProjeto||0)!==Number(current.revisaoProjeto||0))throw Error("A ficha foi modificada em outro aparelho. Atualize a carteira.");
    authorize();assertEmpty(localDependencies(current));
    const {data:deleted,error}=await table("bd_operational_records").delete().eq("owner_id",owner).eq("module","Projetos").eq("id",id).eq("updated_at",remote.updated_at).select("id");
    if(error||deleted?.length!==1)throw Error("A exclusão não foi confirmada. Atualize a carteira antes de tentar novamente.");
   }
   await bdStorage.updateItems([recordKey],values=>({[recordKey]:JSON.stringify(parseRecordList(values[recordKey]).filter(x=>x._id!==current._id))}));
   authorize();renderForm();listUi.refresh();atualizarDashboard();showStatus("Projeto excluído definitivamente: "+(p.nome||"Sem nome")+".");
  }catch(error){if(status.isConnected)showStatus(error.message||"Não foi possível excluir o projeto.");}
  finally{archiveBusy=false;}
 };
 listUi=mountProjectList({host:listHost,remove,getProjects:projects,open:p=>{if(guard())abrirAreaProjeto(p._id);},openRequests:p=>{if(guard()){projetoAtivoId=p._id;abrirModulo(REQUEST_MODULE);}},edit:p=>{if(guard())renderForm(p,true);},archive:async(p,archived)=>{
  if(!guard()||!confirm(archived?"Arquivar esta ficha na carteira? Todos os registros e documentos serão preservados.":"Reativar esta ficha na carteira?"))return;
  archiveBusy=true;try{authorize();const current=projects().find(x=>x._id===p._id);if(!current||JSON.stringify(current)!==JSON.stringify(p))throw Error("A ficha mudou. Atualize a carteira.");
   await salvarRegistroSupabase("Projetos",archiveProject(current,archived));authorize();renderForm();listUi.refresh();atualizarDashboard();status.textContent=archived?"Projeto arquivado na carteira. Os registros permanecem disponíveis.":"Ficha reativada.";
  }catch(error){status.textContent=error.message;}finally{archiveBusy=false;}
 }});
 renderForm(editId?projects().find(x=>x._id===editId)||null:null,Boolean(editId));
 app.querySelector("#back").onclick=()=>{if(guard())voltar();};
 app.querySelector("#project-jump-form").onclick=()=>{if(guard())renderForm(null,true);};
 app.querySelector("#project-jump-list").onclick=()=>listHost.scrollIntoView({block:"start"});
 inserirRelatorioModulo(app.querySelector(".app-page"),"Projetos",{projectId:null});
 atualizarDashboard();
 if(!editId)window.scrollTo(0,0);
}

function abrirAreaProjeto(id,atualizarHistorico=true){
 if(!workspaceAuthorized)return;
 fragmentationFrame=null;
 const p=ler("Projetos").find(x=>x._id===id);if(!p){alert("Projeto não encontrado.");return;}
 projetoAtivoId=id;
 if(atualizarHistorico)history.pushState({projeto:id},"","#projeto="+encodeURIComponent(id));
 painel.hidden=true;marcarNavegacao(null);
 const modulos=[[REQUEST_MODULE,"▣"],["Bancadas","▤"],["Croqui de Perfuração","▧"],["Controle de Qualidade da Perfuração","✓"],["Comparativo Planejado × Executado","⇄"],["Pós-Detonação","◈"],["Engenharia de Fragmentação","◉"],[VOLUME_MODULE,"△"],["Engenharia Inteligente","▣"],["Sismografia","〰"],["Gestão de Custos","R$"],["Equipe","♙"],["Relatórios","▥"]];
 app.innerHTML=`<section class="app-page"><div class="app-page-head"><div><span class="app-eyebrow">AMBIENTE DO PROJETO</span><h1>${esc(p.nome||"Projeto sem nome")}</h1><p>${esc(p.cliente||"Cliente não informado")} · ${esc(p.unidade||"Unidade não informada")}</p></div><button class="app-btn secondary" id="voltar-projetos">← Meus Projetos</button></div><div id="project-profile-summary"></div><div class="app-section-heading"><div><span class="app-eyebrow">GESTÃO OPERACIONAL</span><h2>Módulos do projeto</h2><p>Acesse os registros vinculados a este empreendimento.</p></div></div><div class="app-panel"><div class="bd-workspace-modules">${modulos.map(([n,ic])=>`<button class="app-btn secondary" data-workspace-module="${esc(n)}"><span class="app-module-symbol">${ic}</span><span>${esc(n)}</span><span class="app-module-arrow">›</span></button>`).join("")}</div></div></section>`;
 const counts={};
 for(const [module] of modulos){if(["Relatórios","Croqui de Perfuração"].includes(module))continue;const rows=registrosDoProjeto(module);counts[module===TEAM_MODULE?"Presenças registradas":module]=module===TEAM_MODULE?attendanceRows(rows).length:rows.length;}
 app.querySelector("#project-profile-summary").replaceWith(projectOverview(p,{counts,onEdit:()=>abrirModulo("Projetos",true,id)}));
 document.getElementById("voltar-projetos").onclick=()=>abrirModulo("Projetos");
 const anexos=Array.isArray(p.fotos)?p.fotos:[];
 const photoPanel=document.createElement("div");photoPanel.className="app-panel";
 photoPanel.innerHTML='<div class="app-section-heading"><div><h2>Fotografias do projeto</h2><p>'+anexos.length+' fotografia(s) cadastrada(s). Aparecem no relatório individual.</p></div></div><div id="project-photo-gallery">'+(anexos.length?reportPhotos(anexos,"Projeto",esc):'<p class="app-empty">Nenhuma fotografia cadastrada neste projeto.</p>')+'</div>'+(anexos.length<4?'<form id="project-photo-form">'+campo(["fotos","Adicionar fotografias ao projeto","photos"])+'<button type="submit" class="app-btn">Salvar fotos neste projeto</button></form>':'<p class="app-empty">Limite de quatro fotografias atingido.</p>')+'<p id="project-photo-feedback" role="status"></p>';
 app.querySelector(".app-project-summary").after(photoPanel);
 const gallery=photoPanel.querySelector("#project-photo-gallery");
 gallery.querySelectorAll("figure").forEach(figure=>{figure.style.cssText="display:inline-block;vertical-align:top;width:46%;margin:0 2% 10px 0";const image=figure.querySelector("img");if(image)image.style.cssText="width:100%;max-height:160px;object-fit:contain;border-radius:6px";});
 const photoForm=photoPanel.querySelector("#project-photo-form");
 if(photoForm){
  const picker=bindPhotoPicker(photoForm.querySelector('input[name="fotos"]'),4-anexos.length);
  const feedback=photoPanel.querySelector("#project-photo-feedback");
  const ownerAtOpen=usuarioAtual?.id;
  photoForm.onsubmit=async e=>{
   e.preventDefault();if(photoForm.dataset.saving==="1")return;
   const button=photoForm.querySelector('[type="submit"]');photoForm.dataset.saving="1";button.disabled=true;feedback.textContent="Confirmando fotografias...";
   try{
    const prepared=await picker.photos();if(!prepared.length){feedback.textContent="Escolha ao menos uma fotografia.";return;}
    if(usuarioAtual?.id!==ownerAtOpen||projetoAtivoId!==id)throw new Error("A conta ou o projeto mudou. Nenhum anexo foi salvo.");
    const current=ler("Projetos").find(x=>x._id===id);if(!current)throw new Error("Projeto não encontrado.");
    const fotos=appendPhotoAttachments(current.fotos,prepared);
    await salvarRegistroSupabase("Projetos",{...current,fotos,atualizadoProjetoEm:new Date().toISOString(),revisaoProjeto:(Number(current.revisaoProjeto)||0)+1});
    if(usuarioAtual?.id!==ownerAtOpen||projetoAtivoId!==id)return;
    const saved=ler("Projetos").find(x=>x._id===id);
    if(!Array.isArray(saved?.fotos)||saved.fotos.length!==fotos.length)throw new Error("Não foi possível confirmar os anexos no cadastro.");
    picker.clear();abrirAreaProjeto(id,false);
    const message=document.getElementById("project-photo-feedback");if(message)message.textContent=saved.fotos.length+" fotografia(s) confirmada(s) no aparelho. Consulte o indicador de conexão para a sincronização.";
   }catch(error){feedback.textContent="Não foi possível salvar: "+error.message;}finally{delete photoForm.dataset.saving;button.disabled=false;}
  };
 }
 inserirRelatorioModulo(app.querySelector(".app-page"),"Projetos",{projectId:id,projectDetails:true,backup:true});
 app.querySelectorAll("[data-workspace-module]").forEach(b=>b.onclick=()=>abrirModulo(b.dataset.workspaceModule));window.scrollTo(0,0);
}

function opcoesRelatorioFinal(projectId,projects){
 const project=finalReportProject(projectId,projects);
 if(!project)return [];
 const nomes=[...new Set([...Object.keys(CAMPOS).filter(n=>!["Projetos","Configurações",REQUEST_MODULE].includes(n)),"Engenharia Inteligente","Engenharia de Fragmentação"])];
 const recordsByModule=Object.fromEntries(nomes.map(n=>[n,n===TEAM_MODULE?attendanceRows(ler(n)):ler(n)]));
 let storedDrawing={};
 try{storedDrawing=JSON.parse(bdStorage.getItem("blast-design-croqui-"+(usuarioAtual?.id||"local")+"-"+project._id)||"{}");}catch{}
 return finalReportChoices({projectId:project._id,projects,recordsByModule,storedDrawing,hasEvidence:hasCroquiEvidence});
}

async function gerarRelatorioTecnicoCompleto(config={}){
 const reportProjectId=config.projectId,projetos=ler("Projetos"),projeto=finalReportProject(reportProjectId,projetos);
 if(!workspaceAuthorized||!projeto||projetoAtivoId!==reportProjectId||usuarioAtual?.id!==config.owner){alert("Selecione um projeto válido antes de emitir o relatório.");return;}
 let selected;
 try{selected=selectFinalReportChoices(opcoesRelatorioFinal(reportProjectId,projetos),config.selectedKeys);}
 catch(error){alert(error.message);return;}
 const registrosRelatorio=[];
 for(const choice of selected.filter(x=>x.kind==="record")){
  let group=registrosRelatorio.find(x=>x.nome===choice.module);
  if(!group){group={nome:choice.module,itens:[]};registrosRelatorio.push(group);}
  group.itens.push(choice.record);
 }
 const croquis=selected.filter(x=>x.kind!=="record").map(x=>({id:reportProjectId,label:projeto.nome||"Projeto",croqui:x.record}));
 const includeHistory=config.includeHistory===true;

 const dataEmissao=config.dataEmissao||localDate();
 const revisao=String(config.revisao||"00").trim();
 const tituloDocumento=String(config.titulo||"RELATÓRIO TÉCNICO").trim();
 const responsavelDocumento=String(config.responsavel||projeto?.responsavel||"Não informado").trim();
 const conclusao=String(config.conclusao||"").trim();
 const observacaoRevisao=String(config.observacaoRevisao||"Emissão inicial").trim();
 const chaveHistorico="blast-design-document-history-"+(usuarioAtual?.id||"local")+"-"+reportProjectId;
 const w=window.open("","_blank");if(!w){alert("Permita a abertura de janelas para gerar o relatório em PDF.");return;}
 let historicoDocumento=[];try{historicoDocumento=JSON.parse(bdStorage.getItem(chaveHistorico)||"[]");if(!Array.isArray(historicoDocumento))historicoDocumento=[];}catch{historicoDocumento=[];}
 const historicoNuvem=ler("Documentos").filter(x=>x._projectId===(reportProjectId||null)).map(x=>({revisao:x.revisao,data:x.data,titulo:x.titulo,responsavel:x.responsavel,descricao:x.descricao,emitidoEm:x.emitidoEm}));
 const chaveHistoricoItem=x=>[x.revisao,x.data,x.titulo,x.responsavel,x.descricao,x.emitidoEm].join("|");
 const historicoUnificado=[...historicoNuvem,...historicoDocumento].filter((x,i,a)=>a.findIndex(y=>chaveHistoricoItem(y)===chaveHistoricoItem(x))===i);
 const novoHistorico={revisao,data:dataEmissao,titulo:tituloDocumento,responsavel:responsavelDocumento,descricao:observacaoRevisao,emitidoEm:new Date().toISOString()};
 historicoDocumento=[...historicoUnificado,novoHistorico].slice(-100);
 bdStorage.setItem(chaveHistorico,JSON.stringify(historicoDocumento));
 const registroDocumento={_id:"doc-"+(usuarioAtual?.id||"local")+"-"+Date.now()+"-"+Math.random().toString(36).slice(2),_projectId:reportProjectId||null,...novoHistorico};
 try{await salvarRegistroSupabase("Documentos",registroDocumento);}catch(error){console.error("Histórico documental não confirmado.",error);alert("Não foi possível confirmar a gravação do histórico documental neste aparelho. O relatório será preparado, mas o histórico requer revisão.");}
 const historicoHtml='<table class="data-table"><thead><tr><th>Revisão</th><th>Data</th><th>Descrição da alteração</th><th>Responsável</th></tr></thead><tbody>'+(includeHistory?historicoDocumento.slice().reverse():[novoHistorico]).map(x=>'<tr><td>'+esc(x.revisao||"—")+'</td><td>'+esc(x.data||"—")+'</td><td>'+esc(x.descricao||"—")+'</td><td>'+esc(x.responsavel||"—")+'</td></tr>').join("")+'</tbody></table>';
 const escHtml=v=>esc(v).replace(/\n/g,"<br>");
 const rotulos={codigo:"Código / identificação",projeto:"Projeto",frente:"Frente / setor / praça",data:"Data",responsavel:"Técnico responsável",material:"Litologia / material",descricaoMaterial:"Descrição do material",grauAlteracao:"Grau de alteração",resistencia:"Resistência aparente",altura:"Altura da bancada (m)",extensao:"Extensão da frente (m)",largura:"Largura da praça (m)",azimute:"Azimute (°)",anguloFace:"Ângulo da face (°)",larguraBerma:"Largura da berma (m)",condicaoFace:"Condição da face livre",trincas:"Presença de trincas",detalheTrincas:"Detalhes das trincas",fraturas:"Fraturas / juntas",orientacaoFraturas:"Orientação das fraturas",falhas:"Falhas / planos de fraqueza",detalheFalhas:"Detalhes das falhas",materialPe:"Material no pé",detalhePe:"Detalhes do material no pé",matacos:"Matacos / blocos soltos",detalheMatacos:"Detalhes dos matacos",degraus:"Degraus / ressaltos",detalheDegraus:"Detalhes dos degraus",crista:"Condição da crista",condicaoPe:"Condição do pé",agua:"Água / umidade",detalheAgua:"Detalhes da água",relevo:"Relevo / topografia",detalheRelevo:"Detalhes do relevo",obstrucoes:"Interferências",detalheObstrucoes:"Detalhes das interferências",acesso:"Acesso / circulação",observacoes:"Parecer técnico / observações",nome:"Nome",funcao:"Função",documento:"Documento de identificação (RG/CPF)",documentoIdentificacao:"Documento de identificação (RG/CPF)",contato:'Documento de identificação "CPF/RG"'};
 const valorCampo=(k,v)=>typeof v==="object"&&v!==null?JSON.stringify(v):String(v??"");
 const tabela=(obj,excluir=[])=>{const pares=Object.entries(obj||{}).filter(([k,v])=>!excluir.includes(k)&&k!=="_id"&&k!=="_projectId"&&k!=="fotos"&&v!==""&&v!==null&&v!==undefined);return pares.length?'<table class="data-table"><tbody>'+pares.map(([k,v])=>'<tr><th>'+esc(rotulos[k]||k)+'</th><td>'+escHtml(valorCampo(k,v))+'</td></tr>').join("")+'</tbody></table>':'<p class="empty">Nenhum dado preenchido nesta seção.</p>';};
 const fotos=(lista,titulo)=>reportPhotos(lista,titulo,esc);
 const registros=(lista,titulo)=>lista.length?lista.map((item,i)=>{
  const projectLabel=!projeto&&titulo!=="Projetos"?(projetos.find(p=>p._id===item._projectId)?.nome||item.projeto||"Sem vínculo de projeto registrado"):"";
  if(titulo==="Projetos"||titulo==="Engenharia Inteligente"||titulo===COMPARISON_MODULE||titulo===TEAM_MODULE||titulo===QUALITY_MODULE||titulo===POST_MODULE||titulo===VOLUME_MODULE)return moduleRecordHtml(titulo,item,CAMPOS[titulo]||[],i,projectLabel,{includeHistory});
  return '<article class="record"><h3>'+esc(titulo)+' · Registro '+(i+1)+'</h3>'+(projectLabel?'<p><strong>Projeto:</strong> '+esc(projectLabel)+'</p>':'')+(titulo==="Engenharia de Fragmentação"?reportFragmentationRecord(item,esc):tabela(item,["fotos"])+fotos(item.fotos,titulo))+'</article>';
 }).join(""):(titulo===TEAM_MODULE?'<p class="empty">Nenhuma presença registrada na operação selecionada. O cadastro geral não foi incluído.</p>':'<p class="empty">Nenhum registro encontrado.</p>');
 const todosRegistrosHtml=registrosRelatorio.map(grupo=>"<section><h2>"+esc(grupo.nome.toUpperCase())+"</h2>"+registros(grupo.itens,grupo.nome)+"</section>").join("");
 const totalRegistrosRelatorio=registrosRelatorio.reduce((total,grupo)=>total+grupo.itens.length,0);
 const resumoGerencialHtml='<section><h2>RESUMO EXECUTIVO DOS REGISTROS</h2><p>Este resumo apresenta somente os registros selecionados para este documento.</p><table class="data-table"><thead><tr><th>Módulo</th><th>Registros</th></tr></thead><tbody>'+registrosRelatorio.map(grupo=>'<tr><td>'+esc(grupo.nome)+'</td><td>'+grupo.itens.length+'</td></tr>').join("")+'<tr><th>Total de registros</th><th>'+totalRegistrosRelatorio+'</th></tr></tbody></table></section>';
 const identificacaoProjetos='<section><h2>IDENTIFICAÇÃO DO PROJETO</h2>'+moduleRecordHtml("Projetos",projeto,CAMPOS.Projetos,0)+'</section>';

 const renderCroquiSection=({croqui,label})=>{
 const camposCroqui=croqui.campos||{};
 const produtos=croqui.itensExplosivos||[];
 const furos=croqui.furos||[];
 const volume=furos.length*Number(camposCroqui.afastamento||0)*Number(camposCroqui.espacamento||0)*Number(camposCroqui["altura-bancada"]||0);
 const toneladas=volume*Number(camposCroqui["densidade-rocha"]||0);
 const empolado=volume*(1+Number(camposCroqui["fator-empolamento"]||0)/100);
 const massa=produtos.reduce((s,x)=>s+(x.unidade==="kg"?(Number(x.quantidade)||0):0),0);
 const fmt=n=>Number(n).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
 const croquiResumo={...camposCroqui,"Total de furos":furos.length,"Metros previstos (m)":furos.reduce((s,x)=>s+(Number(x.prevista)||0),0).toFixed(2),"Metros executados (m)":furos.reduce((s,x)=>s+(Number(x.executada)||0),0).toFixed(2),"Volume in situ (m³)":volume>0?fmt(volume):"","Toneladas estimadas (t)":toneladas>0?fmt(toneladas):"","Volume empolado (m³)":volume>0?fmt(empolado):"","Explosivo total em massa (kg)":massa>0?fmt(massa):"","Razão de carga in situ (kg/m³)":volume>0&&massa>0?fmt(massa/volume):"","Razão de carga por tonelada (kg/t)":toneladas>0&&massa>0?fmt(massa/toneladas):"","Razão de carga empolada (kg/m³)":empolado>0&&massa>0?fmt(massa/empolado):""};
 const produtosHtml=produtos.length?'<table class="data-table"><thead><tr><th>Produto</th><th>Quantidade</th><th>Unidade</th></tr></thead><tbody>'+produtos.map(x=>'<tr><td>'+esc(x.nome)+'</td><td>'+esc(x.quantidade)+'</td><td>'+esc(x.unidade)+'</td></tr>').join("")+'</tbody></table>':'<p class="empty">Nenhum produto registrado.</p>';
 const furosHtml=furos.length?'<table class="data-table holes"><thead><tr><th>Furo</th><th>Linha</th><th>Posição</th><th>Prevista (m)</th><th>Executada (m)</th><th>Diferença (m)</th><th>Categoria</th><th>Status</th><th>Tempo</th><th>Observações</th></tr></thead><tbody>'+furos.map(x=>'<tr><td>'+esc(x.id)+'</td><td>'+esc(x.linha??"—")+'</td><td>'+esc(x.posicao??"—")+'</td><td>'+esc(x.prevista??"—")+'</td><td>'+esc(x.executada??"—")+'</td><td>'+((x.executada!==""&&x.executada!==undefined)?fmt(Number(x.executada)-Number(x.prevista)):"—")+'</td><td>'+esc(x.categoria||"—")+'</td><td>'+esc(x.status||"—")+'</td><td>'+esc(x.tempoLigacao||"—")+'</td><td>'+escHtml(x.observacao||"—")+'</td></tr>').join("")+'</tbody></table>':'<p class="empty">Nenhum furo registrado no croqui.</p>';
 const desenho=croqui.svg2d?'<div class="drawing">'+croqui.svg2d+'</div>':'';
 const desenho3d=croqui.svg3d?'<div class="drawing">'+croqui.svg3d+'</div>':'';
 return '<section><h2>CROQUI, PERFURAÇÃO E CARREGAMENTO</h2>'+(!reportProjectId?'<p><strong>Projeto:</strong> '+esc(label)+'</p>':'')+tabela(croquiResumo)+(produtos.length?'<h3>Produtos e quantidades registrados</h3>'+produtosHtml:'')+(desenho?'<h3>Representação 2D do croqui</h3>'+desenho:'')+(desenho3d?'<h3>Representação 3D esquemática</h3>'+desenho3d:'')+(croqui.fotoBancada?'<h3>Registro fotográfico da bancada</h3>'+fotos([{nome:"Foto de referência da bancada",data:croqui.fotoBancada}],"Bancada"):'')+(croqui.fotosCarregamento?.length?'<h3>Fotografias do carregamento</h3>'+fotos(croqui.fotosCarregamento,"Carregamento"):'')+(furos.length?'<h3>Conferência individual dos furos</h3>'+furosHtml:'')+'</section>';
 };
 const nome=("BLAST-DESIGN-"+tituloDocumento+"-"+(projeto?.nome||"GERAL")+"-REV-"+revisao).normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/gi,"-");
 w.document.write('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>'+esc(nome)+'</title><style>'+REPORT_PRINT_CSS+'</style></head><body><header><div class="brand">BLAST 360 · MINING & BLASTING MANAGEMENT</div><h1>'+esc(tituloDocumento)+'</h1><b>'+esc(projeto?.nome||"Relatório geral de operações")+'</b><p>Documento: '+esc(nome)+' · Revisão: '+esc(revisao)+'</p><p>Cliente: '+esc(projeto?.cliente||"—")+' · Unidade: '+esc(projeto?.unidade||"—")+'</p><p>Responsável técnico: '+esc(responsavelDocumento)+' · Data de emissão: '+esc(dataEmissao.split("-").reverse().join("/"))+'</p><p>Data de referência: '+esc(projeto?.data||"—")+'</p></header>'+resumoGerencialHtml+identificacaoProjetos+todosRegistrosHtml+croquis.map(renderCroquiSection).join("")+'<section><h2>CONCLUSÃO E PARECER TÉCNICO</h2><div class="conclusion">'+(conclusao?esc(conclusao).replace(/\n/g,"<br>"):"Conclusão não informada.")+'</div><h2>HISTÓRICO DE REVISÕES</h2>'+historicoHtml+'<div class="signature"><strong>Responsável técnico: '+esc(responsavelDocumento)+'</strong><p>Assinatura: __________________________________________</p></div></section><div class="footer">Documento gerado pelo BLAST 360 · Conferir dados, anexos e responsabilidade técnica antes da assinatura e emissão oficial.</div></body></html>');
 w.document.close();
 const printControls=installReportPrintControls(w.document,()=>{if(w.closed)return;w.focus();w.print();});
 const prepararImpressao=async()=>{
  let missingCount=null;
  try{
   const missing=await prepareReportAssets(w.document);
   if(w.closed)return;
   missingCount=missing.length;
   for(const img of missing){const aviso=w.document.createElement("p");aviso.className="empty";aviso.textContent="Fotografia indisponível para impressão. Confira o registro original.";img.replaceWith(aviso);}
  }catch(error){console.warn("Alguns elementos do relatório podem não ter terminado de carregar.",error);}
  if(w.closed)return;
  w.document.title=nome;
  printControls.ready(missingCount);
  printControls.print();
 };
 // The written document already contains the images. Don't wait indefinitely
 // for the popup load event: the bounded asset preparation handles failures.
 void prepararImpressao();
}

function abrirModulo(name, atualizarHistorico=true,editProjectId=null){
 if(!workspaceAuthorized)return;
 fragmentationFrame=null;
 if(name==="Carregamento")name="Croqui de Perfuração";
 if(name==="Perfuração"){voltar();return;}
 if(name==="Projetos"||name==="Biblioteca de Normas")projetoAtivoId=null;
 if(atualizarHistorico){history.pushState({modulo:name,projeto:projetoAtivoId},"",moduleHash(name,projetoAtivoId));} 
  marcarNavegacao(name);
 if(name==="Projetos"){mostrarCarteiraProjetos(editProjectId);return;}
 if(name==="Biblioteca de Normas"){
  painel.hidden=true;const host=document.createElement("div");host.id="bd-legal-library";app.replaceChildren(host);
  mountLegalLibrary(host,{onBack:()=>{history.pushState({},"",location.pathname);mostrarPainel();}});window.scrollTo(0,0);return;
 }
 if(name===REQUEST_MODULE){
  painel.hidden=true;const owner=usuarioAtual?.id,scope=projetoAtivoId||null;
  const project=ler("Projetos").find(p=>p._id===scope);
  app.innerHTML='<section class="app-page"><div class="app-page-head"><div><h1>Pedidos de Serviço</h1><p>Solicitações administrativas e recursos de apoio por projeto.</p></div><button class="app-btn secondary" id="request-back">← Voltar</button></div><div id="request-host"></div></section>';
  const host=app.querySelector("#request-host");let dirty=false;
  const check=()=>{if(!host.isConnected||!workspaceAuthorized||usuarioAtual?.id!==owner||(projetoAtivoId||null)!==scope)throw Error("Conta ou projeto mudou. Reabra o módulo.");};
  app.querySelector("#request-back").onclick=()=>{if(!dirty||confirm("Sair sem salvar o pedido?"))voltar();};
  if(!project){
   const projects=ler("Projetos");
   host.innerHTML='<section class="app-panel"><h2>Selecione o projeto</h2><p>Os pedidos ficam vinculados ao projeto escolhido.</p>'+(projects.length?'<label class="app-field"><span>Projeto</span><select id="request-project-selector"><option value="">Selecione...</option>'+projects.map(p=>'<option value="'+esc(p._id)+'">'+esc(p.nome||"Projeto sem nome")+(projectArchived(p)?" · Arquivado":"")+'</option>').join("")+'</select></label><div class="app-actions"><button class="app-btn" type="button" id="request-open" disabled>Abrir pedidos</button><button class="app-btn secondary" type="button" id="request-projects">Meus Projetos</button></div>':'<p>Nenhum projeto cadastrado. Abra Meus Projetos para começar.</p><button class="app-btn" id="request-projects">Meus Projetos</button>')+'</section>';
   host.querySelector("#request-projects").onclick=()=>abrirModulo("Projetos");
   const select=host.querySelector("#request-project-selector"),open=host.querySelector("#request-open");
   if(select&&open){select.onchange=()=>{open.disabled=!select.value;};open.onclick=()=>{try{check();const selected=ler("Projetos").find(p=>p._id===select.value);if(!selected)throw Error("Projeto indisponível.");projetoAtivoId=selected._id;abrirModulo(REQUEST_MODULE);}catch(error){alert(error.message);}};}
   window.scrollTo(0,0);return;
  }
  const getRecords=()=>{check();return ler(REQUEST_MODULE).filter(r=>r._projectId===scope);};
  mountServiceRequests({host,project:{id:scope,name:project.nome||"Projeto"},technician:accountTechnician(usuarioAtual,perfilAtual),getRecords,onDirty:v=>{dirty=v;},canWrite:!projectArchived(project),canArchive:false,
   save:async(record,previous)=>{check();const found=getRecords().find(r=>r._id===record._id);if(previous&&(!found||JSON.stringify(found)!==JSON.stringify(previous)))throw Error("O pedido foi alterado. Reabra o módulo.");if(!previous&&found&&JSON.stringify(found)!==JSON.stringify(record))throw Error("Identificação em uso.");if(record._projectId!==scope)throw Error("Projeto inválido.");const result=await salvarRegistroSupabase(REQUEST_MODULE,record);check();atualizarDashboard();return result;},
   print:record=>{check();const saved=getRecords().find(r=>r._id===record._id);if(!saved)throw Error("Pedido não encontrado.");openModuleReport({title:"Solicitação de Serviço · "+saved.codigo,project,scopeLabel:project.nome,sections:[{name:REQUEST_MODULE,records:[saved],fields:REQUEST_FIELDS}]});}
  });window.scrollTo(0,0);return;
 }
 if(name===COMPARISON_MODULE){
  painel.hidden=true;const owner=usuarioAtual?.id,scope=projetoAtivoId||null;
  const projects=ler("Projetos"),project=projects.find(p=>p._id===scope);
  app.innerHTML='<section class="app-page"><div class="app-page-head"><div><h1>Planejado × Executado</h1><p>'+(project?esc(project.nome||"Projeto"):"Selecione um projeto para iniciar a comparação.")+'</p></div><button class="app-btn secondary" id="back">← Voltar</button></div><div id="comparison-workspace"></div></section>';
  const host=app.querySelector("#comparison-workspace"),back=app.querySelector("#back");
  const assertScope=()=>{
   if(!host.isConnected||!workspaceAuthorized||usuarioAtual?.id!==owner||(projetoAtivoId||null)!==scope||scope&&!ler("Projetos").some(p=>p._id===scope))throw Error("A conta ou o projeto mudou. Reabra o módulo.");
  };
  if(!project){
   host.innerHTML='<section class="app-panel"><h2>Selecione o projeto</h2><p>O croqui e o planejamento precisam estar vinculados ao mesmo projeto.</p><label class="app-field"><span>Projeto</span><select id="comparison-project"><option value="">Selecione...</option>'+projects.map(p=>'<option value="'+esc(p._id)+'">'+esc(p.nome||"Projeto sem nome")+'</option>').join("")+'</select></label><button type="button" class="app-btn" id="comparison-open-project">Abrir comparação</button></section>';
   const selector=host.querySelector("#comparison-project"),open=host.querySelector("#comparison-open-project");
   open.disabled=true;selector.onchange=()=>{open.disabled=!selector.value;};
   open.onclick=()=>{try{assertScope();if(!ler("Projetos").some(p=>p._id===selector.value))throw Error("Projeto indisponível.");projetoAtivoId=selector.value;abrirModulo(COMPARISON_MODULE,true);}catch(e){alert(e.message);}};
   back.onclick=voltar;window.scrollTo(0,0);return;
  }
  const croquiKey="blast-design-croqui-"+(owner||"local")+"-"+scope;
  const readLocal=()=>{try{return JSON.parse(bdStorage.getItem(croquiKey)||"null");}catch{return null;}};
  const readSources=async()=>{
   assertScope();let local=readLocal();
   if(DEMO_MODE||!navigator.onLine||owner==="local")return {sources:comparisonSourceOptions(local),notice:"Croquis disponíveis neste aparelho."};
   try{
    const {data,error}=await supabase.from("bd_croqui_documents").select("payload,updated_at").eq("owner_id",owner).eq("croqui_key",croquiKey).eq("project_id",scope).maybeSingle();
    assertScope();if(error)throw error;
    local=readLocal();
    return {sources:comparisonSourceOptions(newerComparisonDocument(local,data?.payload,data?.updated_at)),notice:"Somente o croqui deste projeto foi consultado; nenhuma informação de origem foi alterada."};
   }catch(error){assertScope();return {sources:comparisonSourceOptions(readLocal()),notice:"Não foi possível consultar a nuvem. Veja os croquis disponíveis neste aparelho ou tente atualizar."};}
  };
  const getRecords=()=>{assertScope();return ler(COMPARISON_MODULE).filter(r=>r._projectId===scope);};
  let dirty=false;
  back.onclick=()=>{if(!dirty||confirm("Sair sem salvar as alterações do planejamento?"))voltar();};
  mountComparisonWorkspace({host,project,technician:accountTechnician(usuarioAtual,perfilAtual),loadSources:readSources,getRecords,onDirty:value=>{dirty=value;},
   save:async(record,previous)=>{
    assertScope();if(record._projectId!==scope)throw Error("Projeto inválido.");
    const found=getRecords().find(r=>r._id===record._id);
    if(previous&&(!found||!isPendingPlan(found)||found.atualizado!==previous.atualizado||JSON.stringify(found)!==JSON.stringify(previous)))throw Error("Este planejamento mudou. Reabra o módulo antes de salvar.");
    if(!previous&&found)throw Error("Identificação já existente.");
    const result=await salvarRegistroSupabase(COMPARISON_MODULE,record);assertScope();atualizarDashboard();atualizarStatusConexao();return result;
   },
   remove:async record=>{assertScope();if(!getRecords().some(r=>r._id===record._id))throw Error("Registro indisponível.");await excluirRegistroSupabase(record._id,COMPARISON_MODULE);assertScope();atualizarDashboard();}
  });
  inserirRelatorioModulo(app.querySelector(".app-page"),COMPARISON_MODULE,{projectId:scope});
  window.scrollTo(0,0);return;
 }
 if(name===VOLUME_MODULE){
  painel.hidden=true;const owner=usuarioAtual?.id,scope=projetoAtivoId;
  const project=ler("Projetos").find(p=>p._id===scope);
  app.innerHTML='<section class="app-page"><div class="app-page-head"><div><h1>Topografia e Volumetria 3D</h1><p>Levantamentos métricos, estoques e comparação de superfícies.</p></div><button class="app-btn secondary" id="volume-back">← Voltar</button></div><div id="volume-host"></div></section>';
  app.querySelector("#volume-back").onclick=voltar;
  const host=app.querySelector("#volume-host");
  if(!project){
   const authorizeStart=()=>{if(!workspaceAuthorized||!host.isConnected||usuarioAtual?.id!==owner||projetoAtivoId!==scope)throw Error("A conta ou o contexto mudou. Reabra o módulo.");};
   const projects=()=>{authorizeStart();return ler("Projetos");};
   mountVolumeProjectStart({host,getProjects:projects,technician:accountTechnician(usuarioAtual,perfilAtual),
    create:async fields=>{
     authorizeStart();
     const id=globalThis.crypto?.randomUUID?.()||"proj-"+Date.now()+"-"+Math.random().toString(36).slice(2);
     const record=projectRecord({id,fields:{...fields,data:projectDate()},all:projects(),legacyBenches:ler("Bancadas")});
     if(projects().some(p=>p._id===id))throw Error("Identificação duplicada. Tente novamente.");
     await salvarRegistroSupabase("Projetos",record);
     authorizeStart();atualizarDashboard();return record;
    },
    open:id=>{
     authorizeStart();const selected=projects().find(p=>p._id===id&&!projectArchived(p));
     if(!selected)throw Error("Projeto indisponível ou arquivado. Reabra o módulo.");
     projetoAtivoId=selected._id;abrirModulo(VOLUME_MODULE,true);
    }
   });
   window.scrollTo(0,0);return;
  }
  const authorize=()=>{if(!workspaceAuthorized||!host.isConnected||usuarioAtual?.id!==owner||projetoAtivoId!==scope||!ler("Projetos").some(p=>p._id===scope))throw Error("A conta ou o projeto mudou. Reabra o módulo.");};
  host.textContent="Carregando o módulo de volumetria…";
  void import("./volumetry-ui.js").then(({mountVolumetry})=>{authorize();host.replaceChildren();mountVolumetry({host,projectName:project.nome||"Projeto",projectId:scope,responsible:accountTechnician(usuarioAtual,perfilAtual),getRecords:()=>{authorize();return registrosDoProjeto(VOLUME_MODULE);},
   save:async record=>{authorize();if(record._projectId!==scope)throw Error("Escopo inválido.");const result=await salvarRegistroSupabase(VOLUME_MODULE,record);authorize();atualizarDashboard();return result;},
   print:record=>{authorize();const saved=registrosDoProjeto(VOLUME_MODULE).find(r=>r._id===record._id);if(!saved)throw Error("Salve o levantamento primeiro.");openModuleReport({title:"Relatório · Topografia e Volumetria 3D",project,scopeLabel:project.nome,sections:[{name:VOLUME_MODULE,records:[saved],fields:VOLUME_FIELDS}]});}});
  inserirRelatorioModulo(app.querySelector(".app-page"),VOLUME_MODULE,{projectId:scope});}).catch(error=>{if(host.isConnected)host.textContent=error.message||"Não foi possível carregar o módulo.";});
  window.scrollTo(0,0);return;
 }
 if(name==="Engenharia de Fragmentação"){
  painel.hidden=true;
  const projeto=projetoAtivoId?ler("Projetos").find(p=>p._id===projetoAtivoId):null;
  const titulo=projeto?.nome?esc(projeto.nome):"Análise independente por operação";
  app.innerHTML=`<section class="app-page"><div class="app-page-head"><div><span class="app-eyebrow">ANÁLISE PÓS-DETONAÇÃO · VISÃO COMPUTACIONAL</span><h1>Engenharia de Fragmentação</h1><p>${titulo} · IA automática com revisão assistida.</p></div><button class="app-btn secondary" id="fragmentation-back">← ${projetoAtivoId?"Voltar ao projeto":"Painel principal"}</button></div><div class="app-panel" style="padding:0;overflow:hidden"><p id="fragmentation-loading" role="status" style="padding:16px">Carregando Engenharia de Fragmentação…</p><button class="app-btn secondary" id="fragmentation-retry" style="margin:16px" hidden>Reabrir módulo</button><iframe id="fragmentation-frame" title="Engenharia de Fragmentação" style="display:none;width:100%;height:calc(100vh - 190px);min-height:850px;border:0;background:#111518" referrerpolicy="same-origin"></iframe></div></section>`;
  document.getElementById("fragmentation-back").onclick=voltar;
  fragmentationFrame=app.querySelector("#fragmentation-frame");
  const retry=app.querySelector("#fragmentation-retry");
  retry.onclick=()=>abrirModulo("Engenharia de Fragmentação",false);
  carregarFragmentacao(fragmentationFrame,app.querySelector("#fragmentation-loading"),retry);
  window.scrollTo(0,0);return;
 }
 if(name===POST_MODULE){
  painel.hidden=true;const owner=usuarioAtual?.id,scope=projetoAtivoId||null;
  const projects=ler("Projetos");
  const scopes=scope?[{id:scope,label:projects.find(p=>p._id===scope)?.nome||"Projeto atual"}]:[{id:null,label:"Sem projeto vinculado"},...projects.map(p=>({id:p._id,label:p.nome||"Projeto sem nome"}))];
  app.innerHTML='<section class="app-page"><div class="app-page-head"><div><h1>Pós-Detonação</h1><p>Avaliação dos resultados observados, evidências e acompanhamento de ocorrências.</p></div><button class="app-btn secondary" id="post-back">← Voltar</button></div><div id="post-host"></div></section>';
  const host=app.querySelector("#post-host");
  const assertScope=projectId=>{if(!host.isConnected||!workspaceAuthorized||usuarioAtual?.id!==owner||(projetoAtivoId||null)!==scope||scope&&scope!==projectId||projectId&&!ler("Projetos").some(p=>p._id===projectId))throw Error("A conta ou o projeto mudou. Reabra o módulo.");};
  const sources=projectId=>{assertScope(projectId);return postSources(Object.fromEntries(POST_SOURCES.map(n=>[n,ler(n).filter(r=>(r._projectId||null)===projectId)])),projectId);};
  const records=projectId=>{assertScope(projectId);return ler(POST_MODULE).filter(r=>(r._projectId||null)===projectId);};
  let dirty=false;
  app.querySelector("#post-back").onclick=()=>{if(!dirty||confirm("Sair sem salvar as alterações da avaliação?"))voltar();};
  mountPostBlast({host,scopes,initialScope:scope,fixedScope:Boolean(scope),technician:accountTechnician(usuarioAtual,perfilAtual),getSources:sources,getRecords:records,
   onDirty:value=>{dirty=value;},
   save:async(record,previous)=>{assertScope(record._projectId||null);const found=ler(POST_MODULE).find(r=>r._id===record._id);
    if(previous&&(!found||!isPostInspection(found)||found.atualizado!==previous.atualizado||(found._projectId||null)!==(record._projectId||null)))throw Error("A avaliação mudou. Reabra antes de salvar.");
    if(!previous&&found)throw Error("Identificação já utilizada.");
    const currentSources=sources(record._projectId||null);
    for(const saved of record.fontesPos){if(previous?.fontesPos?.some(x=>x.key===saved.key))continue;const live=currentSources.find(x=>x.key===saved.key);const {relationship,...snapshot}=saved;if(!live||JSON.stringify(live)!==JSON.stringify(snapshot))throw Error("Uma fonte vinculada mudou. Selecione novamente.");}
    const result=await salvarRegistroSupabase(POST_MODULE,record);atualizarDashboard();return {...record,_syncPending:Boolean(result?.queued)};
   },
   onPrint:(selected,projectId)=>{try{assertScope(projectId);const saved=records(projectId).filter(r=>selected.some(x=>x._id===r._id));if(!saved.length)throw Error("Salve uma avaliação antes de emitir o relatório.");const project=projects.find(p=>p._id===projectId)||null;openModuleReport({title:"Relatório · Pós-Detonação",project,scopeLabel:project?.nome||"Avaliações sem projeto vinculado",sections:[{name:POST_MODULE,records:saved,fields:CAMPOS[POST_MODULE]}]});}catch(e){host.querySelector("#post-feedback").textContent=e.message;}}
  });
  window.scrollTo(0,0);return;
 }
 if(name===QUALITY_MODULE){
  painel.hidden=true;const owner=usuarioAtual?.id,scope=projetoAtivoId||null;
  const projects=ler("Projetos");
  const scopes=scope?[{id:scope,label:projects.find(p=>p._id===scope)?.nome||"Projeto atual"}]:[{id:null,label:"Sem projeto vinculado"},...projects.map(p=>({id:p._id,label:p.nome||"Projeto sem nome"}))];
  app.innerHTML='<section class="app-page"><div class="app-page-head"><div><h1>Gestão da Qualidade da Perfuração</h1><p>Inspeção de campo, evidências, ocorrências e acompanhamento de correções.</p></div><button class="app-btn secondary" id="quality-back">← Voltar</button></div><div id="quality-host"></div></section>';
  const host=app.querySelector("#quality-host");
  const assertScope=projectId=>{if(!host.isConnected||!workspaceAuthorized||usuarioAtual?.id!==owner||(projetoAtivoId||null)!==scope||scope&&scope!==projectId||projectId&&!ler("Projetos").some(p=>p._id===projectId))throw Error("A conta ou o projeto mudou. Reabra a inspeção.");};
  const sources=projectId=>{assertScope(projectId);let draft={};try{draft=JSON.parse(bdStorage.getItem("blast-design-croqui-"+(owner||"local")+"-"+(projectId||"geral"))||"{}");}catch{}return qualitySources({draft,benches:ler("Bancadas").filter(r=>(r._projectId||null)===projectId)});};
  let dirty=false;
  app.querySelector("#quality-back").onclick=()=>{if(!dirty||confirm("Sair sem salvar as alterações da inspeção?"))voltar();};
  mountQualityInspection({host,scopes,initialScope:scope,fixedScope:Boolean(scope),technician:accountTechnician(usuarioAtual,perfilAtual),
   getStaff:()=>teamRoster(ler(TEAM_MODULE)),getSources:sources,
   getRecords:projectId=>{assertScope(projectId);return ler(QUALITY_MODULE).filter(r=>(r._projectId||null)===projectId);},
   onDirty:value=>{dirty=value;},
   save:async(record,previous)=>{assertScope(record._projectId||null);
    const found=ler(QUALITY_MODULE).find(r=>r._id===record._id);
    if(previous&&(!found||!isQualityInspection(found)||found.atualizado!==previous.atualizado||(found._projectId||null)!==(record._projectId||null)))throw Error("O registro mudou. Reabra a inspeção antes de salvar.");
    if(!previous&&found)throw Error("Identificação de inspeção já utilizada.");
    if(!previous&&record.fonteInspecao&&!sources(record._projectId||null).some(x=>x.id===record.fonteInspecao.id&&x.updated===record.fonteInspecao.updated&&JSON.stringify(x.unitIds)===JSON.stringify(record.fonteInspecao.unitIds)))throw Error("A referência foi alterada. Reabra a inspeção para atualizar os dados.");
    await salvarRegistroSupabase(QUALITY_MODULE,record);atualizarDashboard();return record;
   },
   onPrint:(records,projectId)=>{try{assertScope(projectId);const saved=ler(QUALITY_MODULE).filter(r=>(r._projectId||null)===projectId&&records.some(x=>x._id===r._id));if(!saved.length)throw Error("Salve a inspeção antes de emitir o relatório.");const project=projects.find(p=>p._id===projectId)||null;openModuleReport({title:"Relatório · Gestão da Qualidade da Perfuração",project,scopeLabel:project?.nome||"Inspeções sem projeto vinculado",sections:[{name:QUALITY_MODULE,records:saved,fields:CAMPOS[QUALITY_MODULE]}]});}catch(e){host.querySelector("#quality-feedback").textContent=e.message;}}
  });
  window.scrollTo(0,0);return;
 }
 if(name==="Croqui de Perfuração"){painel.hidden=true;app.innerHTML=telaCroqui();iniciarCroqui(voltar,projetoAtivoId,usuarioAtual?.id);window.scrollTo(0,0);return;}
 if(name==="Engenharia Inteligente"){painel.hidden=true;const projectAtOpen=projetoAtivoId||null,ownerAtOpen=usuarioAtual?.id;const draftKey=engineeringDraftKey(ownerAtOpen,projectAtOpen);const assertDraftScope=()=>{if(!workspaceAuthorized||usuarioAtual?.id!==ownerAtOpen||(projetoAtivoId||null)!==projectAtOpen)throw new Error("A conta ou o projeto mudou. Reabra o módulo.");};iniciarEngenharia({app,voltar,rascunhoInicial:parseEngineeringDraft(bdStorage.getItem(draftKey)),salvarRascunho:async draft=>{assertDraftScope();await bdStorage.updateItems([draftKey],()=>({[draftKey]:JSON.stringify(draft)}));},excluirRascunho:async()=>{assertDraftScope();await bdStorage.updateItems([draftKey],()=>({[draftKey]:null}));},registros:registrosDoProjeto("Engenharia Inteligente"),fontes:{fragmentacao:registrosDoProjeto("Engenharia de Fragmentação"),bancadas:registrosDoProjeto("Bancadas"),perfuracao:registrosDoProjeto("Perfuração"),qualidade:registrosDoProjeto("Controle de Qualidade da Perfuração"),posDetonacao:registrosDoProjeto("Pós-Detonação"),custos:registrosDoProjeto("Gestão de Custos"),sismografia:registrosDoProjeto("Sismografia")},biblioteca:ler("Biblioteca Engenharia"),projectId:projetoAtivoId,salvarItemBiblioteca:salvarItemBibliotecaEngenharia,arquivarItemBiblioteca:arquivarItemBibliotecaEngenharia,salvarRegistro:async data=>{if((projetoAtivoId||null)!==projectAtOpen||usuarioAtual?.id!==ownerAtOpen)throw new Error("A conta ou o projeto mudou. Reabra o módulo antes de salvar.");data._projectId=projectAtOpen;return await salvarRegistroSupabase("Engenharia Inteligente",data);}});window.scrollTo(0,0);return;}
 if(name==="Relatórios"){
  painel.hidden=true;
  const projetosDoc=ler("Projetos");
  const projetoDoc=projetoAtivoId?projetosDoc.find(p=>p._id===projetoAtivoId):null;
  app.innerHTML=`<section class="app-page"><div class="app-page-head"><div><span class="app-eyebrow">DOCUMENTAÇÃO TÉCNICA</span><h1>Relatório técnico final</h1><p>Reúna os registros, análises, croqui e fotografias do escopo selecionado em um único documento. Relatórios individuais ficam dentro de seus respectivos módulos.</p></div><button class="app-btn secondary" id="back">${projetoAtivoId?"← Voltar ao projeto":"← Painel principal"}</button></div><section class="app-panel"><h2>Escopo do relatório</h2><label class="app-field"><span>Projeto</span><select id="pdf-scope"><option value="">Selecione um projeto</option>${projetosDoc.map(p=>'<option value="'+esc(p._id)+'">'+esc(p.nome||"Projeto sem nome")+'</option>').join("")}</select></label><p>${projetoDoc?"Somente registros vinculados a este projeto poderão ser selecionados.":"Escolha o projeto para consultar os registros disponíveis."}</p></section><section class="app-panel" id="final-report-panel"><h2>Configurar emissão do PDF</h2><form id="form-pdf" class="app-grid"><label class="app-field"><span>Título do documento</span><input name="titulo" value="RELATÓRIO TÉCNICO" required></label><label class="app-field"><span>Data de emissão</span><input name="dataEmissao" type="date" required></label><label class="app-field"><span>Revisão</span><input name="revisao" required></label><label class="app-field"><span>Responsável técnico</span><input name="responsavel" placeholder="Nome do responsável"></label><label class="app-field app-field-wide"><span>Descrição da revisão</span><input name="observacaoRevisao" value="Emissão inicial" required></label><label class="app-field app-field-wide"><span>Conclusão e parecer técnico</span><textarea name="conclusao" rows="5" placeholder="Registre resultados, conclusão técnica, ressalvas e recomendações..." required></textarea></label><section class="app-field-wide" id="final-report-selection"></section><label class="app-field-wide"><input type="checkbox" name="includeHistory"> Incluir histórico de revisões anteriores no PDF</label><div class="app-actions app-field-wide"><button class="app-btn" type="submit">Gerar relatório técnico final / PDF</button></div></form></section><section class="app-panel"><h2>Histórico de revisões</h2><div id="historico-pdf"></div></section></section>`;
  document.getElementById("back").onclick=voltar;
  const selectScope=document.getElementById("pdf-scope");selectScope.value=projetoDoc?projetoDoc._id:"";
  selectScope.onchange=()=>{projetoAtivoId=finalReportProject(selectScope.value,ler("Projetos"))?selectScope.value:null;abrirModulo("Relatórios",true);};
  const histKey="blast-design-document-history-"+(usuarioAtual?.id||"local")+"-"+(projetoAtivoId||"geral");
let hist=[];try{hist=projetoDoc?JSON.parse(bdStorage.getItem(histKey)||"[]"):[];if(!Array.isArray(hist))hist=[];}catch{hist=[];}const histNuvem=(projetoDoc?ler("Documentos"):[]).filter(x=>x._projectId===projetoDoc?._id).map(x=>({revisao:x.revisao,data:x.data,responsavel:x.responsavel,descricao:x.descricao}));hist=[...histNuvem,...hist].filter((x,i,a)=>a.findIndex(y=>[y.revisao,y.data,y.responsavel,y.descricao].join("|")===[x.revisao,x.data,x.responsavel,x.descricao].join("|"))===i);
  const box=document.getElementById("final-report-panel");
  const reportOwner=usuarioAtual?.id,reportScope=projetoDoc?._id||null;
  const formPdf=box.querySelector("#form-pdf"),selectionHost=box.querySelector("#final-report-selection"),finalSubmit=formPdf.querySelector('[type="submit"]');
  const choices=opcoesRelatorioFinal(reportScope,projetosDoc);
  const choiceLabel=choice=>{
   if(choice.kind==="record")return choice.module+" · "+(choice.module===TEAM_MODULE?[choice.record.data,choice.record.operacao].filter(Boolean).join(" · "):recordSummary(choice.record).slice(0,180));
   const metadata=choice.record?.campos||{};
   const description=[metadata.codigo,metadata.unidade,metadata.bancada,metadata.data].filter(Boolean).join(" · ");
   return (choice.kind==="archive"?"Croqui arquivado":"Croqui atual (rascunho)")+(description?" · "+description:"")+(choice.archivedAt?" · Arquivado em "+String(choice.archivedAt).slice(0,10):"");
  };
  const lines=choices.map(choice=>'<label style="display:flex;gap:0.6rem;align-items:flex-start;padding:0.5rem 0"><input type="checkbox" name="selectedRecord" value="'+esc(choice.key)+'" data-choice-kind="'+choice.kind+'"><span>'+esc(choiceLabel(choice))+'</span></label>').join("");
  selectionHost.innerHTML='<h3>Registros a incluir</h3><p>Marque somente o que deve sair no documento. Rascunhos e históricos não entram automaticamente.</p>'+(choices.length?'<div class="app-actions"><button type="button" class="app-btn secondary" data-select-saved>Marcar registros salvos</button><button type="button" class="app-btn secondary" data-clear-selection>Desmarcar todos</button></div><div>'+lines+'</div><p role="status" data-selection-count></p>':'<p class="app-empty">'+(projetoDoc?'Nenhum registro disponível neste projeto.':'Selecione um projeto para continuar.')+'</p>');
  const controls=Array.from(selectionHost.querySelectorAll('input[name="selectedRecord"]'));
  let finalBusy=false;
  const refreshSelection=()=>{
   const count=controls.filter(input=>input.checked).length,status=selectionHost.querySelector("[data-selection-count]");
   if(status)status.textContent=count+" registro(s) selecionado(s)";
   finalSubmit.disabled=finalBusy||!reportScope||!count;
  };
  selectionHost.querySelector("[data-select-saved]")?.addEventListener("click",()=>{for(const input of controls)input.checked=input.dataset.choiceKind!=="draft";refreshSelection();});
  selectionHost.querySelector("[data-clear-selection]")?.addEventListener("click",()=>{for(const input of controls)input.checked=false;refreshSelection();});
  for(const input of controls)input.addEventListener("change",refreshSelection);
  refreshSelection();
  box.querySelector('[name="dataEmissao"]').value=localDate();
  box.querySelector('[name="revisao"]').value=String(hist.length).padStart(2,"0");
  box.querySelector('[name="responsavel"]').value=projetoDoc?.responsavel||accountTechnician(usuarioAtual,perfilAtual);
const histEl=document.getElementById("historico-pdf");
histEl.innerHTML=hist.length?'<div class="app-table-wrap"><table class="app-table"><thead><tr><th>Revisão</th><th>Data</th><th>Responsável</th><th>Descrição</th></tr></thead><tbody>'+hist.slice().reverse().map(x=>'<tr><td>'+esc(x.revisao||"—")+'</td><td>'+esc(x.data||"—")+'</td><td>'+esc(x.responsavel||"—")+'</td><td>'+esc(x.descricao||"—")+'</td></tr>').join("")+'</tbody></table></div>':'<p class="app-empty">Nenhuma revisão emitida neste projeto.</p>';

  formPdf.onsubmit=async e=>{
   e.preventDefault();
   if(finalBusy||!reportScope||!workspaceAuthorized||usuarioAtual?.id!==reportOwner||projetoAtivoId!==reportScope||selectScope.value!==reportScope||!formPdf.isConnected)return;
   const form=e.currentTarget,submit=form.querySelector('[type="submit"]'),data=new FormData(form);
   finalBusy=true;submit.disabled=true;submit.textContent="Preparando documento...";
   try{await gerarRelatorioTecnicoCompleto({...Object.fromEntries(data.entries()),projectId:reportScope,owner:reportOwner,selectedKeys:data.getAll("selectedRecord"),includeHistory:data.has("includeHistory")});}
   finally{finalBusy=false;submit.textContent="Gerar relatório técnico final / PDF";refreshSelection();}
  };
  window.scrollTo(0,0);return;
 }
 const fields=CAMPOS[name]||[];painel.hidden=true;const projetoAtual=projetoAtivoId?ler("Projetos").find(p=>p._id===projetoAtivoId):null;
 app.innerHTML=`<section class="app-page"><div class="app-page-head"><div><span class="app-eyebrow">MÓDULO OPERACIONAL</span><h1>${esc(name)}</h1><p>${esc(DESCRICOES_MODULO[name]||"Cadastro e acompanhamento técnico.")}${projetoAtivoId&&projetoAtual?` · Projeto: <strong>${esc(projetoAtual.nome)}</strong>`:""}</p></div><button class="app-btn secondary" id="back">${projetoAtivoId?"← Voltar ao projeto":"← Painel principal"}</button></div><div class="app-panel"><div class="app-section-heading"><div><span class="app-eyebrow">CADASTRO</span><h2>Novo registro</h2><p>Preencha as etapas abaixo. Os campos existentes foram preservados.</p></div></div><form id="form-registro">${renderCampos(name,fields)}${name==="Gestão de Custos"?'<section class="app-form-section"><div class="app-form-section-head"><span>APURAÇÃO</span><div><h3>Resumo automático de custos</h3><p>O subtotal considera os campos preenchidos. O custo total e unitário exigem apuração completa.</p></div></div><div id="custos-resultados" class="app-grid"></div></section>':""}<div class="app-actions"><button class="app-btn" type="submit">Salvar registro</button><button class="app-btn secondary" type="reset">Limpar campos</button></div><div id="registro-feedback" class="app-feedback" role="status" aria-live="polite"></div></form></div><div class="app-panel"><div class="app-section-heading"><div><span class="app-eyebrow">HISTÓRICO</span><h2>Registros cadastrados</h2><p>Consulte os itens já registrados neste módulo.</p></div></div><div id="registros"></div></div></section>`;
 document.getElementById("back").onclick=voltar;
 const form=document.getElementById("form-registro");
 if(name==="Gestão de Custos"){
  const area=document.getElementById("custos-resultados");
  const fmt=n=>Number(n).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
  const refreshCustos=()=>{
   const vals=Object.fromEntries([...COST_FIELDS,"producaoToneladas"].map(id=>[id,form.elements.namedItem(id)?.value]));
   const result=summarizeCosts(vals);
   area.innerHTML='<div class="app-panel"><strong>'+ (result.complete?"Custo total calculado":"Subtotal informado")+'</strong><p>'+(result.partial===null?"—":fmt(result.partial))+'</p><small>'+result.count+' de '+COST_FIELDS.length+' categorias preenchidas. Informe zero quando não houver custo.</small></div><div class="app-panel"><strong>Custo por tonelada</strong><p>'+(result.perTon===null?"Preencha todas as categorias e informe produção positiva.":fmt(result.perTon)+' / t')+'</p></div>';
   if(result.invalid.length)area.insertAdjacentHTML("beforeend",'<p class="app-feedback">Confira os valores negativos ou inválidos.</p>');
  };
  form.querySelectorAll("input").forEach(el=>el.addEventListener("input",refreshCustos));refreshCustos();
 }
 if(name==="Configurações"){const configuracaoAtual=ler("Configurações").slice().reverse().find(x=>x.emailRelatorios);const emailInput=form.elements.namedItem("emailRelatorios");if(emailInput)emailInput.value=configuracaoAtual?.emailRelatorios||"gutto.marques@icloud.com";}
 const documentoInput=document.querySelector("#form-registro [data-digits-only]");
 if(documentoInput){documentoInput.addEventListener("input",()=>{documentoInput.value=documentoInput.value.replace(/\D/g,"").slice(0,14);});}
 const formRegistro=document.getElementById("form-registro");const photoPicker=bindPhotoPicker(formRegistro.querySelector('input[name="fotos"]'));const bancadaForm=name==="Bancadas"?bindBenchForm(formRegistro,{projects:ler("Projetos"),activeProject:projetoAtual?{id:projetoAtual._id,name:projetoAtual.nome||""}:null,technician:accountTechnician(usuarioAtual,perfilAtual)}):null;document.getElementById("form-registro").onsubmit=async e=>{e.preventDefault();const form=e.currentTarget;const submit=form.querySelector('[type="submit"], button:not([type])');if(form.dataset.saving==="1")return;form.dataset.saving="1";if(submit)submit.disabled=true;const ownerAtSubmit=usuarioAtual?.id;const projectAtSubmit=projetoAtivoId;const data=Object.fromEntries(new FormData(form).entries());delete data.fotos;const linkedBenchProject=bancadaForm?.project();if(bancadaForm){data.projeto=linkedBenchProject?.name||"";if(linkedBenchProject)data._projectId=linkedBenchProject.id;}if(name==="Gestão de Custos"){const result=summarizeCosts(data);if(result.invalid.length){alert("Confira os custos ou produção negativos/inválidos.");delete form.dataset.saving;if(submit)submit.disabled=false;return;}data.custoTotalApurado=result.total===null?"":Number(result.total.toFixed(2));data.custoSubtotalInformado=result.partial===null?"":Number(result.partial.toFixed(2));data.custoPorToneladaApurado=result.perTon===null?"":Number(result.perTon.toFixed(2));data.custoCategoriasPreenchidas=result.count;data.custoApuracaoCompleta=result.complete?"Completa":"Parcial";}data._id=(name==="Projetos"?"proj-":"reg-")+Date.now()+"-"+Math.random().toString(36).slice(2);if(name!=="Projetos"&&name!==TEAM_MODULE&&projetoAtivoId)data._projectId=projetoAtivoId;try{data.fotos=await photoPicker.photos();if(bancadaForm&&!bancadaForm.hasInput(data)){alert("Informe a frente, algum dado observado ou adicione uma fotografia antes de salvar.");return;}if(!Object.entries(data).some(([k,v])=>!k.startsWith("_")&&k!=="fotos"&&String(v??"").trim())&&!data.fotos.length){alert("Preencha pelo menos um campo.");return;}if(usuarioAtual?.id!==ownerAtSubmit||projetoAtivoId!==projectAtSubmit||!form.isConnected)throw new Error("A conta ou o projeto mudou durante o preenchimento. Retorne ao formulário original.");const result=await salvarRegistroSupabase(name,data);if(usuarioAtual?.id!==ownerAtSubmit)return;const items=ler(name);form.reset();const feedback=document.getElementById("registro-feedback");if(feedback)feedback.textContent=(result.localOnly?"Registro salvo neste aparelho (demonstração).":"Registro salvo neste aparelho; consulte o indicador de conexão para confirmar a sincronização.")+(data.fotos.length?" "+data.fotos.length+" fotografia(s) vinculada(s).":" Nenhuma fotografia selecionada.");renderLista(name,projetoAtivoId&&name!=="Projetos"?registrosDoProjeto(name):items);atualizarDashboard();atualizarStatusConexao();}catch(err){alert("Não foi possível confirmar o salvamento local. Seus campos foram preservados. Detalhes: "+err.message);}finally{delete form.dataset.saving;if(submit)submit.disabled=false;}};renderLista(name,projetoAtivoId&&name!=="Projetos"?registrosDoProjeto(name):ler(name));
 if(name==="Configurações"){
  const panel=document.createElement("section");panel.className="app-panel";panel.innerHTML='<h2>Cópia de segurança</h2><button type="button" class="app-btn secondary" data-backup-all>Exportar backup completo (JSON)</button>';app.querySelector(".app-page").append(panel);
  const owner=usuarioAtual?.id;panel.querySelector("[data-backup-all]").onclick=()=>{if(panel.isConnected&&workspaceAuthorized&&usuarioAtual?.id===owner)exportarBackupRegistros();};
 }else{
  const host=app.querySelector(".app-page");
  if(name===TEAM_MODULE){
   const owner=usuarioAtual?.id,scope=projetoAtivoId||null,projects=ler("Projetos");
   const scopes=scope?[{id:scope,label:projects.find(p=>p._id===scope)?.nome||"Projeto atual"}]:[{id:null,label:"Sem vínculo · relatório geral"},...projects.map(p=>({id:p._id,label:p.nome||"Projeto sem nome"}))];
   teamAttendanceUi=mountTeamAttendance({host,getRoster:()=>teamRoster(ler(TEAM_MODULE)),getOperations:()=>ler(TEAM_MODULE),scopes,currentScope:scope,fixedScope:Boolean(scope),
    save:async(record,previous)=>{
     if(!host.isConnected||!workspaceAuthorized||usuarioAtual?.id!==owner||(projetoAtivoId||null)!==scope)throw Error("A conta ou o projeto mudou. Reabra o módulo.");
     if(record._projectId&&!ler("Projetos").some(p=>p._id===record._projectId)||scope&&record._projectId!==scope)throw Error("Projeto não autorizado neste formulário.");
     if(previous&&!attendanceRows(ler(TEAM_MODULE)).some(r=>r._id===previous._id&&(r._projectId||null)===(record._projectId||null)))throw Error("Presença não encontrada neste projeto.");
     await salvarRegistroSupabase(TEAM_MODULE,record);return record;
    },onSaved:record=>{host.querySelector('[data-module-report="Equipe"]')?.dispatchEvent(new CustomEvent("team-presence-saved",{detail:record._id}));}
   });
  }
  inserirRelatorioModulo(host,name,{projectId:name==="Projetos"?null:projetoAtivoId});
 }
 atualizarDashboard();window.scrollTo(0,0);
}
function mostrarAcesso(initialMode=null,initialNotice=""){
 finishBoot();
 validatedLegacyAdmin=null;
 closeCommercialWorkspace();
 workspaceAuthorized=false;projetoAtivoId=null;fragmentationFrame=null;
 if(app)app.replaceChildren();if(painel)painel.hidden=true;
 document.body.classList.remove("bd-client-only");
 if(shell)shell.hidden=true;
 let gate=document.getElementById("bd-auth-gate");
 if(!gate){gate=document.createElement("section");gate.id="bd-auth-gate";gate.innerHTML=`<div class="bd-auth-card"><div class="bd-auth-brand">BLAST <span>360</span></div><p class="bd-auth-kicker">ACESSO À PLATAFORMA</p><h1 id="bd-auth-heading">Entrar no sistema</h1><p class="bd-auth-copy" id="bd-auth-copy">Acesse sua conta para visualizar e sincronizar os registros operacionais com segurança.</p><form id="bd-auth-form"><label>E-mail<input name="email" type="email" autocomplete="username" required></label><label>Senha<input name="password" type="password" autocomplete="current-password" required></label><button class="app-btn" type="submit">Entrar no BLAST 360</button><button id="bd-create-invite-account" type="button" class="app-btn secondary">Criar minha conta</button><button id="bd-forgot-password" type="button" class="app-btn secondary">Esqueci minha senha</button></form><form id="bd-registration-form" hidden><label>Nome completo<input name="fullName" autocomplete="name" required maxlength="120"></label><label>E-mail<input name="email" type="email" autocomplete="email" required maxlength="254"></label><label>Crie uma senha<input name="password" type="password" autocomplete="new-password" minlength="10" maxlength="72" required></label><label>Confirme a senha<input name="confirmation" type="password" autocomplete="new-password" minlength="10" maxlength="72" required></label><p class="bd-auth-copy">Use pelo menos 10 caracteres. A confirmação de e-mail é necessária. O cadastro não gera cobrança nem libera assinatura.</p><button class="app-btn" type="submit">Solicitar cadastro</button><button class="app-btn secondary" id="bd-registration-back" type="button">Já tenho uma conta</button></form><form id="bd-recovery-request" hidden><label>E-mail da sua conta<input name="email" type="email" autocomplete="email" maxlength="254" required></label><button class="app-btn" type="submit">Enviar link de recuperação</button><button class="app-btn secondary" id="bd-recovery-back" type="button">Voltar ao login</button></form><form id="bd-recovery-reset" hidden><label>Nova senha<input name="password" type="password" autocomplete="new-password" minlength="10" maxlength="72" required></label><label>Confirme a nova senha<input name="confirmation" type="password" autocomplete="new-password" minlength="10" maxlength="72" required></label><button class="app-btn" type="submit">Alterar senha</button></form><div id="bd-recovery-controls" hidden><button class="app-btn secondary" id="bd-recovery-cancel" type="button">Encerrar recuperação e voltar ao login</button></div><div id="bd-auth-message" role="status" aria-live="polite"></div><p class="bd-auth-copy" style="margin:14px 0 0"><a href="/planos" style="color:#f2c400">Conheça as propostas de planos</a></p></div>`;document.body.prepend(gate);}
 gate.hidden=false;
 const form=document.getElementById("bd-auth-form"),registration=document.getElementById("bd-registration-form"),requestForm=document.getElementById("bd-recovery-request"),resetForm=document.getElementById("bd-recovery-reset"),controls=document.getElementById("bd-recovery-controls"),message=document.getElementById("bd-auth-message");
 const mode=(view="login",notice="")=>{
  if(recoveryPending)view="reset";
  form.hidden=view!=="login";registration.hidden=view!=="signup";requestForm.hidden=view!=="request";
  resetForm.hidden=view!=="reset"||!recoveryActor||recoveryUpdated;controls.hidden=view!=="reset";
  const title={login:"Entrar no sistema",signup:"Criar minha conta",request:"Recuperar acesso",reset:"Redefinir senha"};
  const copy={login:"Acesse sua conta para visualizar e sincronizar os registros operacionais com segurança.",signup:"Crie suas credenciais pessoais para acessar o Blast 360 após a confirmação do e-mail e a autorização do plano ou convite.",request:"Informe o e-mail cadastrado. Um link de recuperação poderá ser enviado para sua conta.",reset:recoveryUpdated?"Senha alterada. Encerre esta sessão para entrar novamente.":recoveryActor?"Defina uma nova senha para sua conta. O acesso operacional permanece bloqueado durante a recuperação.":"Aguarde a validação do link. Se estiver expirado, encerre a recuperação e solicite outro."};
  document.getElementById("bd-auth-heading").textContent=title[view];
  document.getElementById("bd-auth-copy").textContent=copy[view];
  message.textContent=notice;
 };
 for(const f of [form,registration,requestForm,resetForm])f.reset();
 for(const b of gate.querySelectorAll("button"))b.disabled=false;
 mode(initialMode||(new URLSearchParams(location.search).get("cadastro")==="1"?"signup":"login"),initialNotice);
 document.getElementById("bd-create-invite-account").onclick=()=>{
  registration.elements.email.value=form.elements.email.value;form.elements.password.value="";mode("signup");
 };
 document.getElementById("bd-registration-back").onclick=()=>{form.elements.email.value=registration.elements.email.value;registration.reset();mode("login");};
 document.getElementById("bd-forgot-password").onclick=()=>{requestForm.elements.email.value=form.elements.email.value;form.elements.password.value="";mode("request");};
 document.getElementById("bd-recovery-back").onclick=()=>{form.elements.email.value=requestForm.elements.email.value;requestForm.reset();mode("login");};
 requestForm.onsubmit=async e=>{
  e.preventDefault();const buttons=[...requestForm.querySelectorAll("button")];
  if(recoveryPending||buttons[0].disabled||!requestForm.reportValidity())return;
  let email;try{email=recoveryEmail(requestForm.elements.email.value);}catch(err){message.textContent=err.message;return;}
  buttons.forEach(b=>b.disabled=true);message.textContent="Solicitando recuperação...";
  try{const notice=await requestPasswordRecovery(supabase.auth,email,location.origin);form.elements.email.value=email;requestForm.reset();mode("login",notice);}
  catch(err){message.textContent=err.message;}
  finally{buttons.forEach(b=>b.disabled=false);}
 };
 resetForm.onsubmit=async e=>{
  e.preventDefault();const button=resetForm.querySelector("button"),cancel=document.getElementById("bd-recovery-cancel");
  if(!recoveryPending||!recoveryActor||recoveryUpdated||button.disabled||!resetForm.reportValidity())return;
  const values=Object.fromEntries(new FormData(resetForm));
  try{recoveryPassword(values.password,values.confirmation);}catch(err){message.textContent=err.message;return;}
  button.disabled=true;cancel.disabled=true;message.textContent="Validando e alterando senha...";
  try{
   await changeRecoveredPassword(supabase.auth,{actor:recoveryActor,password:values.password,confirmation:values.confirmation});
   recoveryUpdated=true;resetForm.reset();mode("reset","Senha alterada. Encerrando a sessão de recuperação...");
   recoveryNotice="Senha alterada com sucesso. Entre novamente com a nova senha.";
   await closeRecoverySession(supabase.auth);
   markRecoveryPending(false);recoveryActor=null;recoveryUpdated=false;clearRecoveryLocation();mostrarAcesso("login",recoveryNotice);recoveryNotice="";
  }catch(err){message.textContent=err.message;}
  finally{resetForm.reset();button.disabled=false;cancel.disabled=false;}
 };
 document.getElementById("bd-recovery-cancel").onclick=async()=>{
  const cancel=document.getElementById("bd-recovery-cancel");if(cancel.disabled)return;cancel.disabled=true;
  try{
   const {data,error}=await supabase.auth.getSession();
   if(error)throw Error("Não foi possível verificar a sessão. Tente novamente.");
   if(data?.session){if(recoveryUpdated)await closeRecoverySession(supabase.auth);else{const result=await supabase.auth.signOut({scope:"local"});if(result.error)throw Error("Não foi possível encerrar a sessão. Tente novamente.");}}
   markRecoveryPending(false);recoveryActor=null;recoveryUpdated=false;clearRecoveryLocation();mostrarAcesso("login",recoveryNotice);recoveryNotice="";
  }catch(err){message.textContent=err.message;}
  finally{cancel.disabled=false;}
 };
 registration.onsubmit=async e=>{
  e.preventDefault();const buttons=[...registration.querySelectorAll("button")];if(recoveryPending||buttons[0].disabled||!registration.reportValidity())return;
  const values=Object.fromEntries(new FormData(registration));try{registrationInput(values,location.origin);}catch(err){message.textContent=err.message;return;}
  buttons.forEach(b=>b.disabled=true);message.textContent="Solicitando cadastro...";
  try{
   const result=await registerCustomer(supabase.auth,values,location.origin);
   registration.reset();form.elements.email.value=values.email;
   if(result.status==="confirmed"){usuarioAtual=result.user;await validarAcessoDaConta();gate.hidden=true;}
   else mode("login","Confira seu e-mail para confirmar o cadastro. Se você já possui uma conta, entre com suas credenciais. Nenhum plano foi contratado.");
  }catch(err){message.textContent=registrationError(err);}
  finally{registration.elements.password.value="";registration.elements.confirmation.value="";buttons.forEach(b=>b.disabled=false);}
 };
 form.onsubmit=async e=>{e.preventDefault();const button=form.querySelector("button");if(recoveryPending||button.disabled)return;const buttons=[...form.querySelectorAll("button")];buttons.forEach(b=>b.disabled=true);message.textContent="Validando acesso...";const values=new FormData(form);try{const {data,error}=await supabase.auth.signInWithPassword({email:values.get("email"),password:values.get("password")});if(error){message.textContent=error.code==="email_not_confirmed"?"Confirme o e-mail antes de entrar.":"Não foi possível entrar. Confira o e-mail e a senha.";return;}if(recoveryPending)return;usuarioAtual=data.user;await validarAcessoDaConta();gate.hidden=true;}catch(err){message.textContent=falhaDeConexao(err)?"Não foi possível conectar. Verifique a internet e tente novamente.":"Falha ao validar o acesso. Tente novamente.";if(usuarioAtual){try{await supabase.auth.signOut();}catch{}usuarioAtual=null;}}finally{form.elements.password.value="";buttons.forEach(b=>b.disabled=false);}};
}
function adicionarControleSessao(){
 if(DEMO_MODE)return;
 const commercialLink=document.getElementById("open-commercial-plans");
 if(commercialLink)commercialLink.hidden=false;
 const actions=document.querySelector(".bd-top-actions");if(!actions)return;
 if(!document.getElementById("bd-connection-status")){
  const status=document.createElement("button");status.id="bd-connection-status";status.type="button";status.setAttribute("aria-live","polite");status.title="Tentar sincronizar registros pendentes";status.onclick=()=>sincronizarFilaOffline();actions.prepend(status);atualizarStatusConexao();
 }
 if(document.getElementById("bd-logout"))return;
 const b=document.createElement("button");b.id="bd-logout";b.className="app-btn secondary";b.type="button";b.textContent="Sair";b.onclick=async()=>{await supabase.auth.signOut();usuarioAtual=null;mostrarAcesso();};actions.append(b);
}
function iniciarInterface(){
 finishBoot();
 closeCommercialWorkspace();
 workspaceAuthorized=true;
 adicionarControleSessao();
 if(interfaceIniciada){atualizarStatusConexao();restoreWorkspace();return;}
 interfaceIniciada=true;
 setupWorkspaceShell();
 iniciarPonteEngenhariaFragmentacao();
 if(!app||!painel){console.error("BLAST 360: estrutura principal não encontrada.");return;}
 window.addEventListener("online",()=>{atualizarStatusConexao();sincronizarFilaOffline();});
 window.addEventListener("offline",()=>atualizarStatusConexao());
 atualizarStatusConexao();

 document.querySelectorAll("[data-home]").forEach(btn=>btn.onclick=()=>{history.pushState({},"",location.pathname);mostrarPainel();});
 document.addEventListener("click",event=>{
  const projectsBtn=event.target.closest("#open-projects");
  if(!projectsBtn)return;
  event.preventDefault();
  event.stopPropagation();
  abrirModulo("Projetos");
 },true);
 const portalBtn=document.getElementById("open-client-portal");
 const abrirPortalTela=()=>{projetoAtivoId=null;history.pushState({portal:true},"","#portal");painel.hidden=true;abrirPortal(app);window.scrollTo(0,0);};
 if(portalBtn)portalBtn.onclick=abrirPortalTela; 
  document.querySelectorAll("[data-module]").forEach(card=>{
  card.setAttribute("role","button");card.setAttribute("tabindex","0");
  card.onclick=()=>{projetoAtivoId=null;abrirModulo(card.dataset.module);};
  card.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();projetoAtivoId=null;abrirModulo(card.dataset.module);}};
 });
 window.addEventListener("popstate",restoreWorkspace);restoreWorkspace();
}
function restoreWorkspace(){
  if(!workspaceAuthorized)return;
  const route=workspaceRoute(location.hash);
  if(route.type==="portal"){projetoAtivoId=null;painel.hidden=true;abrirPortal(app);return;}
  if(route.type==="project"){
   if(ler("Projetos").some(p=>p._id===route.projectId))abrirAreaProjeto(route.projectId,false);
   else mostrarPainel();
   return;
  }
  if(route.type==="module"&&(CAMPOS[route.module]||["Croqui de Perfuração","Engenharia Inteligente","Engenharia de Fragmentação","Relatórios","Biblioteca de Normas"].includes(route.module))){
   if(route.projectId&&!ler("Projetos").some(p=>p._id===route.projectId)){mostrarPainel();return;}
   projetoAtivoId=route.projectId;abrirModulo(route.module,false);return;
  }
  mostrarPainel();
 }

function mostrarPortalCliente(){
 finishBoot();
 closeCommercialWorkspace();
 workspaceAuthorized=false;projetoAtivoId=null;fragmentationFrame=null;
 document.body.classList.add("bd-client-only");
 if(shell)shell.hidden=false;
 if(painel)painel.hidden=true;
 app.innerHTML="";
 abrirPortal(app);
}
async function validarAcessoDaConta(){
 if(recoveryPending)throw new Error("Conclua a recuperação de senha antes de acessar o aplicativo.");
 validatedLegacyAdmin=null;
 perfilAtual=null;const ownerAtValidation=usuarioAtual?.id;if(!ownerAtValidation)throw new Error("Sessão indisponível.");
 const profileKey=PROFILE_CACHE_PREFIX+ownerAtValidation;let profile=null;
 try{
  const resposta=await supabase.from("bd_profiles").select("user_id,full_name,role,active").eq("user_id",ownerAtValidation).maybeSingle();
  if(usuarioAtual?.id!==ownerAtValidation)throw new Error("A sessão mudou durante a validação.");
  if(resposta.error)throw resposta.error;
  profile=resposta.data;
  if(profile){try{bdStorage.setItem(profileKey,JSON.stringify({...profile,validatedAt:new Date().toISOString()}));}catch(cacheError){console.warn("BLAST 360: cache local do perfil indisponível; validação online mantida.",cacheError);}}else{try{bdStorage.removeItem(profileKey);}catch{}}
 }catch(error){
  if(!falhaDeConexao(error))throw error;
  try{profile=JSON.parse(bdStorage.getItem(profileKey)||"null");}catch{profile=null;}
  if(!profile)throw new Error("Este aparelho ainda não possui perfil validado para uso offline. Conecte-se à internet e entre novamente.");
 }
 if(usuarioAtual?.id!==ownerAtValidation)throw new Error("A sessão mudou durante a validação.");
 perfilAtual=profile;
 if(!profile){
  if(!navigator.onLine)throw new Error("O acesso comercial requer internet.");
  const {data,error}=await supabase.rpc("bd_commercial_my_account_status");
  if(usuarioAtual?.id!==ownerAtValidation)throw new Error("A sessão mudou durante a validação.");
  if(error)throw new Error("Não foi possível consultar o cadastro comercial.");
  const memberships=decodeMemberships(data);
  
  closeCommercialWorkspace();workspaceAuthorized=false;projetoAtivoId=null;fragmentationFrame=null;
  if(app)app.replaceChildren();if(painel)painel.hidden=true;if(shell)shell.hidden=true;
  document.body.classList.remove("bd-client-only");
  const gate=document.getElementById("bd-auth-gate");if(gate)gate.hidden=true;
  const host=document.createElement("main");host.id="bd-commercial-workspace";document.body.append(host);finishBoot();
  disposeCommercialWorkspace=mountCommercialWorkspace({host,client:supabase,actor:ownerAtValidation,memberships,
   fields:CAMPOS,renderFields:renderCampos,technician:accountTechnician(usuarioAtual,perfilAtual),isCurrent:actor=>usuarioAtual?.id===actor,onMembershipChanged:validarAcessoDaConta,
   onLogout:async()=>{await supabase.auth.signOut();usuarioAtual=null;mostrarAcesso();}
  });
  return;
 }
 if(!profile.active)throw new Error("Perfil desativado. Solicite acesso ao administrador.");
 if(profile.role==="client"){if(!navigator.onLine)throw new Error("O Portal do Cliente permanece disponível somente com conexão à internet.");mostrarPortalCliente();return;}
 if(profile.role!=="admin")throw new Error("Perfil sem permissão para acessar o ambiente administrativo.");
 validatedLegacyAdmin=ownerAtValidation;
 document.body.classList.remove("bd-client-only");
 await carregarRegistrosSupabase();
 if(usuarioAtual?.id!==ownerAtValidation)throw new Error("A sessão mudou durante o carregamento.");
 if(shell)shell.hidden=false;
 iniciarInterface();
}
async function iniciarAutenticado(){
 if(DEMO_MODE){usuarioAtual={id:"local"};document.body.classList.add("bd-demo-mode");if(shell)shell.hidden=false;iniciarInterface();return;}
 const {data:{session},error}=await supabase.auth.getSession();
 if(recoveryPending){mostrarAcesso("reset");return;}
 if(error||!session){mostrarAcesso();return;}
 usuarioAtual=session.user;
 try{await validarAcessoDaConta();}
 catch(err){mostrarAcesso();const m=document.getElementById("bd-auth-message");if(m)m.textContent="Erro ao validar o acesso: "+err.message;}
}
inicializarArmazenamento().then(iniciarAutenticado).catch(error=>{console.error("BLAST 360: não foi possível inicializar o armazenamento local.",error);mostrarAcesso();const m=document.getElementById("bd-auth-message");if(m)m.textContent="Não foi possível preparar o armazenamento deste aparelho: "+error.message;});
if(!DEMO_MODE)observePasswordRecovery(actor=>{
 // Never call another Auth method within this callback (the SDK may hold a lock).
 recoveryActor=actor;recoveryUpdated=false;markRecoveryPending(true);
 usuarioAtual=null;perfilAtual=null;validatedLegacyAdmin=null;
 setTimeout(()=>{if(recoveryPending)mostrarAcesso("reset");},0);
});
if(!DEMO_MODE)supabase.auth.onAuthStateChange((event)=>{
 if(event==="SIGNED_OUT"){
  usuarioAtual=null;perfilAtual=null;projetoAtivoId=null;markRecoveryPending(false);recoveryActor=null;recoveryUpdated=false;clearRecoveryLocation();
  document.body.classList.remove("bd-client-only");mostrarAcesso("login",recoveryNotice);
 }
});





