// Contrato compartilhado: somente contagens agregadas, nunca dados brutos.
export const ENGINEERING_AI_MODEL="@cf/google/gemma-4-26b-a4b-it";
const keys=["required","complete","blockers","historyTotal","historyDocumented","financeTotal","financeUsable","financeGroups","linkedSources"];
const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000;
export function validateReviewSnapshot(input){
 if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).length!==keys.length||!keys.every(k=>Object.hasOwn(input,k)&&valid(input[k])))throw Error("Resumo inválido.");
 if(input.complete>input.required||input.historyDocumented>input.historyTotal||input.financeUsable>input.financeTotal||input.financeGroups>Math.floor(input.financeUsable/2)||input.linkedSources>6)throw Error("Resumo inconsistente.");
 return Object.fromEntries(keys.map(k=>[k,input[k]]));
}
export function makeReviewSnapshot(report,history=[]){
 const q=report?.qualidadeDados||{}, finance=report?.integracaoDados?.historicoEconomico||{};
 const count=n=>valid(n)?n:0, previous=Array.isArray(history)?history:[];
 return validateReviewSnapshot({required:count(q.required),complete:count(q.completeRequired),blockers:count(q.blockingCount),historyTotal:count(previous.length),historyDocumented:count(previous.filter(x=>x?.controleDocumental&&typeof x.controleDocumental==="object").length),financeTotal:count(finance.totalRecords),financeUsable:count(finance.usableRecords),financeGroups:count(Array.isArray(finance.comparableGroups)?finance.comparableGroups.length:0),linkedSources:count(Object.keys(report?.fontesRelacionadas||{}).length)});
}
export function reviewEvidence(snapshot){
 const s=validateReviewSnapshot(snapshot),entries=[];
 const add=(id,title,fact,action)=>entries.push({id,title,fact,action});
 if(s.blockers)add("doc_blockers","Pendências documentais",s.blockers+" pendências bloqueantes da validação local.","Revisar as pendências no diagnóstico de qualidade dos dados.");
 if(s.complete<s.required)add("doc_gaps","Preenchimento incompleto",s.complete+" de "+s.required+" campos obrigatórios registrados.","Conferir os campos obrigatórios e suas fontes.");
 if(s.required&&s.complete===s.required&&!s.blockers)add("doc_complete","Preenchimento registrado",s.complete+" de "+s.required+" campos obrigatórios registrados.","Conferir rastreabilidade; preenchimento não equivale a aprovação.");
 if(s.linkedSources)add("source_available","Fontes vinculadas",s.linkedSources+" tipos de fonte vinculados.","Conferir a origem e a identificação dos registros.");
 else add("source_missing","Fontes ainda não vinculadas","Nenhum registro de origem vinculado na análise.","Vincular as fontes disponíveis, sem inventar informações.");
 if(!s.historyTotal)add("history_missing","Histórico limitado","Nenhuma análise anterior disponível no escopo.","Registrar e revisar as análises futuras.");
 else if(s.historyDocumented<s.historyTotal)add("history_gap","Rastreabilidade histórica",s.historyDocumented+" de "+s.historyTotal+" análises anteriores têm controle documental registrado.","Conferir a documentação das análises anteriores.");
 else add("history_available","Histórico documentado",s.historyTotal+" análises anteriores com controle documental registrado.","Conferir as revisões anteriores.");
 if(!s.financeTotal)add("finance_missing","Histórico contábil ausente","Nenhum registro de custos disponível no escopo.","Cadastrar registros contábeis disponíveis.");
 else{
  if(s.financeUsable<s.financeTotal)add("finance_gap","Lacunas na apuração",s.financeUsable+" de "+s.financeTotal+" registros de custo aptos à conferência contábil pela validação local.","Conferir lançamentos incompletos e critérios de apuração.");
  if(s.financeUsable&&!s.financeGroups)add("finance_basis","Bases contábeis distintas","Nenhum grupo de registros com base contábil equivalente identificado.","Conferir período, abrangência e critério de apuração antes de comparar.");
  if(s.financeGroups)add("finance_available","Base de comparação contábil",s.financeGroups+" grupos com critérios contábeis equivalentes.","Revisar a equivalência da base antes de interpretar diferenças financeiras.");
 }
 return entries;
}
// O modelo escolhe prioridades e a conclusão de revisão. O servidor
// reconstrói os textos de evidência; não exibe texto livre ou valores inventados.
export function validateModelReview(raw,evidence){
 let v=raw?.choices?.[0]?.message?.content??raw?.response??raw;
 if(typeof v==="string")v=JSON.parse(v.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,"").replace(/\s*\x60\x60\x60$/,""));
 if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).sort().join(",")!=="conclusion,ordered_ids"||!Array.isArray(v.ordered_ids)||v.ordered_ids.length<2||v.ordered_ids.length>4||new Set(v.ordered_ids).size!==v.ordered_ids.length||!["documentacao","contabilidade","historico","integrada"].includes(v.conclusion))throw Error("Formato inválido.");
 const byId=new Map(evidence.map(e=>[e.id,e])),findings=v.ordered_ids.map(id=>byId.get(id));
 if(findings.some(x=>!x)||(byId.has("doc_blockers")&&findings[0]?.id!=="doc_blockers"))throw Error("Evidência inválida ou pendência omitida.");
 const categories=new Set(findings.map(e=>e.id.startsWith("finance_")?"contabilidade":e.id.startsWith("history_")?"historico":"documentacao"));
 if(v.conclusion==="integrada"?categories.size<2:!categories.has(v.conclusion))throw Error("Conclusão sem suporte.");
 const labels={documentacao:"Priorizar a revisão documental e conferência das fontes selecionadas.",contabilidade:"Priorizar a conferência de lançamentos e critérios contábeis, sem inferir causas operacionais.",historico:"Priorizar a documentação e revisão dos registros anteriores.",integrada:"Revisar conjuntamente as evidências documentais, históricas ou contábeis destacadas."};
 return {findings,conclusion:labels[v.conclusion],focus:v.conclusion};
}
