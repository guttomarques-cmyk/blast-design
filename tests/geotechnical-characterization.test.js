import {test} from "node:test";
import assert from "node:assert/strict";
import {GEO_METHODS,GEO_MAX_FAMILIES,GEO_OBSERVATIONS,FAMILY_FIELDS,descriptorClass,encodeGeotechnicalDetails,normalizeGeotechnicalDetails,validateGeotechnicalDetails,geotechnicalReportHtml} from "../src/geotechnical-characterization.js";
import {createEngineeringDraft,parseEngineeringDraft,collectEditableDraftFields} from "../src/engineering-draft.js";
import {prepareReuseDraft} from "../src/engineering-record-state.js";
import {moduleRecordHtml,reportEscape} from "../src/module-report.js";

test("classificações descritivas: limites válidos, zero, estimado, ausente e não avaliado",()=>{
 assert.equal(descriptorClass("rqdObservado","0"),"Muito ruim");
 assert.equal(descriptorClass("rqdObservado","25"),"Ruim");
 assert.equal(descriptorClass("rqdObservado","90","estimado"),"Excelente");
 assert.equal(descriptorClass("rqdObservado","101"),"");
 assert.equal(descriptorClass("rqdObservado","","medido"),"");
 assert.equal(descriptorClass("rqdObservado","70","nao_avaliado"),"");
 assert.equal(descriptorClass("ucsObservada","0"),"");
 assert.equal(descriptorClass("espacamentoDescontinuidades","0"),"");
 assert.equal(descriptorClass("espacamentoDescontinuidades","0.2"),"Moderado");
});
test("dados não avaliados são explícitos, nenhum método exigido se não houver medida",()=>{
 assert.equal(validateGeotechnicalDetails({}).hasCharacterization,false);
 const data={geotecniaDetalhes:encodeGeotechnicalDetails({version:1,origins:{rqdObservado:"nao_avaliado"}})};
 assert.deepEqual(validateGeotechnicalDetails(data),{hasCharacterization:true,valid:true,errors:[]});
 assert.equal(validateGeotechnicalDetails({...data,rqdObservado:"72"}).valid,false);
 assert.equal(validateGeotechnicalDetails({geotecniaDetalhes:encodeGeotechnicalDetails({version:1,origins:{rqdObservado:"medido"}})}).valid,false);
 const zeros={aberturaDescontinuidades:0,mergulhoDescontinuidades:0,direcaoMergulho:0,metodoCaracterizacao:GEO_METHODS[0],fonteCaracterizacao:"Registro"};
 assert.equal(validateGeotechnicalDetails(zeros).valid,true);
});
const details={version:1,origins:{rqdObservado:"estimado",ucsObservada:"nao_avaliado"},methods:[GEO_METHODS[1],GEO_METHODS[2]],confidence:"media",families:[{name:"F1",type:"Juntas",values:{mergulhoDescontinuidades:"0",aberturaDescontinuidades:"0"},origins:{mergulhoDescontinuidades:"medido",aberturaDescontinuidades:"medido"},confidence:"alta",notes:"Medida local"},{name:"F2 <teste>",type:"Falhas",values:{mergulhoDescontinuidades:"70"},origins:{mergulhoDescontinuidades:"estimado"},confidence:"baixa",notes:"Observação visual"}]};
test("famílias, métodos e confiabilidade passam por rascunho, reuso e PDF sem dados inventados",()=>{
 const serialized=encodeGeotechnicalDetails(details);
 const data={rqdObservado:"72",metodoCaracterizacao:GEO_METHODS[0],fonteCaracterizacao:"Registro",geotecniaDetalhes:serialized};
 const fake={elements:[{name:"geotecniaDetalhes",type:"textarea",value:serialized}]};
 const draft=createEngineeringDraft({level:"avancado",mode:"bancada",fields:collectEditableDraftFields(fake)});
 assert.deepEqual(normalizeGeotechnicalDetails(parseEngineeringDraft(JSON.stringify(draft)).fields.geotecniaDetalhes),normalizeGeotechnicalDetails(details));
 assert.equal(prepareReuseDraft(data,[]).geotecniaDetalhes,serialized);
 assert.equal(validateGeotechnicalDetails(data).valid,true);
 const html=geotechnicalReportHtml(data,reportEscape);
 assert.match(html,/F1/);assert.match(html,/F2 &lt;teste&gt;/);assert.match(html,/Estimado/);assert.match(html,/Não avaliado/);assert.match(html,/0 mm/);assert.match(html,/70 °/);
 assert.match(html,/Sondagem \/ testemunho/);assert.doesNotMatch(html,/<img|geotecniaDetalhes|<teste>/);
 const report=moduleRecordHtml("Engenharia Inteligente",{...data,economiaAuditada:{version:2,current:{rows:[]}}});
 assert.match(report,/Família 2/);assert.doesNotMatch(report,/Geotecnia Detalhes|<teste>|<img/);
 const prior=moduleRecordHtml("Engenharia Inteligente",{rqdObservado:"52"});
 assert.match(prior,/52/);assert.doesNotMatch(prior,/Família 2/);
});
test("limite explícito de famílias não ultrapassa o tamanho de rascunho",()=>{
 const data={version:1,origins:Object.fromEntries(GEO_OBSERVATIONS.map(k=>[k,"estimado"])),methods:GEO_METHODS,confidence:"media",families:Array.from({length:GEO_MAX_FAMILIES},()=>({name:"x".repeat(80),type:"Juntas",confidence:"alta",notes:"x".repeat(180),values:Object.fromEntries(FAMILY_FIELDS.map(k=>[k,"9".repeat(60)])),origins:Object.fromEntries(FAMILY_FIELDS.map(k=>[k,"estimado"]))}))};
 const value=encodeGeotechnicalDetails(data);
 assert.ok(value.length<=20000);
 assert.equal(createEngineeringDraft({level:"avancado",mode:"bancada",fields:{geotecniaDetalhes:value}}).fields.geotecniaDetalhes,value);
});
