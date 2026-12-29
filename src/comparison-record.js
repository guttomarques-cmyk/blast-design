// Documentary comparison only: preserve the separately recorded plan and observations.
export const COMPARISON_MODULE="Comparativo Planejado × Executado";
export const COMPARISON_VERSION="croqui-executado-v2";
export const COMPARISON_MANUAL_VERSION="manual-v2";
export const COMPARISON_METRICS=Object.freeze([
 {planned:"quantidadePlanejada",actual:"quantidadeExecutada",label:"Quantidade de furos",unit:"furos"},
 {planned:"profundidadeMediaPlanejada",actual:"profundidadeMediaExecutada",label:"Profundidade média",unit:"m"},
 {planned:"afastamentoPlanejado",actual:"afastamentoExecutado",label:"Afastamento",unit:"m"},
 {planned:"espacamentoPlanejado",actual:"espacamentoExecutado",label:"Espaçamento",unit:"m"},
 {planned:"alturaPlanejada",actual:"alturaExecutada",label:"Altura da bancada",unit:"m"}
]);
export const isCurrentComparison=r=>[COMPARISON_VERSION,COMPARISON_MANUAL_VERSION].includes(r?.versaoComparativo);
export const comparisonNotice=r=>!isCurrentComparison(r)?"Registro anterior à correção da origem. Confira os valores originais; eles não foram invertidos automaticamente.":"";
function numeric(v){
 if(v===null||v===undefined||String(v).trim()==="")return null;
 const n=Number(v);return Number.isFinite(n)&&n>=0?n:null;
}
const field=v=>numeric(v)===null?"":String(numeric(v));
export function croquiActual(croqui){
 const c=croqui?.campos||{},holes=Array.isArray(croqui?.furos)?croqui.furos:[];
 const measured=holes.map(f=>numeric(f?.executada)).filter(v=>v!==null);
 // Do not silently treat a planned depth or an unmeasured hole as an execution measurement.
 const complete=holes.length>0&&measured.length===holes.length;
 return {
  values:{quantidadeExecutada:holes.length?String(holes.length):"",profundidadeMediaExecutada:complete?(measured.reduce((sum,n)=>sum+n,0)/measured.length).toFixed(2):"",
   afastamentoExecutado:field(c.afastamento),espacamentoExecutado:field(c.espacamento),alturaExecutada:field(c["altura-bancada"])},
  coverage:{measured:measured.length,total:holes.length},
  identification:{bancada:c.bancada||c.frente||"",data:c.data||"",responsavel:c.responsavel||""},
  label:[c.codigo,c.unidade,c.bancada||c.frente,c.data].filter(Boolean).join(" · ")||"Croqui sem identificação"
 };
}
export function comparisonRows(record){
 return COMPARISON_METRICS.map(metric=>{
  const p=numeric(record?.[metric.planned]),e=numeric(record?.[metric.actual]);
  const difference=p!==null&&e!==null?e-p:null;
  return {...metric,p,e,difference,percent:difference!==null&&p!==0?difference/p*100:null};
 });
}
