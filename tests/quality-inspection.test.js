import {test} from "node:test";
import assert from "node:assert/strict";
import {qualitySources,qualityMetrics,qualityRecord,isQualityInspection,inspectionSummary,QUALITY_MODULE} from "../src/quality-inspection.js";
import {moduleRecordHtml} from "../src/module-report.js";
const source=qualitySources({draft:{campos:{codigo:"C-1",bancada:"B-1"},furos:[{id:1},{id:2},{id:2},{id:3}]}})[0];
const fields={bancada:"B-1",responsavel:"Inspetor fixture",data:"2026-12-28"};
const items=[{id:"1",state:"observed"},{id:"2",state:"issue"},{id:"8",state:"observed"}];
const issue={id:"occ-test",unidade:"2",categoria:"Documentação",descricao:"Evidência faltante",prioridade:"medium",state:"open"};
const make=(extra={})=>qualityRecord({id:"r-1",scope:"p-1",fields,source,units:items,checks:{identificacao:"observed"},issues:[issue],photos:[],now:"2026-12-29T01:00:00Z",...extra});
test("linked source records only existing identities; no inspection inferred from the croqui",()=>{
 assert.deepEqual(source.unitIds,["1","2","3"]);
 assert.deepEqual(qualityMetrics({fonteInspecao:source}).unknown,3);
 const r=make();assert(isQualityInspection(r));const m=qualityMetrics(r);
 assert.equal(m.total,3);assert.equal(m.inspected,2);assert.equal(m.unknown,1);assert.equal(m.issue,1);assert.equal(m.open,1);
 assert.equal(r.unidadesInspecao.some(x=>x.id==="8"),false);assert.match(r.conformidade,/sem liberação/);
});
test("closure requires documented correction and reinspection; previous findings and scope preserved",()=>{
 const previous=make();
 assert.throws(()=>make({previous,issues:[{...issue,state:"closed"}]}),/reinspeção/);
 assert.throws(()=>make({previous,issues:[]}),/não podem ser apagadas/);
 assert.throws(()=>make({previous,scope:"p-2"}),/incompatível/);
 const closed=make({previous,issues:[{...issue,state:"closed",acao:"Documento anexado",verificacao:"Conferido pelo responsável",reinspector:"Revisor fixture",dataReinspecao:"2026-12-29"}]});
 assert.equal(closed.revisaoInspecao,2);assert.equal(closed.historicoInspecao.length,2);assert.equal(qualityMetrics(closed).closed,1);
 assert.equal(closed.historicoInspecao[1].alteracoes[0].anterior,"open");
 assert.equal(previous.ocorrenciasInspecao[0].state,"open");
});
test("unlinked inspection cannot invent coverage; old records excluded from new metrics",()=>{
 const r=make({source:null,units:[],issues:[],checks:{seguranca:"na"}});
 assert.equal(qualityMetrics(r).coverage,null);
 assert.deepEqual(inspectionSummary([r,{conformidade:"Conforme"}]),{inspections:1,legacy:1,open:0,closed:0});
 assert.throws(()=>make({source:null,units:[],checks:{},issues:[]}),/Registre uma observação/);
});
test("specialized PDF includes unit states, issue, checklist and review history; legacy retained",()=>{
 const html=moduleRecordHtml(QUALITY_MODULE,make());
 assert.match(html,/Evidência faltante/);assert.match(html,/Não inspecionado/);assert.match(html,/Histórico de revisões/);assert.match(html,/Não verificado/);assert.match(html,/não constitui liberação operacional/);
 const old=moduleRecordHtml(QUALITY_MODULE,{bancada:"Antiga",profundidadeExecutada:"7"});assert.match(old,/Modelo anterior preservado/);assert.match(old,/Antiga/);
});
