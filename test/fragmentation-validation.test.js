import test from "node:test";
import assert from "node:assert/strict";
import {CHECKS,compareReference,evaluatePhotoValidation,normalizeValidationDraft,recordDocumentaryReview,storedPhotoValidation,validDate,validationReportLines} from "../src/fragmentation-validation.js";
import {reportFragmentationRecord} from "../src/report-presentation.js";
import {fragmentationEvidence} from "../src/engenharia-integracao.js";
import {validateVibrationMeasurement} from "../src/engenharia-inteligente-engine.js";
const now=new Date("2026-12-22T01:00:00Z");
const photo={imageName:"test.jpg",kind:"amostra",imageAttachmentStatus:"reduced_photo_stored",imageData:"data:image/jpeg;base64,AAAA",originalImageSha256:"a".repeat(64),imageDimensions:{width:1000,height:900},
  calibration:{sphereDiameterCm:20,sphereDiameterPx:100,pixelsPerCm:5},
  annotations:[{kind:"fragment",source:"manual_assisted",diameterPx:50},{kind:"fragment",source:"ai_instance_segmentation",confidence:null,reviewRequired:true,areaPx2:5}],analysis:{count:2,engineVersion:"0.1",percentilesAreaProxy:{P20:5,P50:10,P80:20,P90:25}}};
