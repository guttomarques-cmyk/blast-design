// Inspection evidence and corrective-action workflow. Never infers compliance,
// operational readiness, or conditions from another module's numerical data.
export const QUALITY_MODULE="Controle de Qualidade da Perfuração";
export const QUALITY_VERSION="inspecao-documental-v2";
export const isQualityInspection=r=>r?.versaoQualidade===QUALITY_VERSION;
export const CHECKS=Object.freeze([
 ["identificacao","Identificação e sinalização da área"],
 ["acesso","Condições de acesso e circulação"],
 ["equipamento","Documentação e condição aparente do equipamento"],
 ["evidencias","Rastreabilidade das medições e registros"],
 ["boca","Integridade aparente da boca dos furos"],
 ["obstrucoes","Obstruções observadas"],
 ["agua","Água ou umidade observada"],
 ["seguranca","Ocorrências de segurança e condições da área"]
]);
export const CHECK_STATES={unknown:"Não verificado",observed:"Sem irregularidade observada",issue:"Ocorrência observada",na:"Não aplicável"};
export const UNIT_STATES={unknown:"Não inspecionado",observed:"Sem irregularidade observada",issue:"Com ocorrência"};
export const ISSUE_STATES={open:"Aberta",progress:"Em tratamento",recheck:"Aguardando reinspeção",closed:"Encerrada"};
export const PRIORITIES={low:"Baixa",medium:"Moderada",high:"Alta",critical:"Crítica — avaliação responsável"};
const text=(v,max=500)=>String(v??"").trim().slice(0,max);
const arr=v=>Array.isArray(v)?v:[];
const own=(obj,k)=>Object.hasOwn(obj,k);
const dateOk=v=>{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(v||""))return false;
 const d=new Date(v+"T00:00:00Z");
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;
};
export function qualitySources({draft={},benches=[]}={}){
 const result=[];
 const add=(doc,id,archived)=>{
  const c=doc?.campos||{},unitIds=[...new Set(arr(doc?.furos).map(x=>text(x?.id,80)).filter(Boolean))];
  if(!unitIds.length&&!text(c.codigo)&&!text(c.bancada))return;
  result.push({id,label:[c.codigo,c.bancada||c.frente,c.data,archived?"Arquivado":"Atual"].filter(Boolean).join(" · ")||"Croqui sem identificação",type:"croqui",bancada:text(c.bancada||c.frente),unitIds,updated:text(doc?.atualizado)});
 };
 add(draft,"croqui-atual",false);
 for(const a of arr(draft?.arquivados))if(a.id)add(a.croqui,"croqui-"+text(a.id,100),true);
 for(const b of arr(benches))if(b?._id)result.push({id:"bancada-"+b._id,type:"bancada",label:[b.codigo,b.frente,b.data].filter(Boolean).join(" · ")||"Bancada sem identificação",bancada:text(b.codigo||b.frente),unitIds:[],updated:text(b.data)});
 return result;
}
export const qualitySourceSnapshot=s=>s&&s.id?{id:text(s.id,200),type:s.type==="croqui"?"croqui":"bancada",label:text(s.label),bancada:text(s.bancada),updated:text(s.updated),unitIds:[...new Set(arr(s.unitIds).map(x=>text(x,80)).filter(Boolean))]}:null;
export function qualityMetrics(record){
 const source=qualitySourceSnapshot(record?.fonteInspecao);
 const unitIds=source?.unitIds||[];
 const byId=new Map(arr(record?.unidadesInspecao).map(u=>[text(u?.id,80),u?.state]));
 const counts={total:unitIds.length,observed:0,issue:0,unknown:0,inspected:0,coverage:null};
 for(const id of unitIds){const status=byId.get(id);counts[status==="observed"?"observed":status==="issue"?"issue":"unknown"]++;}
 counts.inspected=counts.observed+counts.issue;
 counts.coverage=counts.total?counts.inspected/counts.total*100:null;
 const issues=arr(record?.ocorrenciasInspecao);
 return {...counts,open:issues.filter(i=>i.state!=="closed").length,closed:issues.filter(i=>i.state==="closed").length,checkCount:CHECKS.filter(([k])=>["observed","issue","na"].includes(record?.checklistInspecao?.[k])).length,checkTotal:CHECKS.length};
}
export function inspectionSummary(records){
 const current=arr(records).filter(isQualityInspection);
 const totals=current.reduce((a,r)=>{const m=qualityMetrics(r);a.open+=m.open;a.closed+=m.closed;return a;},{open:0,closed:0});
 return {inspections:current.length,legacy:arr(records).length-current.length,...totals};
}
export function qualityRecord({id,scope,fields,source,units,checks,issues,photos,previous,now=new Date().toISOString()}){
 if(!id||!dateOk(fields.data)||!text(fields.responsavel)||!text(fields.bancada||source?.bancada))throw Error("Informe bancada / área, data e responsável pela inspeção.");
 if(previous&&(!isQualityInspection(previous)||previous._id!==id||(previous._projectId||null)!==(scope||null)))throw Error("Registro ou projeto incompatível. Reabra a inspeção.");
 const snapshot=qualitySourceSnapshot(previous?previous.fonteInspecao:source);
 const byId=new Map(arr(units).map(u=>[text(u.id,80),u.state]));
 const unitRows=(snapshot?.unitIds||[]).map(id=>({id,state:own(UNIT_STATES,byId.get(id))?byId.get(id):"unknown"}));
 const checklist=Object.fromEntries(CHECKS.map(([k])=>[k,own(CHECK_STATES,checks?.[k])?checks[k]:"unknown"]));
 const prior=arr(previous?.ocorrenciasInspecao);
 const issueRows=[],ids=new Set();
 for(const item of arr(issues)){
  const row={id:text(item.id,80),unidade:text(item.unidade,80),categoria:text(item.categoria,100),descricao:text(item.descricao,1000),evidencia:text(item.evidencia,300),
   prioridade:own(PRIORITIES,item.prioridade)?item.prioridade:"",responsavel:text(item.responsavel,160),prazo:text(item.prazo,10),acao:text(item.acao,1000),state:own(ISSUE_STATES,item.state)?item.state:"open",
   verificacao:text(item.verificacao,1000),reinspector:text(item.reinspector,160),dataReinspecao:text(item.dataReinspecao,10)};
  if(!row.id||ids.has(row.id)||!row.descricao||!row.categoria||!row.prioridade)throw Error("Preencha categoria, descrição e prioridade de cada ocorrência.");
  if(row.unidade&&!snapshot?.unitIds.includes(row.unidade))throw Error("O item da ocorrência não pertence à referência selecionada.");
  if(row.prazo&&!dateOk(row.prazo))throw Error("Prazo inválido.");
  if(row.state==="closed"&&(!row.acao||!row.verificacao||!row.reinspector||!dateOk(row.dataReinspecao)))throw Error("Para encerrar uma ocorrência, informe ação realizada, verificação, responsável e data da reinspeção.");
  ids.add(row.id);issueRows.push(row);
 }
 if(prior.some(i=>!ids.has(i.id)))throw Error("Ocorrências já salvas não podem ser apagadas. Registre o tratamento e a reinspeção.");
 if(!unitRows.some(u=>u.state!=="unknown")&&!Object.values(checklist).some(v=>v!=="unknown")&&!issueRows.length&&!text(fields.observacoes)&&!arr(photos).length)throw Error("Registre uma observação, item verificado, ocorrência ou evidência antes de salvar.");
 const history=[...arr(previous?.historicoInspecao)];
 const changes=issueRows.flatMap(i=>{const old=prior.find(p=>p.id===i.id);return !old||old.state!==i.state?[{id:i.id,anterior:old?.state||null,novo:i.state}]:[];});
 const record={_id:id,_projectId:scope||null,versaoQualidade:QUALITY_VERSION,data:fields.data,bancada:text(fields.bancada||snapshot?.bancada),responsavel:text(fields.responsavel,160),
  codigo:text(fields.codigo,100)||previous?.codigo||"IQ-"+id.slice(-8).toUpperCase(),fonteInspecao:snapshot,
  equipamento:text(fields.equipamento,160),empresa:text(fields.empresa,160),operador:text(fields.operador,160),turno:text(fields.turno,80),hora:text(fields.hora,5),
  metodo:text(fields.metodo,240),instrumento:text(fields.instrumento,160),identificacaoInstrumento:text(fields.identificacaoInstrumento,160),validadeCalibracao:text(fields.validadeCalibracao,10),referencia:text(fields.referencia,300),
  observacoes:text(fields.observacoes,2000),checklistInspecao:checklist,unidadesInspecao:unitRows,ocorrenciasInspecao:issueRows,fotos:arr(photos),
  revisaoInspecao:(Number(previous?.revisaoInspecao)||0)+1,atualizado:now,
  historicoInspecao:[...history,{data:now,responsavel:text(fields.responsavel,160),alteracoes:changes}],
  // Legacy consumers may display the declared documentary state; never assume operational conformity.
  conformidade:"Revisão documental — sem liberação automática",
  naoConformidade:issueRows.map(i=>i.categoria+": "+i.descricao).join(" | ").slice(0,2000),
  acaoCorretiva:issueRows.map(i=>i.acao).filter(Boolean).join(" | ").slice(0,2000)
 };
 const metrics=qualityMetrics(record);
 record.resumoInspecao=metrics.total?metrics.inspected+" de "+metrics.total+" itens inspecionados; "+metrics.open+" ocorrência(s) aberta(s) ou em tratamento.":metrics.checkCount+" de "+metrics.checkTotal+" verificações registradas; "+metrics.open+" ocorrência(s) pendente(s).";
 return record;
}
