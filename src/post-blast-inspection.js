// Documentary post-event observations only. No operational clearance, safety
// inference, classification of blast effectiveness, or design recommendations.
import {validDate} from "./fragmentation-validation.js";
import {isQualityInspection,qualityMetrics} from "./quality-inspection.js";
export const POST_MODULE="Pós-Detonação";
export const POST_VERSION="pos-inspecao-v2";
export const isPostInspection=r=>r?.versaoPosDetonacao===POST_VERSION;
export const POST_SOURCES=["Bancadas","Controle de Qualidade da Perfuração","Comparativo Planejado × Executado","Engenharia de Fragmentação","Sismografia","Gestão de Custos"];
export const OBS_STATE={unknown:"Não avaliado",observed:"Observação registrada",issue:"Ocorrência observada",inconclusive:"Inconclusivo",na:"Não aplicável"};
export const POST_CHECKS=Object.freeze([
 {key:"fragmentacao",label:"Fragmentação visual",options:["Muito fina","Fina","Intermediária","Grosseira","Heterogênea"],group:"Material e pilha"},
 {key:"matacoes",label:"Presença visual de blocos maiores",options:["Não observados no trecho avaliado","Observados isoladamente","Observados em múltiplos pontos"],group:"Material e pilha"},
 {key:"finos",label:"Presença visual de finos",options:["Não observados no trecho avaliado","Observados","Distribuição variável"],group:"Material e pilha"},
 {key:"deslocamento",label:"Acomodação e distribuição da pilha",options:["Regular","Irregular","Distribuição localizada","Distribuição heterogênea"],group:"Material e pilha"},
 {key:"piso",label:"Condição aparente do piso / pé",options:["Regular no trecho avaliado","Irregular","Material remanescente"],group:"Frente e área observada"},
 {key:"backbreak",label:"Condição aparente da crista / face",options:["Sem alteração observada no trecho","Alteração observada","Trincas aparentes"],group:"Frente e área observada"},
 {key:"projecao",label:"Evidências de fragmentos fora da área avaliada",options:["Não observadas no trecho avaliado","Evidência observada"],group:"Frente e área observada"},
 {key:"acesso",label:"Condição aparente de acessos e entorno",options:["Sem alteração observada no trecho","Alteração observada"],group:"Frente e área observada"}
]);
export const ISSUE_STATES={open:"Aberta",progress:"Em tratamento",recheck:"Aguardando verificação",closed:"Encerrada documentalmente"};
export const POST_PRIORITIES={low:"Baixa",medium:"Moderada",high:"Alta",critical:"Crítica — avaliação responsável"};
const str=(v,max=500)=>typeof v==="string"||typeof v==="number"?String(v).trim().slice(0,max):"";
const arr=v=>Array.isArray(v)?v:[];
const own=(obj,k)=>Object.hasOwn(obj,k);
const norm=v=>str(v).replace(/\s+/g," ").toLocaleLowerCase("pt-BR");
const validTime=v=>!v||/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
export const observationValue=(r,key)=>isPostInspection(r)?((["observed","issue"].includes(r.avaliacoesPos?.[key]?.state))?str(r.avaliacoesPos[key].value):""):(!/^(não avaliad[oa]|não informado|registro inconclusivo|inconclusivo)$/i.test(str(r?.[key]))?str(r?.[key]):"");
export function postSources(recordsByModule={},projectId=null){
 const results=[];
 for(const module of POST_SOURCES)for(const r of arr(recordsByModule[module])){
  if(!r?._id||(r._projectId||null)!==(projectId||null))continue;
  const isFrag=module==="Engenharia de Fragmentação";
  const bench=str(module==="Bancadas"?r.codigo||r.bancada||r.frente:isFrag?r.metadata?.bench:r.bancada);
  const date=str(isFrag?r.metadata?.date:r.data||r.dataInspecao,10);
  const id=str(r._id,160), revision=str(r._sourceRevision||r.atualizado||r.updatedAt||r.revisaoInspecao||r.dataAnalise||"",100);
  let detail="";
  if(module==="Bancadas")detail=str(r.material);
  if(module==="Controle de Qualidade da Perfuração"&&isQualityInspection(r)){const m=qualityMetrics(r);detail=m.checkCount+"/"+m.checkTotal+" verificações; "+m.open+" ocorrência(s) pendente(s).";}
  if(isFrag){const photos=Array.isArray(r.photos)?r.photos:[r];detail=photos.filter(p=>Number.isInteger(p?.analysis?.count)&&p.analysis.count>0).length+" fotografia(s) com medição registrada — área aparente; consulte a análise original.";}
  if(module==="Sismografia")detail="Consulte a medição e a respectiva avaliação no módulo de origem.";
  if(module==="Gestão de Custos")detail="Consulte período, categorias e massa no lançamento original.";
  if(module==="Comparativo Planejado × Executado")detail="Consulte a comparação registrada; não é avaliação pós-detonação.";
  results.push({key:JSON.stringify([module,id]),module,id,projectId:projectId||null,bench,date,revision,detail,litologia:module==="Bancadas"?str(r.material):""});
 }
 return results;
}
export function postSourceCheck(source,{projectId,bench,eventDate,inspectionDate=eventDate}){
 if(!source||!POST_SOURCES.includes(source.module)||!source.id||(source.projectId||null)!==(projectId||null))return {valid:false,reason:"Fonte de outro projeto ou sem identificação."};
 if(!source.bench||!bench||norm(source.bench)!==norm(bench))return {valid:false,reason:"Identificação de bancada diferente ou ausente."};
 if(!validDate(eventDate)||!validDate(inspectionDate)||inspectionDate<eventDate)return {valid:false,reason:"Informe as datas válidas do evento e da inspeção."};
 if(!validDate(source.date))return {valid:false,reason:"Data de origem ausente ou inválida."};
 // Characterization and pre-event inspections can precede the event.
 if(["Bancadas","Controle de Qualidade da Perfuração","Comparativo Planejado × Executado"].includes(source.module)){
  if(source.date>eventDate)return {valid:false,reason:"A data da referência é posterior ao evento registrado."};
  return {valid:true,relationship:"Referência documental anterior ou da mesma data; vínculo não prova equivalência."};
 }
 if(source.module==="Engenharia de Fragmentação"){if(source.date<eventDate||source.date>inspectionDate)return {valid:false,reason:"Data da análise fora do intervalo entre evento e inspeção; confira as datas."};return {valid:true,relationship:"Análise registrada na mesma bancada durante o período da avaliação; associação documental declarada, não prova equivalência."};}
 if(source.module==="Gestão de Custos")return {valid:true,relationship:"Referência contábil; período e abrangência devem ser conferidos no lançamento."};
 if(source.date!==eventDate)return {valid:false,reason:"Data de medição/análise diferente da data do evento; não associe automaticamente."};
 return {valid:true,relationship:"Mesma bancada e data declaradas; confirme o evento no documento de origem."};
}
export function postMetrics(record={}){
 const counts={total:POST_CHECKS.length,observed:0,issue:0,unknown:0,inconclusive:0,na:0};
 for(const {key} of POST_CHECKS){const state=record.avaliacoesPos?.[key]?.state;counts[own(OBS_STATE,state)?state:"unknown"]++;}
 const assessed=counts.observed+counts.issue;
 const issues=arr(record.ocorrenciasPos);
 return {...counts,assessed,coverage:counts.total-counts.na>0?assessed/(counts.total-counts.na)*100:null,
  open:issues.filter(i=>i.state!=="closed").length,closed:issues.filter(i=>i.state==="closed").length};
}
export function postHistorySummary(records=[]){
 const current=arr(records).filter(isPostInspection);
 return {inspections:current.length,legacy:arr(records).length-current.length,pending:current.reduce((n,r)=>n+postMetrics(r).open,0),incomplete:current.filter(r=>postMetrics(r).unknown+postMetrics(r).inconclusive>0).length};
}
export function postRecord({id,scope,fields,observations,issues,links,photos,availableSources=[],previous,now=new Date().toISOString()}){
 const eventDate=str(fields.data,30),inspectionDate=str(fields.dataInspecao,30),bench=str(fields.bancada,160),responsavel=str(fields.responsavel,160);
 if(!id||!bench||!responsavel||!validDate(eventDate)||!validDate(inspectionDate)||inspectionDate<eventDate)throw Error("Informe bancada, responsável e datas válidas (inspeção igual ou posterior ao evento).");
 if(!validTime(str(fields.hora,30)))throw Error("Horário do evento inválido.");
 if(!str(fields.abrangencia,500))throw Error("Informe a área observada e/ou as limitações da avaliação.");
 if(previous&&(!isPostInspection(previous)||previous._id!==id||(previous._projectId||null)!==(scope||null)))throw Error("Registro ou projeto incompatível.");
 if(previous&&(norm(previous.bancada)!==norm(bench)||previous.data!==eventDate||str(previous.hora)!==str(fields.hora)||str(previous.referenciaEvento)!==str(fields.referenciaEvento)))throw Error("A identificação do evento já emitido não pode ser alterada. Registre uma nova inspeção.");
 const notes={};
 for(const item of POST_CHECKS){
  const input=observations?.[item.key]||{},state=own(OBS_STATE,input.state)?input.state:"unknown";
  const value=str(input.value,160),detail=str(input.detail,600);
  if(["observed","issue"].includes(state)&&!item.options.includes(value))throw Error("Selecione o resultado observado em "+item.label+".");
  if(state==="issue"&&/^não observad|^sem alteração/i.test(value))throw Error("O resultado de "+item.label+" contradiz a declaração de ocorrência.");
  if(["issue","inconclusive","na"].includes(state)&&!detail)throw Error("Justifique a situação de "+item.label+".");
  // The UI never retains a result when it is not an observation.
  notes[item.key]={state,value:["observed","issue"].includes(state)?value:"",detail};
 }
 const before=arr(previous?.ocorrenciasPos),ids=new Set(),rows=[];
 for(const i of arr(issues)){
  const row={id:str(i.id,100),categoria:str(i.categoria,100),descricao:str(i.descricao,1200),evidencia:str(i.evidencia,300),prioridade:own(POST_PRIORITIES,i.prioridade)?i.prioridade:"",responsavel:str(i.responsavel,160),prazo:str(i.prazo,10),state:own(ISSUE_STATES,i.state)?i.state:"open",acao:str(i.acao,1000),verificacao:str(i.verificacao,1000),revisor:str(i.revisor,160),dataVerificacao:str(i.dataVerificacao,10)};
  if(!row.id||ids.has(row.id)||![...POST_CHECKS.map(x=>x.key),"geral"].includes(row.categoria)||!row.descricao||!row.prioridade)throw Error("Informe categoria, descrição e prioridade de cada ocorrência.");
  if(row.prazo&&(!validDate(row.prazo)||row.prazo<inspectionDate))throw Error("Prazo da ocorrência inválido ou anterior à inspeção.");
  if(row.state!=="open"&&!row.responsavel)throw Error("Informe o responsável pelo tratamento da ocorrência.");
  if(row.state==="closed"&&(!row.acao||!row.verificacao||!row.revisor||!validDate(row.dataVerificacao)||row.dataVerificacao<inspectionDate))throw Error("Para encerrar uma ocorrência, registre ação, verificação, responsável e data válida.");
  ids.add(row.id);rows.push(row);
 }
 if(before.some(i=>!ids.has(i.id)))throw Error("Ocorrências salvas não podem ser apagadas; registre o tratamento.");
 for(const {key,label} of POST_CHECKS)if(notes[key].state==="issue"&&!rows.some(i=>i.categoria===key))throw Error("Registre uma ocorrência para "+label+".");
 const snapshots=[],seen=new Set();
 for(const choice of arr(links)){
  if(seen.has(choice.key))throw Error("Vínculo repetido.");
  // A previously saved snapshot is retained exactly; new links require current authorized records.
  const old=arr(previous?.fontesPos).find(x=>x.key===choice.key);
  const source=old||arr(availableSources).find(x=>x.key===choice.key);
  if(!source||(!old&&JSON.stringify(source)!==JSON.stringify(choice)))throw Error("A fonte mudou ou não está disponível. Reabra a inspeção.");
  const result=postSourceCheck(source,{projectId:scope,bench,eventDate,inspectionDate});
  if(!result.valid)throw Error(source.module+": "+result.reason);
  snapshots.push({...source,relationship:result.relationship});seen.add(choice.key);
 }
 if(arr(previous?.fontesPos).some(x=>!seen.has(x.key)))throw Error("Fontes já registradas devem ser preservadas nas revisões.");
 const recognized=Object.values(notes).some(x=>x.state!=="unknown"||x.detail);
 if(!recognized&&!rows.length&&!str(fields.observacoes,2400)&&!arr(photos).length)throw Error("Registre uma observação, uma ocorrência ou evidência antes de salvar.");
 const changes=rows.flatMap(row=>{const old=before.find(x=>x.id===row.id);return !old||JSON.stringify(old)!==JSON.stringify(row)?[{id:row.id,anterior:old?.state||null,novo:row.state,registro:{...row}}]:[];});
 const record={_id:id,_projectId:scope||null,versaoPosDetonacao:POST_VERSION,codigo:previous?.codigo||"PD-"+id.slice(-8).toUpperCase(),data:eventDate,dataInspecao:inspectionDate,hora:str(fields.hora,5),
   bancada:bench,referenciaEvento:str(fields.referenciaEvento,160),responsavel,litologia:str(fields.litologia,160),abrangencia:str(fields.abrangencia,500),metodo:str(fields.metodo,160),
   avaliacoesPos:notes,ocorrenciasPos:rows,fontesPos:snapshots,observacoes:str(fields.observacoes,2400),conclusao:str(fields.conclusao,2400),fotos:arr(photos),
   revisaoPos:(Number(previous?.revisaoPos)||0)+1,atualizado:now,historicoPos:[...arr(previous?.historicoPos),{data:now,responsavel,alteracoes:changes,avaliacoes:notes,contexto:{dataInspecao:inspectionDate,responsavel,abrangencia:str(fields.abrangencia,500),litologia:str(fields.litologia,160),metodo:str(fields.metodo,160),observacoes:str(fields.observacoes,2400),conclusao:str(fields.conclusao,2400)},referencias:snapshots.map(x=>x.key)}]};
 // Legacy integrations receive only actual observed results, never "not evaluated".
 for(const {key} of POST_CHECKS)record[key]=observationValue(record,key);
 record.distribuicao=record.fragmentacao?notes.fragmentacao.detail:"";
 record.ocorrencia=rows.length?rows.length+" ocorrência(s) documentada(s), "+postMetrics(record).open+" pendente(s).":"";
 record.resumoPos=postMetrics(record).assessed+"/"+POST_CHECKS.length+" aspectos avaliados; "+postMetrics(record).open+" ocorrência(s) pendente(s).";
 return record;
}
export function postObservationSummary(record){
 if(!isPostInspection(record))return null;
 const m=postMetrics(record);
 const values=POST_CHECKS.flatMap(({key,label})=>{const v=observationValue(record,key);return v?[label+": "+v]:[];});
 if(!values.length&&!m.open&&!m.closed&&!record.observacoes&&!record.conclusao)return "";
 return [...values,record.resumoPos||m.assessed+"/"+m.total+" aspectos avaliados",record.observacoes,record.conclusao].filter(Boolean).join(" · ");
}
