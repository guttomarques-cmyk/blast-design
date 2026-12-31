import test from "node:test";
import assert from "node:assert/strict";
import {parseCheckpoints,checkpointStatistics,buildSurveyQuality,readSurveyQuality,qualityAssessment,surveyQualityText,compatibleDeclaredVertical,hasDocumentedVertical} from "../src/survey-quality.js";
import {makeGrid,fullPolygon,calculateVolume,validVolumeRecord,compatibleVolumeRecords,VOLUME_VERSION} from "../src/volumetry.js";
import {volumeRecordHtml} from "../src/volumetry-report.js";
import {volumeHistoryCsv} from "../src/volumetry-export.js";
const quality=(overrides={})=>buildSurveyQuality({method:"gnss",equipment:"<Instrumento>",verticalType:"local",verticalNote:"Referência A",densityNote:"Ensaio documentado",residualText:"P1;0,03;0,04;0,10\nP2;;;-0,10",independentConfirmed:true,checkpointsReference:"Relatório sintético",horizontalTarget:"0,06",verticalTarget:"0,09",captureChecks:[true,false,false,false,false],...overrides});
const record=()=>{
 const g=makeGrid({cols:2,rows:2,x0:500000,y0:7800002,dx:1,dy:1,values:[2,2,2,2],crs:"EPSG:31982"});
 const polygon=fullPolygon(g),{metrics,preview}=calculateVolume(g,polygon,{type:"flat",elevation:0},{density:1.6});
 return {_id:"a",_projectId:"p",nome:"=1+1",estoque:"E",material:"Brita",versaoVolumetria:VOLUME_VERSION,tipo:"stockpile",metrics,preview,source:{crs:g.crs,sha256:"fixture"},base:{type:"flat",elevation:0},polygon,surveyQuality:quality()};
};
test("semicolon checkpoint input preserves missing measurements and decimal commas",()=>{
 const points=parseCheckpoints("Ponto;dE;dN;dZ\nA;0,03;0,04;\nB;;;-0,10");
 assert.deepEqual(points,[{id:"A",east:.03,north:.04,z:null},{id:"B",east:null,north:null,z:-.1}]);
 const s=checkpointStatistics(points);
 assert.equal(s.horizontalCount,1);assert.equal(s.verticalCount,1);assert.equal(s.rmseHorizontal,.05);assert.equal(s.rmseVertical,.1);assert.equal(s.biasVertical,-.1);
 for(const bad of ["A;1;;2","A;;;","A;0;0;bad","A;0;0;0\na;0;0;0","A;1;2;3;4"])assert.throws(()=>parseCheckpoints(bad));
});
test("quality evidence must be independent and documented; target comparisons are descriptive",()=>{
 assert.throws(()=>quality({independentConfirmed:false}),/independentes/);
 assert.throws(()=>quality({checkpointsReference:""}),/origem/);
 assert.throws(()=>quality({verticalNote:""}),/datum/);
 assert.throws(()=>quality({controlCount:"1.5"}),/inválido/);
 const r={surveyQuality:quality()};assert.equal(r.surveyQuality.stats.count,2);assert.equal(r.surveyQuality.stats.rmseVertical,.1);assert.equal(r.surveyQuality.stats.biasVertical,0);
 assert.deepEqual(qualityAssessment(r),{horizontal:"Dentro da meta informada",vertical:"Acima da meta informada"});
 assert.match(surveyQualityText(r),/não certificam/);
 r.surveyQuality.stats.rmseVertical=0;
 assert.equal(readSurveyQuality(r).stats.rmseVertical,.1);
 assert.equal(readSurveyQuality({}),null);assert.equal(qualityAssessment({surveyQuality:buildSurveyQuality()}),null);
 assert.equal(hasDocumentedVertical(r),true);
 assert.equal(hasDocumentedVertical({}),false);
});
test("volume geometry, coverage and mass integrity; declared datum compatibility",()=>{
 const r=record(),b={...r,_id:"b"};
 assert.equal(r.metrics.area,4);assert.equal(r.metrics.perimeter,8);assert.equal(r.metrics.meanRelativeHeight,2);
 assert.equal(r.metrics.positive,8);assert.equal(r.metrics.mass,12.8);
 assert(validVolumeRecord(r,{requirePreview:true}));assert(compatibleVolumeRecords(r,b));
 assert(compatibleDeclaredVertical(r,{surveyQuality:quality({verticalNote:" referência  a "})}));
 assert(!compatibleVolumeRecords(r,{...b,surveyQuality:quality({verticalNote:"Referência B"})}));
 for(const changes of [{validArea:3},{missingArea:1},{coverage:.5},{mass:99},{perimeter:-1},{cells:1.5},{minHeight:10}])assert(!validVolumeRecord({...r,metrics:{...r.metrics,...changes}}));
 const {perimeter,meanRelativeHeight,...legacy}=r.metrics;
 assert(validVolumeRecord({...r,metrics:legacy,surveyQuality:undefined}));
});
test("PDF reports escaped evidence and CSV respects scope and spreadsheet safety",()=>{
 const r=record(),html=volumeRecordHtml(r,"Projeto <A>");
 assert.match(html,/VERIFICAÇÃO AMOSTRAL/);assert.match(html,/RMSE vertical/);assert.match(html,/P1/);assert.match(html,/Perímetro/);
 assert.match(html,/&lt;Instrumento&gt;/);assert.doesNotMatch(html,/<Instrumento>/);
 const csv=volumeHistoryCsv([r,{...r,_projectId:"other",nome:"outro segredo"}],"Projeto","p");
 assert(csv.startsWith("\uFEFF"));assert.match(csv,/"'=1\+1"/);assert.match(csv,/"12,8"/);assert.match(csv,/RMSE vertical/);assert.doesNotMatch(csv,/outro segredo/);
});