const context={project:"Projeto fictício",bench:"Amostra de teste",date:"2026-12-21",lithology:"Amostra"};
const limits={greenMaxCm:40,yellowMaxCm:80};
const draft={source:"original",sourceRef:"test.jpg",captureDate:"2026-12-21",instrument:"Objeto de referência",certificate:"DOC",certificateUntil:"2027-01-01",referenceSource:"Medição de teste independente",referenceMethod:"Medição aparente documentada",referenceDate:"2026-12-21",referenceBasis:"apparent",referenceScope:"same_photo",p50:"8",p80:"25",referenceUncertainty:"1.2",uncertaintySource:"Relatório de teste",reviewer:"Revisor fictício",...Object.fromEntries(CHECKS.map(([k])=>[k,"yes"]))};
const input={photo,context,limits,draft};
test("pendências explícitas e classificação preliminar por padrão",()=>{
 const v=evaluatePhotoValidation({photo});
 assert.equal(v.status,"preliminary_unvalidated");assert.equal(v.scientificStatus,"not_independently_validated");
 assert.equal(v.comparison.status,"not_recorded");assert.equal(v.declaredUncertainty,null);
 assert.equal(v.warnings.length>5,true);assert.equal(v.ai.confidenceMissing,1);
});
test("diferenças descritivas somente para referencial compatível e documentado",()=>{
 const c=compareReference(photo.analysis,draft);
 assert.equal(c.status,"comparable_declared");assert.deepEqual(c.rows,[{percentile:"P50",observedCm:10,referenceCm:8,differenceCm:2,absoluteDifferenceCm:2,relativeDifferencePercent:25},{percentile:"P80",observedCm:20,referenceCm:25,differenceCm:-5,absoluteDifferenceCm:5,relativeDifferencePercent:-20}]);
});
test("não confunde imagem aparente com distribuição mássica",()=>{
 assert.equal(compareReference(photo.analysis,{...draft,referenceBasis:"mass"}).status,"incompatible");
 assert.equal(compareReference(photo.analysis,{...draft,referenceScope:"different_sample"}).rows.length,0);
});
test("recusa fonte incompleta, percentis desordenados, zero, datas inconsistentes",()=>{
 for(const variant of [{referenceSource:""},{p80:"2"},{p50:"0"},{referenceDate:"2026-02-30"},{referenceDate:"2026-12-20"}])assert.equal(compareReference(photo.analysis,{...draft,...variant}).status,"incomplete");
});
test("datas ISO precisam representar data real",()=>{assert(validDate("2024-02-29"));assert(!validDate("2025-02-29"));assert(!validDate("31/12/2026"));});
test("incerteza precisa de fonte; não calcula incerteza a partir da IA",()=>{
 assert.equal(evaluatePhotoValidation(input).declaredUncertainty.cm,1.2);
 assert.equal(evaluatePhotoValidation({...input,draft:{...draft,uncertaintySource:""}}).declaredUncertainty,null);
});
test("review exige declaração explícita, responsável e medições",()=>{
 assert.equal(recordDocumentaryReview(input,false,now),null);
 assert.equal(recordDocumentaryReview({...input,draft:{...draft,reviewer:""}},true,now),null);
 assert.equal(recordDocumentaryReview({...input,photo:{...photo,analysis:null}},true,now),null);
 const review=recordDocumentaryReview(input,true,now);
 const result=evaluatePhotoValidation({...input,review});
 assert.equal(result.status,"documentary_reviewed");assert.equal(result.scientificStatus,"not_independently_validated");
});
test("alterações em medidas, projeto, limites ou campos invalidam revisão",()=>{
 const review=recordDocumentaryReview(input,true,now);
 for(const variant of [{context:{...context,bench:"Outra"}},{limits:{...limits,greenMaxCm:41}},{draft:{...draft,focus:"no"}},{photo:{...photo,annotations:[{...photo.annotations[0],diameterPx:51}]}},{photo:{...photo,originalImageSha256:"b".repeat(64)}}])assert.equal(evaluatePhotoValidation({...input,...variant,review}).review,null);
});
test("reordenação de chaves pelo JSONB não invalida revisão",()=>{
 const reverse=v=>Array.isArray(v)?v.map(reverse):v&&typeof v==="object"?Object.fromEntries(Object.entries(v).reverse().map(([k,x])=>[k,reverse(x)])):v;
 const review=recordDocumentaryReview(input,true,now),validation=evaluatePhotoValidation({...input,review});
 const stored=reverse(JSON.parse(JSON.stringify({...photo,validation})));
 assert.equal(storedPhotoValidation(stored,{metadata:reverse(context),limits:reverse(limits)}).status,"documentary_reviewed");
});
test("status fabricado isolado não comprova revisão",()=>{
 assert.equal(storedPhotoValidation({...photo,validation:{status:"documentary_reviewed",draft}},{metadata:context,limits}).status,"preliminary_unvalidated");
 assert.equal(storedPhotoValidation(photo,{}),null);
});
test("observações documentais no caso de certificado vencido e metadado de imagem ausente",()=>{
 const v=evaluatePhotoValidation({...input,photo:{...photo,imageDimensions:{width:320,height:300},originalImageSha256:""},draft:{...draft,certificateUntil:"2026-12-01"}});
 assert(v.warnings.some(x=>x.includes("anterior à captura")));assert(v.warnings.some(x=>x.includes("Resolução inferior")));assert(v.warnings.some(x=>x.includes("SHA-256")));
});
test("dados históricos não são rotulados como cientificamente validados",()=>{
 const v=evaluatePhotoValidation({...input,review:recordDocumentaryReview(input,true,now)});
 assert(validationReportLines(v).some(x=>x.includes("precisão científica não certificada")));
 assert(validationReportLines(null)[0].includes("registro anterior"));
});
test("PDF integrado imprime a fotografia válida e resumo sem despejar JSON",()=>{
 const validation=evaluatePhotoValidation(input);
 const escape=s=>String(s).replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
 const html=reportFragmentationRecord({metadata:{...context,project:"<script>"},limits,photos:[{...photo,validation}]},escape);
 assert(html.includes("&lt;script&gt;"));assert(!html.includes("<script>"));assert(html.includes("<img src="));assert(!html.includes('"annotations"'));assert(html.includes("distribuição mássica"));
});
test("evidência integrada mantém status preliminar ou revisão declarada",()=>{
 const record={_id:"reg1",_projectId:"p1",metadata:context,limits,photos:[{...photo,validation:evaluatePhotoValidation({...input,review:recordDocumentaryReview(input,true,now)})}]};
 assert.match(fragmentationEvidence([record],"p1")[0].status,/Revisão documental declarada/);
 assert.match(fragmentationEvidence([{...record,photos:[photo]}],"p1")[0].status,/Preliminar/);
 assert.equal(fragmentationEvidence([record],"other").length,0);
});
test("sismografia sinaliza validade anterior à medição sem afirmar conformidade",()=>{
 const source={data:"2026-12-21",ppv:1,frequencia:2,distancia:3,validadeCalibracao:"2026-12-01"};
 assert(validateVibrationMeasurement(source).warnings.some(x=>x.includes("anterior à data")));
 assert(validateVibrationMeasurement({...source,data:""}).warnings.some(x=>x.includes("Data da medição ausente")));
 assert(!validateVibrationMeasurement({...source,validadeCalibracao:"2027-01-01"}).warnings.some(x=>x.includes("anterior à data")));
});
test("campos são normalizados sem strings descontroladas",()=>{assert.equal(normalizeValidationDraft({source:"invalid",notes:"a".repeat(1000)}).notes.length,800);assert.equal(normalizeValidationDraft(null).source,"unknown");});
