// Data integrity only: never derives operational blast parameters.
export const COST_CATEGORIES = Object.freeze([
 ["custoPerfuracao","Perfuração"],["custoExplosivos","Explosivos"],
 ["custoAcessorios","Acessórios"],["custoCarregamento","Carregamento / mão de obra"],
 ["custoEquipamentos","Equipamentos"],["custoTransporte","Transporte"],
 ["outrosCustos","Outros custos operacionais"]
]);
export const alternativeKey = key => "alt"+key[0].toUpperCase()+key.slice(1);
const text = value => (typeof value==="string"||typeof value==="number")?String(value).trim():"";
const identity = value => text(value).replace(/\s+/g," ").toLocaleLowerCase("pt-BR");
const numeric = value => text(value)!==""&&Number.isFinite(Number(value))&&Number(value)>=0?Number(value):null;
function costBreakdown(read, mass, period, criterion) {
 const rows=COST_CATEGORIES.map(([key,label])=>({key,label,value:numeric(read(key))}));
 const supplied=rows.filter(row=>row.value!==null);
 const missing=rows.filter(row=>row.value===null).map(row=>row.label);
 const sum=supplied.reduce((total,row)=>total+row.value,0);
 const subtotal=supplied.length&&Number.isFinite(sum)?sum:null;
 const tons=numeric(mass);
 const complete=missing.length===0&&subtotal!==null;
 const total=complete?subtotal:null;
 const ratio=total!==null&&tons>0?total/tons:null;
 return {rows,subtotal,total,tons:tons>0?tons:null,complete,missing,
  period:text(period),criterion:text(criterion),perTon:Number.isFinite(ratio)?ratio:null,
  supplied:supplied.length};
}
// Linked ledger and alternative have the same categories. A zero is a declared
// value; an empty or invalid entry cannot silently stand for zero.
export function linkedEconomics(record,alternative={}) {
 const source=record||{};
 const current=costBreakdown(key=>source[key],source.producaoToneladas,source.periodo,source.criterioApuracao);
 const next=costBreakdown(key=>alternative[alternativeKey(key)],alternative.altProducao,source.periodo,source.criterioApuracao);
 const reasons=[];
 if(!record)reasons.push("Vincule um lançamento de Gestão de Custos.");
 if(!current.complete)reasons.push("Cenário atual: categorias pendentes ou inválidas — "+current.missing.join(", ")+".");
 if(current.tons===null)reasons.push("Massa do cenário atual ausente ou inválida.");
 if(!current.period||!current.criterion)reasons.push("Período e critério de apuração devem estar registrados em Gestão de Custos.");
 if(!next.complete)reasons.push("Alternativa: categorias pendentes ou inválidas — "+next.missing.join(", ")+".");
 if(next.tons===null)reasons.push("Massa da alternativa ausente ou inválida.");
 if(!text(alternative.cenarioNome))reasons.push("Identifique a alternativa estudada.");
 if(alternative.altBaseEquivalente!=="confirmada")reasons.push("Confirme a mesma abrangência, período, moeda, unidade de massa e critério contábil.");
 if(current.complete&&current.perTon===null&&current.tons!==null||next.complete&&next.perTon===null&&next.tons!==null)reasons.push("Valores extrapolam a faixa numérica calculável.");
 const comparable=reasons.length===0;
 const delta=comparable?next.perTon-current.perTon:null;
 const pct=comparable&&current.perTon>0?delta/current.perTon*100:null;
 return {version:2,sourceId:source._id||null,current,alternative:next,comparable,reasons,
  deltaPerTon:Number.isFinite(delta)?delta:null,percentageChange:Number.isFinite(pct)?pct:null};
}
export function linkedSourceIntegrity(selected={},projectId=null,evidence=null){
 const records=Object.entries(selected).filter(([,record])=>record);
 const entries=records.map(([type,r])=>({type,id:r._id||null,bench:text(type==="bancada"?r.codigo||r.bancada||r.frente:r.bancada),date:text(r.data||r.dataInspecao||r.dataAnalise),projectId:r._projectId??null}));
 const benchmarks=entries.map(entry=>entry.bench).filter(Boolean);
 const errors=[],warnings=[];
 if(new Set(benchmarks.map(identity)).size>1)errors.push("As fontes selecionadas identificam bancadas diferentes: "+[...new Set(benchmarks)].join(" / ")+". Selecione registros da mesma bancada.");
 if(projectId&&entries.some(entry=>entry.projectId&&entry.projectId!==projectId))errors.push("Há uma fonte de outro projeto. Remova o vínculo.");
 if(evidence?.bench&&benchmarks.length&&identity(evidence.bench)!==identity(benchmarks[0]))errors.push("A evidência fotográfica identifica uma bancada diferente da bancada vinculada.");
 if(entries.some(entry=>!entry.bench))warnings.push("Há fonte sem identificação de bancada; a associação ao evento não está comprovada.");
 if(entries.some(entry=>!entry.id))warnings.push("Há fonte sem identificador persistente.");
 const dates=[...new Set(entries.filter(entry=>entry.type!=="bancada"&&entry.date).map(entry=>entry.date))];
 if(dates.length>1)warnings.push("Há registros operacionais em datas diferentes; são referências documentais, não um único evento confirmado.");
 if(entries.some(entry=>!entry.date))warnings.push("Há fonte sem data registrada.");
 if(evidence&&!evidence.bench)warnings.push("Evidência fotográfica sem identificação de bancada.");
 const geological=text(selected.bancada?.material),outcome=text(selected.posDetonacao?.litologia);
 if(geological&&outcome&&identity(geological)!==identity(outcome))warnings.push("A litologia da caracterização e a do pós-detonação divergem; confira os registros de origem.");
 return {entries,errors,warnings};
}
export function snapshotAnalysis(fields,linked,level,mode) {
 return JSON.stringify([Object.entries(fields).sort(([a],[b])=>a.localeCompare(b)),Object.entries(linked).sort(([a],[b])=>a.localeCompare(b)),level,mode]);
}
