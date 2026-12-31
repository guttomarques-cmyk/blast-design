// Independent quality evidence for topographic surveys. No accuracy or volume
// uncertainty is inferred from sensor type, raster resolution or GCP count.
export const SURVEY_QUALITY_VERSION="topography-quality-v1";
export const SURVEY_METHODS={unknown:"Não informado",photogrammetry:"Fotogrametria (drone / câmera)",gnss:"GNSS / RTK / PPK",station:"Estação total / nivelamento",lidar:"LiDAR / escaneamento",external:"Superfície recebida de terceiros",mixed:"Levantamento combinado",other:"Outro método"};
export const VERTICAL_TYPES={unknown:"Não identificado",ellipsoidal:"Altitude geométrica / elipsoidal",normal:"Altitude física / normal (datum vertical)",orthometric:"Altitude ortométrica (datum vertical)",local:"Referência local documentada"};
export const CAPTURE_ITEMS=["Área liberada e condições verificadas","Cobertura e entorno conferidos","Arquivos originais e nitidez conferidos","Referencial, escala e base documentados","Arquivos preservados e conferência planejada"];
const fail=m=>{throw Error(m);};
const txt=(v,max)=>{const s=String(v??"").trim();if(s.length>max)fail("Texto acima do limite permitido.");return s;};
const key=(obj,v,fallback="unknown")=>Object.hasOwn(obj,v)?v:fallback;
function optionalNumber(v,label,{min=0,max=1e6,integer=false}={}){
 if(v===null||v===undefined||String(v).trim()==="")return null;
 if(typeof v!=="number"&&!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(String(v).trim()))fail(label+" inválido.");
 const n=Number(String(v).replace(",","."));
 if(!Number.isFinite(n)||n<min||n>max||integer&&!Number.isInteger(n))fail(label+" inválido.");
 return n;
}
const residual=(v,label)=>optionalNumber(v,label,{min:-1e6});
function normalizePoints(points){
 if(!Array.isArray(points)||points.length>100)fail("Informe até 100 pontos de verificação independentes.");
 const ids=new Set();
 return points.map((p,i)=>{
  if(!p||typeof p!=="object")fail("Ponto de verificação inválido.");
  const id=txt(p.id,80);if(!id||ids.has(id.toLowerCase()))fail("Identifique cada ponto de verificação sem duplicatas (linha "+(i+1)+").");ids.add(id.toLowerCase());
  const east=residual(p.east,"ΔE do ponto "+id),north=residual(p.north,"ΔN do ponto "+id),z=residual(p.z,"ΔZ do ponto "+id);
  if((east===null)!==(north===null))fail("Informe ΔE e ΔN juntos, ou deixe ambos em branco ("+id+").");
  if(east===null&&z===null)fail("Informe pelo menos uma diferença medida ("+id+").");
  return {id,east,north,z};
 });
}
// Semicolons leave decimal commas unambiguous; blanks are never converted to zero.
export function parseCheckpoints(input){
 const text=txt(input,24000).replace(/^\uFEFF/,"");if(!text)return [];
 const lines=text.split(/\r?\n/).map(v=>v.trim()).filter(Boolean);
 if(/^(?:id|ponto)\s*;\s*(?:d[eE]|ΔE)\s*;\s*(?:d[nN]|ΔN)\s*;\s*(?:d[zZ]|ΔZ)$/i.test(lines[0]))lines.shift();
 if(lines.length>100)fail("Informe até 100 pontos de verificação independentes.");
 return normalizePoints(lines.map((line,i)=>{
  const fields=line.split(";");if(fields.length!==4)fail("Linha "+(i+1)+": use Ponto;ΔE;ΔN;ΔZ (metros).");
  return {id:fields[0],east:fields[1],north:fields[2],z:fields[3]};
 }));
}
export function checkpointStatistics(points){
 const rows=normalizePoints(points),xy=rows.filter(p=>p.east!==null).map(p=>Math.hypot(p.east,p.north)),zs=rows.filter(p=>p.z!==null).map(p=>p.z);
 const rms=a=>a.length?Math.sqrt(a.reduce((s,v)=>s+v*v,0)/a.length):null;
 const peak=a=>a.length?Math.max(...a.map(Math.abs)):null;
 return {count:rows.length,horizontalCount:xy.length,verticalCount:zs.length,rmseHorizontal:rms(xy),rmseVertical:rms(zs),maxHorizontal:peak(xy),maxAbsVertical:peak(zs),biasVertical:zs.length?zs.reduce((s,v)=>s+v,0)/zs.length:null};
}
export function buildSurveyQuality(raw={}){
 const method=key(SURVEY_METHODS,raw.method),verticalType=key(VERTICAL_TYPES,raw.verticalType);
 const verticalNote=txt(raw.verticalNote,240),equipment=txt(raw.equipment,160),processor=txt(raw.processor,160),densityNote=txt(raw.densityNote,240);
 if(verticalType!=="unknown"&&!verticalNote)fail("Identifique o datum, modelo de conversão ou referência vertical adotada.");
 const gsdCm=optionalNumber(raw.gsdCm,"GSD",{min:0.000001,max:100000}),controlCount=optionalNumber(raw.controlCount,"Número de pontos de apoio",{min:0,max:100000,integer:true});
 const horizontalTarget=optionalNumber(raw.horizontalTarget,"Meta RMSE horizontal",{min:0.000001}),verticalTarget=optionalNumber(raw.verticalTarget,"Meta RMSE vertical",{min:0.000001});
 const checkpoints=Array.isArray(raw.checkpoints)?normalizePoints(raw.checkpoints):parseCheckpoints(raw.residualText);
 const independentConfirmed=raw.independentConfirmed===true,checkpointsReference=txt(raw.checkpointsReference,400);
 if(checkpoints.length&&(!independentConfirmed||!checkpointsReference))fail("Documente a origem e confirme que os pontos de verificação são independentes do ajuste do modelo.");
 const captureChecks=CAPTURE_ITEMS.map((_,i)=>raw.captureChecks?.[i]===true);
 return {version:SURVEY_QUALITY_VERSION,method,equipment,processor,gsdCm,controlCount,verticalType,verticalNote,densityNote,horizontalTarget,verticalTarget,independentConfirmed,checkpointsReference,checkpoints,captureChecks,stats:checkpointStatistics(checkpoints)};
}
// Stored summary is always recomputed from the input evidence, not trusted blindly.
export function readSurveyQuality(record){
 const raw=record?.surveyQuality;if(raw?.version!==SURVEY_QUALITY_VERSION)return null;
 try{return buildSurveyQuality(raw);}catch{return null;}
}
export function qualityAssessment(record){
 const q=readSurveyQuality(record),s=q?.stats;
 if(!s?.count)return null;
 const axis=(count,value,target)=>!count?"Sem amostra":target===null?"Sem meta informada":value<=target?"Dentro da meta informada":"Acima da meta informada";
 return {horizontal:axis(s.horizontalCount,s.rmseHorizontal,q.horizontalTarget),vertical:axis(s.verticalCount,s.rmseVertical,q.verticalTarget)};
}
const fmt=(n,d=3)=>Number.isFinite(n)?n.toLocaleString("pt-BR",{minimumFractionDigits:d,maximumFractionDigits:d}):"Não informado";
const metres=v=>Number.isFinite(v)?fmt(v)+" m":"Não informado";
export function surveyQualityRows(record){
 const q=readSurveyQuality(record);if(!q)return null;const s=q.stats,a=qualityAssessment(record);
 const rows=[["Aquisição",SURVEY_METHODS[q.method]],["Equipamento / instrumento",q.equipment||"Não informado"],["Processamento / versão",q.processor||"Não informado"],["GSD informado",q.gsdCm===null?"Não informado":fmt(q.gsdCm)+" cm/pixel (não é a exatidão)"],["Pontos de apoio (GCP)",q.controlCount===null?"Não informado":String(q.controlCount)],["Referencial vertical declarado",VERTICAL_TYPES[q.verticalType]],["Datum / referência de cotas",q.verticalNote||"Não informado"],["Origem da densidade",q.densityNote||"Não informado"],["Checklist declarado",q.captureChecks.filter(Boolean).length+" de "+CAPTURE_ITEMS.length+" itens"],["Pontos independentes informados",String(s.count)],["Origem da conferência independente",q.checkpointsReference||"Não informada"]];
 if(s.count||q.horizontalTarget!==null||q.verticalTarget!==null){
  rows.push(["Amostra horizontal / vertical",s.horizontalCount+" / "+s.verticalCount],["RMSE horizontal",metres(s.rmseHorizontal)],["RMSE vertical",metres(s.rmseVertical)],["Maior desvio horizontal",metres(s.maxHorizontal)],["Maior desvio vertical absoluto",metres(s.maxAbsVertical)],["Viés vertical médio (modelo − campo)",metres(s.biasVertical)],["Meta RMSE horizontal",metres(q.horizontalTarget)],["Meta RMSE vertical",metres(q.verticalTarget)],["Avaliação horizontal",a?.horizontal||"Sem amostra"],["Avaliação vertical",a?.vertical||"Sem amostra"]);
 }
 return rows;
}
export function surveyQualityText(record){
 const q=readSurveyQuality(record),a=qualityAssessment(record);
 if(!q?.stats.count)return null;
 return "Amostra independente declarada: "+q.stats.count+" ponto(s). Horizontal: "+a.horizontal+"; vertical: "+a.vertical+". Resultados descritivos da amostra; não certificam a precisão global nem a incerteza volumétrica.";
}
export function compatibleDeclaredVertical(a,b){
 const x=readSurveyQuality(a),y=readSurveyQuality(b);
 if(!x||!y||x.verticalType==="unknown"||y.verticalType==="unknown")return true;
 const normalized=v=>String(v).normalize("NFKC").toLowerCase().replace(/\s+/g," ").trim();
 return x.verticalType===y.verticalType&&normalized(x.verticalNote)===normalized(y.verticalNote);
}
export function hasDocumentedVertical(record){
 const q=readSurveyQuality(record);return Boolean(record?.source?.verticalCrs||q&&q.verticalType!=="unknown"&&q.verticalNote);
}
