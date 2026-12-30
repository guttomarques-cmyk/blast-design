import {COMPARISON_VERSION,COMPARISON_METRICS,croquiActual} from "./comparison-record.js";

export const PLAN_FIELDS=Object.freeze(["bancada","data","responsavel",...COMPARISON_METRICS.map(m=>m.planned),"observacoes"]);
const clean=v=>String(v??"").trim();
const validNumber=v=>clean(v)!==""&&Number.isFinite(Number(v))&&Number(v)>=0;
const hasActual=s=>COMPARISON_METRICS.some(m=>clean(s?.values?.[m.actual])!=="");

export function comparisonSourceOptions(document){
 const options=[],seen=new Set();
 const add=(key,kind,croqui,archivedAt="")=>{
  if(!croqui||seen.has(key))return;
  const source=croquiActual(croqui);
  if(!hasActual(source))return;
  seen.add(key);
  options.push({...source,key,kind,updatedAt:clean(croqui.atualizado||archivedAt),label:source.label});
 };
 for(const archive of Array.isArray(document?.arquivados)?document.arquivados:[]){
  if(typeof archive?.id==="string"&&archive.id)add("archive:"+archive.id,"archive",archive.croqui,archive.arquivadoEm);
 }
 add("current","current",document);
 return options;
}
export function newerComparisonDocument(local,remote,remoteUpdatedAt){
 if(!remote||typeof remote!=="object"||Array.isArray(remote))return local||{};
 if(!local||typeof local!=="object"||Array.isArray(local))return remote;
 const timestamp=value=>Date.parse(value)||0;
 return timestamp(remote.atualizado||remoteUpdatedAt)>timestamp(local.atualizado)?remote:local;
}
export function isPendingPlan(record){
 return record?.versaoComparativo===COMPARISON_VERSION&&!record.croquiOrigemId&&
  record.origemExecutado==="Sem croqui vinculado"&&
  COMPARISON_METRICS.every(m=>clean(record[m.actual])==="");
}
export function buildComparisonRecord({id,projectId,fields,source=null,previous=null,now}){
 if(!id||!projectId)throw Error("Selecione um projeto válido.");
 if(previous&&(!isPendingPlan(previous)||previous._id!==id||previous._projectId!==projectId))throw Error("Planejamento indisponível para retomar.");
 const plan=Object.fromEntries(PLAN_FIELDS.map(k=>[k,clean(fields?.[k])]));
 // A comparison must reference an already-persisted, unchanged planning record.
 if(source&&!previous)throw Error("Salve o planejamento antes de importar o croqui.");
 if(source&&PLAN_FIELDS.some(k=>plan[k]!==clean(previous[k])))throw Error("O planejamento mudou. Salve a revisão antes de importar o croqui.");
 const filled=COMPARISON_METRICS.filter(m=>plan[m.planned]!=="");
 if(!filled.length)throw Error("Informe ao menos um valor do planejamento.");
 if(filled.some(m=>!validNumber(plan[m.planned]))||
  (plan.quantidadePlanejada!==""&&!Number.isInteger(Number(plan.quantidadePlanejada))))throw Error("Confira os valores planejados: use números não negativos e quantidade inteira.");
 if(source&&(!source.key||!hasActual(source)))throw Error("Selecione um croqui com dados registrados.");
 const values=Object.fromEntries(COMPARISON_METRICS.map(m=>[m.actual,source&&validNumber(source.values?.[m.actual])?clean(source.values[m.actual]):""]));
 // Plan fields are never overwritten by a drawing; execution is a separate recorded snapshot.
 return {...(previous||{}),...plan,...values,_id:id,_projectId:projectId,versaoComparativo:COMPARISON_VERSION,
  origemExecutado:source?"Croqui: "+source.label:"Sem croqui vinculado",
  croquiOrigemId:source?.key||"",croquiOrigemTipo:source?.kind||"",croquiOrigemAtualizado:source?.updatedAt||"",
  profundidadesConferidas:source?source.coverage.measured+" de "+source.coverage.total:"",
  criadoEm:previous?.criadoEm||now,atualizado:now};
}
