// Financial reporting: a blank field is unknown, not an explicitly reported zero.
export const COST_FIELDS=["custoPerfuracao","custoExplosivos","custoAcessorios","custoCarregamento","custoEquipamentos","custoTransporte","outrosCustos"];
const amount=value=>{
 if(value===undefined||value===null||String(value).trim()==="")return null;
 const n=Number(value);return Number.isFinite(n)&&n>=0?n:null;
};
export function summarizeCosts(record={}){
 const values=COST_FIELDS.map(key=>amount(record[key]));
 const invalid=COST_FIELDS.filter((key,i)=>record[key]!=null&&String(record[key]).trim()!==""&&values[i]===null);
 const production=amount(record.producaoToneladas);
 if(record.producaoToneladas!=null&&String(record.producaoToneladas).trim()!==""&&production===null)invalid.push("producaoToneladas");
 const count=values.filter(value=>value!==null).length;
 const partial=count?values.reduce((sum,value)=>sum+(value??0),0):null;
 const complete=count===COST_FIELDS.length&&!invalid.length;
 return {count,complete,partial,total:complete?partial:null,production,perTon:complete&&production>0?partial/production:null,invalid};
}

// CSV for the explicitly selected financial records. Derived values are
// recomputed from original entries so historical partial sums are not totals.
function csvCell(value){
 if(value==null)return '""';
 let str=String(value);
 if(typeof value==="string"&&/^\s*[=+@-]/.test(str))str="'"+str;
 return '"'+str.replace(/"/g,'""')+'"';
}
export function costRecordsCsv(records){
 const header=["Bancada","Data","Período","Responsável","Categorias informadas","Situação","Subtotal informado (R$)","Total completo (R$)","Massa (t)","Custo por tonelada (R$/t)"];
 const br=n=>n===null?"":Math.round(n*100)/100;
 const rows=(Array.isArray(records)?records:[]).map(record=>{
  const s=summarizeCosts(record);
  // Currency/mass columns use Brazilian decimal separator; values are
  // derived numbers rather than user-controlled spreadsheet formulas.
  const fmt=n=>n===null?"":String(br(n)).replace(".",",");
  return [record.bancada||"",record.data||"",record.periodo||"",record.responsavel||"",s.count,s.invalid.length?"Dados inválidos":s.complete?"Completa":"Parcial",fmt(s.partial),fmt(s.total),fmt(s.production),fmt(s.perTon)];
 });
 return "\ufeff"+[header,...rows].map(row=>row.map(csvCell).join(";")).join("\r\n");
}
