const present=v=>v!==undefined&&v!==null&&String(v).trim()!=="";
const clean=(v,max=180)=>typeof v==="string"?v.slice(0,max):"";
const own=(o,k)=>o&&Object.hasOwn(o,k)?o[k]:undefined;
export const GEO_STATUS={"":"Origem não informada",medido:"Medido / ensaiado",estimado:"Estimado / observação visual",nao_avaliado:"Não avaliado"};
export const GEO_CONFIDENCE={"":"Não informada",alta:"Alta — evidência rastreável",media:"Média — evidência parcial",baixa:"Baixa — estimativa / evidência limitada",nao_avaliada:"Não avaliada"};
export const GEO_METHODS=["Mapeamento geológico de frente","Mapeamento geomecânico","Sondagem / testemunho","Ensaio laboratorial","Relatório técnico de terceiro","Levantamento estrutural","Outro — descrever na fonte"];
export const GEO_TYPES=["Fraturas","Juntas","Falhas","Acamamento","Foliação / xistosidade","Outra","Não avaliada"];
export const GEO_FILL=["Sem preenchimento observado","Argiloso","Material granular","Mineralizado","Alterado","Não avaliado"];
export const GEO_FIELDS={
 alteracaoRocha:{label:"Grau de alteração",help:"Descreve a transformação observada da rocha em relação à condição sã. Registre a observação real; não confunda alteração com intensidade de fraturamento.",photo:"outcrop"},
 condicaoAguaGeomecanica:{label:"Condição de água observada",help:"Registre a presença ou ausência de água na área observada e na data da vistoria. Uma observação pontual não comprova a condição permanente."},
 tipoDescontinuidade:{label:"Estruturas / descontinuidades",help:"Planos ou superfícies que interrompem a continuidade do maciço. Separe os conjuntos com características distintas na seção de famílias.",photo:"fractures"},
 rqdObservado:{label:"RQD observado",unit:"%",min:0,max:100,help:"Índice de qualidade do testemunho de rocha. Não confunda com porcentagem visual de rocha íntegra; informe o resultado e sua fonte. A classe é descritiva.",photo:"core"},
 ucsObservada:{label:"Resistência à compressão uniaxial (UCS)",unit:"MPa",min:0,exclusiveMin:true,help:"É a resistência da rocha intacta medida em ensaio de compressão uniaxial. Informe o resultado de ensaio ou identifique explicitamente a estimativa; não equivale à resistência do maciço.",photo:"core"},
 espacamentoDescontinuidades:{label:"Espaçamento observado",unit:"m",min:0,exclusiveMin:true,help:"Distância entre descontinuidades de uma mesma família. Registre a unidade e o conjunto ao qual a medida se refere.",diagram:"spacing",photo:"fractures"},
 persistenciaDescontinuidades:{label:"Persistência observada",unit:"m",min:0,exclusiveMin:true,help:"Extensão visível do traço de uma descontinuidade. A porção que não é visível não deve ser presumida.",diagram:"trace",photo:"fractures"},
 aberturaDescontinuidades:{label:"Abertura observada",unit:"mm",min:0,help:"Separação entre as paredes da descontinuidade; zero representa uma descontinuidade fechada, não um dado ausente.",diagram:"aperture"},
 mergulhoDescontinuidades:{label:"Mergulho",unit:"°",min:0,max:90,help:"Inclinação do plano em relação à horizontal. Zero é horizontal e 90 é vertical.",diagram:"dip"},
 direcaoMergulho:{label:"Direção do mergulho",unit:"°",min:0,max:360,help:"Direção azimutal do mergulho, referida ao norte. 0° e 360° representam norte. Informe a referência usada no levantamento.",diagram:"direction"},
 preenchimentoDescontinuidades:{label:"Preenchimento das descontinuidades",help:"Material identificado entre as paredes. Sem preenchimento observado é diferente de não avaliado.",diagram:"aperture"},
 metodoCaracterizacao:{label:"Método principal de caracterização",help:"Selecione o procedimento realmente utilizado. Outros procedimentos podem ser marcados em Métodos complementares."},
 dataCaracterizacao:{label:"Data da caracterização",help:"Data do levantamento, observação ou documento usado como fonte. Não é preenchida automaticamente."},
 fonteCaracterizacao:{label:"Fonte / identificação do documento",help:"Informe um registro rastreável, por exemplo o identificador do relatório, local da observação, responsável ou referência do ensaio."}
};
export function geotechnicalGlossary(){
 return Object.entries(GEO_FIELDS).map(([key,field])=>({key,label:field.label,unit:field.unit||"",help:field.help})).sort((a,b)=>a.label.localeCompare(b.label,"pt-BR"));
}
export const FAMILY_FIELDS=["espacamentoDescontinuidades","persistenciaDescontinuidades","aberturaDescontinuidades","mergulhoDescontinuidades","direcaoMergulho","preenchimentoDescontinuidades"];
export const GEO_OBSERVATIONS=Object.keys(GEO_FIELDS).filter(k=>!["metodoCaracterizacao","dataCaracterizacao","fonteCaracterizacao"].includes(k));
export const GEO_MAX_FAMILIES=10;
export const GEO_REFERENCES={
 rqdObservado:{name:"FHWA — RQD (classes de qualidade)",url:"https://www.fhwa.dot.gov/pavement/materials/hmec/pubs/module_b/lesson03_wbt.pdf#page=61"},
 ucsObservada:{name:"FHWA — Geotechnical Engineering Circular No. 5, classificação de resistência da rocha intacta",url:"https://www.govinfo.gov/content/pkg/GOVPUB-TD2-PURL-gpo93381/pdf/GOVPUB-TD2-PURL-gpo93381.pdf#page=575"},
 espacamentoDescontinuidades:{name:"FHWA — Evaluation of Soil and Rock Properties, descrição de espaçamento",url:"https://www.fhwa.dot.gov/engineering/geotech/pubs/012546.pdf#page=84"}
};
export const GEO_LIMIT="Classes descritivas isoladas, baseadas apenas no valor declarado. Não constituem RMR, Q, GSI, avaliação de estabilidade ou recomendação operacional.";
export function isNotEvaluated(value){return /^não (?:avaliad[oa]|mapeadas)$/i.test(String(value??"").trim());}
export function numericError(key,value){
 const f=GEO_FIELDS[key];if(!f?.unit||!present(value))return "";
 const n=Number(value);
 return !Number.isFinite(n)||n<f.min||(f.exclusiveMin&&n===f.min)||(f.max!==undefined&&n>f.max)?f.label+": valor fora da faixa válida ("+f.unit+").":"";
}
export function descriptorClass(key,value,status=""){
 if(!present(value)||numericError(key,value)||status==="nao_avaliado")return "";
 const x=Number(value);
 if(key==="rqdObservado")return x<25?"Muito ruim":x<50?"Ruim":x<75?"Regular":x<90?"Boa":"Excelente";
 if(key==="ucsObservada")return x<0.25?"Fora da faixa de referência":x<1?"Extremamente fraca":x<5?"Muito fraca":x<25?"Fraca":x<50?"Moderadamente resistente":x<100?"Resistente":x<=250?"Muito resistente":"Extremamente resistente";
 if(key==="espacamentoDescontinuidades")return x<0.02?"Extremamente próximo":x<0.06?"Muito próximo":x<0.2?"Próximo":x<0.6?"Moderado":x<2?"Afastado":x<=6?"Muito afastado":"Extremamente afastado";
 return "";
}
const status=v=>Object.hasOwn(GEO_STATUS,v)?v:"";
const confidence=v=>Object.hasOwn(GEO_CONFIDENCE,v)?v:"";
function provenance(source,keys){const out={};for(const k of keys){const v=status(own(source,k));if(v)out[k]=v;}return out;}
export function normalizeGeotechnicalDetails(raw){
 let input=raw;if(typeof raw==="string"){try{input=JSON.parse(raw);}catch{input=null;}}
 if(!input||typeof input!=="object"||input.version!==1)input={};
 const families=Array.isArray(input.families)?input.families.slice(0,GEO_MAX_FAMILIES).map((f,i)=>{
  const values={};for(const k of FAMILY_FIELDS){const v=clean(own(f?.values,k),60);if(v)values[k]=v;}
  return {name:clean(f?.name,80),type:GEO_TYPES.includes(f?.type)?f.type:"",values,origins:provenance(f?.origins,FAMILY_FIELDS),confidence:confidence(f?.confidence),notes:clean(f?.notes,180)};
 }):[];
 return {version:1,origins:provenance(input.origins,GEO_OBSERVATIONS),methods:Array.isArray(input.methods)?GEO_METHODS.filter(m=>input.methods.includes(m)):[],confidence:confidence(input.confidence),families};
}
export function encodeGeotechnicalDetails(raw){
 const d=normalizeGeotechnicalDetails(raw);
 return Object.keys(d.origins).length||d.methods.length||d.confidence||d.families.length?JSON.stringify(d):"";
}
export function methodsFor(data,d=normalizeGeotechnicalDetails(data?.geotecniaDetalhes)){return [...new Set([data?.metodoCaracterizacao,...d.methods].filter(present))];}
export function validateGeotechnicalDetails(data={}){
 const d=normalizeGeotechnicalDetails(data.geotecniaDetalhes),errors=[];
 let assessed=false,hasCharacterization=!!encodeGeotechnicalDetails(d)||present(data.metodoCaracterizacao)||present(data.fonteCaracterizacao)||present(data.dataCaracterizacao);
 function check(key,v,s,prefix=""){
  if(present(v)||s)hasCharacterization=true;
  if(s==="nao_avaliado"&&present(v)&&!isNotEvaluated(v))errors.push(prefix+GEO_FIELDS[key].label+": limpe o valor ou altere a origem marcada como não avaliado.");
  if((s==="medido"||s==="estimado")&&(!present(v)||isNotEvaluated(v)))errors.push(prefix+GEO_FIELDS[key].label+": informe o valor observado ou ajuste a origem.");
  if(present(v)&&!isNotEvaluated(v)&&s!=="nao_avaliado"){assessed=true;const error=numericError(key,v);if(error)errors.push(prefix+error);}
 }
 for(const k of GEO_OBSERVATIONS)check(k,data[k],d.origins[k]);
 for(const [i,f] of d.families.entries()){
  const prefix="Família "+(i+1)+" — ";
  if(!f.name.trim())errors.push(prefix+"informe uma identificação.");
  if(!f.type)errors.push(prefix+"informe o tipo ou marque não avaliada.");
  if(f.type&&f.type!=="Não avaliada")assessed=true;
  for(const k of FAMILY_FIELDS)check(k,f.values[k],f.origins[k],prefix);
 }
 if(assessed&&!methodsFor(data,d).length)errors.push("Informe o método de caracterização geológica/geomecânica.");
 if(assessed&&!present(data.fonteCaracterizacao))errors.push("Informe a fonte documental ou registro de campo da caracterização.");
 return {hasCharacterization,valid:errors.length===0,errors};
}
export const GEO_REPORT_KEYS=new Set([...Object.keys(GEO_FIELDS),"geotecniaDetalhes"]);
export function geotechnicalReportHtml(data,esc,{heading=true}={}){
 const d=normalizeGeotechnicalDetails(data?.geotecniaDetalhes);
 if(!validateGeotechnicalDetails(data).hasCharacterization)return "";
 const value=(key,v,s)=>{
  if(s==="nao_avaliado"||isNotEvaluated(v))return "Não avaliado"+(present(v)&&!isNotEvaluated(v)?" — valor conflitante, conferir":"");
  if(!present(v))return "Não informado";
  return esc(v)+(GEO_FIELDS[key].unit?" "+esc(GEO_FIELDS[key].unit):"");
 };
 const row=(key,v,s)=>"<tr><th>"+esc(GEO_FIELDS[key].label)+"</th><td>"+value(key,v,s)+"</td><td>"+esc(isNotEvaluated(v)?"Não avaliado":GEO_STATUS[s||""])+"</td><td>"+esc(descriptorClass(key,v,s)||"—")+"</td></tr>";
 const table=rows=>'<table class="data-table"><thead><tr><th>Observação</th><th>Valor informado</th><th>Origem</th><th>Classe descritiva</th></tr></thead><tbody>'+rows.join("")+"</tbody></table>";
 const base=GEO_OBSERVATIONS.filter(k=>present(data[k])||d.origins[k]).map(k=>row(k,data[k],d.origins[k]));
 const fam=d.families.map((f,i)=>"<h4>Família "+(i+1)+" — "+esc(f.name||"Sem identificação")+"</h4><p>Tipo: "+esc(f.type||"Não informado")+" · Confiabilidade: "+esc(GEO_CONFIDENCE[f.confidence])+"</p>"+(FAMILY_FIELDS.some(k=>present(f.values[k])||f.origins[k])?table(FAMILY_FIELDS.filter(k=>present(f.values[k])||f.origins[k]).map(k=>row(k,f.values[k],f.origins[k]))):"<p>Nenhuma medida individual declarada.</p>")+(f.notes?"<p>Observações: "+esc(f.notes)+"</p>":"")).join("");
 return (heading?"<h3>Caracterização geotécnica observada</h3>":"")+ "<p>Métodos: "+esc(methodsFor(data,d).join("; ")||"Não informados")+" · Confiabilidade geral: "+esc(GEO_CONFIDENCE[d.confidence])+"</p><p>Data: "+esc(data.dataCaracterizacao||"Não informada")+" · Fonte: "+esc(data.fonteCaracterizacao||"Não informada")+"</p>"+(base.length?table(base):"")+fam+"<p>"+esc(GEO_LIMIT)+"</p>";
}
