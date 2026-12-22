// Revisão documental, sem certificação de precisão e sem recomendações operacionais.
export const VALIDATION_VERSION = "1.0.0";
export const CHECKS = Object.freeze([
  ["focus","Nitidez dos contornos"],["lighting","Iluminação e sombras"],
  ["referencePlane","Referência de escala no plano da amostra"],
  ["coverage","Cobertura/representatividade da imagem"],["contours","Conferência das medições e contornos"]
]);
export const BASIS = Object.freeze({ apparent:"Área projetada aparente (mesma definição)", mass:"Distribuição por massa", other:"Outra base / não informada" });
const txt = (v,max=300) => typeof v === "string" ? v.trim().slice(0,max) : "";
const enumValue = (v,allowed,fallback="") => allowed.includes(v) ? v : fallback;
const numericText = v => typeof v === "number" && Number.isFinite(v) ? String(v) : txt(v,40);
const positive = v => v !== "" && v !== null && v !== undefined && Number.isFinite(Number(v)) && Number(v)>0 ? Number(v) : null;
export function validDate(v) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(v||"")) return false;
  const date=new Date(v+"T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===v;
}
export function normalizeValidationDraft(d={}) {
  if(!d || typeof d!=="object") d={};
  const result={};
  for(const [key] of CHECKS) result[key]=enumValue(d[key],["yes","no","unknown"],"unknown");
  for(const key of ["sourceRef","captureDate","instrument","serial","certificate","certificateUntil","referenceSource","referenceDate","uncertaintySource","reviewer"]) result[key]=txt(d[key], key==="referenceSource"?300:140);
  for(const key of ["p20","p50","p80","p90","referenceUncertainty"]) result[key]=numericText(d[key]);
  result.source=enumValue(d.source,["original","historical","third_party","unknown"],"unknown");
  result.referenceBasis=enumValue(d.referenceBasis,Object.keys(BASIS),"other");
  result.referenceScope=enumValue(d.referenceScope,["same_photo","different_sample","unknown"],"unknown");
  result.referenceMethod=txt(d.referenceMethod,140);
  result.notes=txt(d.notes,800);
  return result;
}
const units = Object.freeze([["p20","P20"],["p50","P50"],["p80","P80"],["p90","P90"]]);
const finiteRound = n => Number.isFinite(n) ? Number(n.toFixed(4)) : null;
export function compareReference(analysis,draft={}) {
  const d=normalizeValidationDraft(draft);
  const supplied=units.filter(([k])=>d[k]!=="");
  const errors=[];
  if(!supplied.length) return {status:"not_recorded",rows:[],errors:[]};
  if(!d.referenceSource || !d.referenceMethod || !validDate(d.referenceDate)) errors.push("Informe identificação, método e data da referência independente.");
  if(d.referenceScope==="same_photo" && validDate(d.captureDate) && validDate(d.referenceDate) && d.referenceDate<d.captureDate) errors.push("A referência da mesma fotografia não pode anteceder a data declarada de captura.");
  const numbers=supplied.map(([key,label])=>({label,value:positive(d[key])}));
  if(numbers.some(x=>x.value===null)) errors.push("Os percentis de referência precisam ser positivos e finitos, em centímetros.");
  if(numbers.some((x,i)=>i>0 && x.value!==null && numbers[i-1].value!==null && x.value<numbers[i-1].value)) errors.push("Os percentis de referência devem ser crescentes ou iguais.");
  if(errors.length) return {status:"incomplete",rows:[],errors};
  if(!analysis?.count) return {status:"measurement_missing",rows:[],errors:["Não há resultado calculado nesta fotografia."]};
  if(d.referenceBasis!=="apparent" || d.referenceScope!=="same_photo") return {status:"incompatible",rows:[],errors:["Referência registrada para contexto; bases ou amostras diferentes não permitem calcular diferenças diretamente."]};
  const rows=numbers.flatMap(({label,value})=>{
    const observed=positive(analysis.percentilesAreaProxy?.[label]);
    if(observed===null) return [];
    return [{percentile:label,observedCm:observed,referenceCm:value,
      differenceCm:finiteRound(observed-value),absoluteDifferenceCm:finiteRound(Math.abs(observed-value)),
      relativeDifferencePercent:finiteRound(100*(observed-value)/value)}];
  });
  return {status:rows.length?"comparable_declared":"measurement_missing",rows,errors:rows.length?[]:["Não há percentis comparáveis nesta fotografia."]};
}
// Identificador de alteração local, NÃO assinatura digital ou verificação criptográfica.
function changeKey(value) {
  // Ordenação canônica mantém a identificação após serialização do JSONB.
  const canonical=v=>Array.isArray(v)?v.map(x=>canonical(x??null)):v&&typeof v==="object"?
    Object.fromEntries(Object.keys(v).sort().filter(k=>v[k]!==undefined).map(k=>[k,canonical(v[k])])):v;
  const raw=JSON.stringify(canonical(value)); let a=2166136261,b=0x9e3779b9;
  for(let i=0;i<raw.length;i++){const ch=raw.charCodeAt(i);a=Math.imul(a^ch,16777619);b=Math.imul(b^ch,2246822519);}
  return VALIDATION_VERSION+":"+(a>>>0).toString(16)+":"+(b>>>0).toString(16);
}
function contextKey(context={}) {
  return Object.fromEntries(["project","bench","date","lithology"].map(k=>[k,txt(context[k],300)]));
}
export function evaluatePhotoValidation({photo={},draft={},review=null,context={},limits={}}={}) {
  const d=normalizeValidationDraft(draft);
  const warnings=[], quality=[];
  const measurement=photo.analysis;
  const dim=photo.imageDimensions||{};
  if(!(positive(dim.width)&&positive(dim.height))) warnings.push("Dimensões originais não registradas.");
  else {
    if(Number(dim.width)<640||Number(dim.height)<640) warnings.push("Resolução inferior à recomendação do analisador automático; confira a imagem original.");
    if(Math.max(dim.width,dim.height)/Math.min(dim.width,dim.height)>3.5) warnings.push("Formato muito alongado; cobertura da fotografia requer conferência.");
  }
  if(!photo.originalImageSha256) warnings.push("Identificador SHA-256 do original indisponível; preserve a fonte separadamente.");
  const providerFlags=Array.isArray(photo.providerQualityFlags)?photo.providerQualityFlags.filter(x=>typeof x==="string").slice(0,12).map(x=>txt(x,200)):[];
  for(const flag of providerFlags) if(flag) warnings.push("Serviço de IA: "+flag);
  if(photo.imageAttachmentStatus!=="reduced_photo_stored") warnings.push("Cópia fotográfica indisponível ou não registrada.");
  if(!measurement?.count) warnings.push("Não há resultado quantitativo nesta fotografia.");
  if(d.source==="unknown"||!d.sourceRef||!validDate(d.captureDate)) warnings.push("Origem, identificação e data da captura requerem conferência.");
  if(!d.instrument) warnings.push("Referência/instrumento de escala não identificado.");
  // Certificados são documentos declarados. Ausência ou validade não implica aprovação.
  if(!d.certificate) warnings.push("Documento de escala/calibração não informado (se aplicável).");
  if(d.certificateUntil && !validDate(d.certificateUntil)) warnings.push("Data de validade do documento inválida.");
  else if(d.certificateUntil && validDate(d.captureDate) && d.certificateUntil<d.captureDate) warnings.push("Validade declarada do documento anterior à captura.");
  else if(d.certificate && !d.certificateUntil) warnings.push("Validade do documento não informada; se aplicável, confira no original.");
  for(const [key,label] of CHECKS) {
    const status=d[key];quality.push({label,status});
    if(status!=="yes") warnings.push(label+": "+(status==="no"?"não adequada":"não avaliada")+".");
  }
  const annotations=Array.isArray(photo.annotations)?photo.annotations:[];
  const ai=annotations.filter(a=>a?.source==="ai_instance_segmentation");
  const confidenceMissing=ai.filter(a=>typeof a.confidence!=="number"||!Number.isFinite(a.confidence)||a.confidence<0||a.confidence>1).length;
  const needsReview=ai.filter(a=>a.reviewRequired===true).length;
  if(needsReview) warnings.push(needsReview+" marcação(ões) de IA sinalizada(s) pelo modelo para revisão.");
  if(confidenceMissing) warnings.push(confidenceMissing+" marcação(ões) sem confiança informada pelo modelo.");
  const comparison=compareReference(measurement,d);
  if(comparison.status==="not_recorded") warnings.push("Sem referência independente registrada.");
  else warnings.push(...comparison.errors);
  const uncertainty=positive(d.referenceUncertainty);
  const declaredUncertainty=uncertainty!==null && d.uncertaintySource ? {cm:uncertainty,source:d.uncertaintySource} : null;
  if(d.referenceUncertainty!=="" && !declaredUncertainty) warnings.push("Incerteza declarada requer valor positivo e fonte documental.");
  if(!declaredUncertainty) warnings.push("Incerteza não quantificada; confiança da IA não é incerteza metrológica.");
  const revision=changeKey([d,contextKey(context),photo.imageName||"",photo.kind||"",dim,photo.imageAttachmentStatus||"",photo.originalImageSha256||"",providerFlags,photo.calibration||{},photo.referenceAnnotation||null,annotations,measurement?.engineVersion||"",measurement?.percentilesAreaProxy||null,limits]);
  const reviewed=!!(measurement?.count && review?.revision===revision && txt(review.reviewer)===d.reviewer && d.reviewer && typeof review.reviewedAt==="string" && Number.isFinite(Date.parse(review.reviewedAt)));
  return {version:VALIDATION_VERSION,draft:d,quality,comparison,declaredUncertainty,ai:{count:ai.length,confidenceMissing,needsReview},warnings,
    revision,review:reviewed?{reviewer:d.reviewer,reviewedAt:review.reviewedAt,revision}:null,
    status:reviewed?"documentary_reviewed":"preliminary_unvalidated",scientificStatus:"not_independently_validated"};
}
export function recordDocumentaryReview(input, confirmed, now=new Date()) {
  const evaluation=evaluatePhotoValidation(input);
  if(!confirmed || !evaluation.draft.reviewer || !input.photo?.analysis?.count) return null;
  return {reviewer:evaluation.draft.reviewer, reviewedAt:now.toISOString(), revision:evaluation.revision};
}
export function validationStatusLabel(v) {
  return v?.status==="documentary_reviewed" && v?.review?.reviewer
    ? "Revisão documental declarada — precisão científica não certificada"
    : "Preliminar — revisão documental pendente";
}
export function validationReportLines(v) {
  if(!v || !v.draft) return ["Validação documental não registrada (registro anterior). Precisão científica não certificada."];
  const d=normalizeValidationDraft(v.draft);
  const lines=[validationStatusLabel(v),"Origem declarada: "+({original:"original",historical:"histórico",third_party:"terceiro",unknown:"não informada"}[d.source])+" | Identificação: "+(d.sourceRef||"—")+" | Captura: "+(d.captureDate||"—"),
    "Referência/instrumento: "+(d.instrument||"—")+" | Série: "+(d.serial||"—")+" | Documento: "+(d.certificate||"—")+" | Validade: "+(d.certificateUntil||"—"),
    "Checklist declarado: "+CHECKS.map(([k,l])=>l+" — "+({yes:"adequada",no:"inadequada",unknown:"não avaliada"}[d[k]])).join("; "),
    "Referência independente: "+(d.referenceSource||"—")+" | Método: "+(d.referenceMethod||"—")+" | Data: "+(d.referenceDate||"—")+" | Base: "+(BASIS[d.referenceBasis]||"—")+" | Amostra: "+({same_photo:"mesma fotografia (declarado)",different_sample:"outra amostra",unknown:"não identificada"}[d.referenceScope])];
  const ref=units.filter(([k])=>d[k]!=="").map(([k,l])=>l+": "+d[k]+" cm");
  if(ref.length) lines.push("Percentis de referência declarados: "+ref.join(" | "));
  if(v.comparison?.rows?.length) lines.push("Diferenças descritivas (base e amostra declaradas compatíveis): "+v.comparison.rows.map(r=>r.percentile+": "+r.differenceCm+" cm ("+r.relativeDifferencePercent+"%)").join(" | "));
  else lines.push("Diferenças numéricas não calculadas; referência ausente, insuficiente ou incompatível.");
  lines.push("Incerteza: "+(v.declaredUncertainty?v.declaredUncertainty.cm+" cm, declarada em "+v.declaredUncertainty.source:"não quantificada"));
  if(v.ai) lines.push("Marcações de IA: "+v.ai.count+" | sem confiança informada: "+v.ai.confidenceMissing+" | sinalizadas para revisão: "+v.ai.needsReview);
  if(v.warnings?.length) lines.push("Pendências: "+v.warnings.join(" "));
  if(v.review) lines.push("Revisor declarado: "+v.review.reviewer+" | Registro: "+v.review.reviewedAt);
  if(d.notes) lines.push("Observações da revisão: "+d.notes);
  lines.push("As comparações não são validação científica independente, distribuição mássica, assinatura digital ou liberação operacional.");
  return lines;
}

// Recalcula o estado de documentos existentes; não confia em rótulos isolados.
export function storedPhotoValidation(photo,record={}) {
  if(!photo?.validation || !photo.validation.draft) return null;
  return evaluatePhotoValidation({photo,draft:photo.validation.draft,review:photo.validation.review,context:record.metadata||{},limits:record.limits||{}});
}
