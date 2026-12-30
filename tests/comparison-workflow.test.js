import test from "node:test";
import assert from "node:assert/strict";
import {comparisonSourceOptions,newerComparisonDocument,buildComparisonRecord,isPendingPlan} from "../src/comparison-workflow.js";
import {comparisonRows} from "../src/comparison-record.js";
const drawing={campos:{codigo:"DOC-TEST",bancada:"Origem",data:"2026-12-30"},furos:[{executada:"5"},{executada:""}],atualizado:"2026-12-30T10:00:00Z"};
const source=comparisonSourceOptions({arquivados:[{id:"a",croqui:drawing}]})[0];
test("explicit archive and current source identities; empty sources excluded",()=>{
 assert.deepEqual(comparisonSourceOptions({arquivados:[{id:"a",croqui:drawing},{id:"empty",croqui:{}}]}).map(x=>x.key),["archive:a"]);
 assert.deepEqual(comparisonSourceOptions(drawing).map(x=>x.key),["current"]);
 assert.deepEqual(comparisonSourceOptions({}),[]);
});
test("save planning independently and resume same record without accepting manual execution",()=>{
 const fields={bancada:"Plano A",quantidadePlanejada:"3",quantidadeExecutada:"999"};
 const draft=buildComparisonRecord({id:"r",projectId:"p",fields,now:"2026-12-30T10:00:00Z"});
 assert(isPendingPlan(draft));assert.equal(draft.quantidadeExecutada,"");assert.equal(draft.quantidadePlanejada,"3");
 const completed=buildComparisonRecord({id:"r",projectId:"p",fields,previous:draft,source,now:"2026-12-30T10:01:00Z"});
 assert.equal(completed._id,draft._id);assert.equal(completed.bancada,"Plano A");assert.equal(completed.quantidadePlanejada,"3");assert.equal(completed.quantidadeExecutada,"2");assert.equal(completed.profundidadeMediaExecutada,"");assert.equal(completed.croquiOrigemId,"archive:a");assert(!isPendingPlan(completed));
 assert.equal(comparisonRows(completed)[0].difference,-1);
 assert.equal(comparisonRows(completed)[1].difference,null);
 assert.throws(()=>buildComparisonRecord({id:"r",projectId:"other",fields,previous:draft,source}),/indisponível/);
 assert.throws(()=>buildComparisonRecord({id:"r",projectId:"p",fields,previous:completed,source}),/indisponível/);
});
test("planning rejects no values, negative values and fractional count",()=>{
 for(const fields of [{},{quantidadePlanejada:"-1"},{quantidadePlanejada:"1.5"}])assert.throws(()=>buildComparisonRecord({id:"r",projectId:"p",fields}),/Informe|Confira/);
});
test("read-only source reconciliation does not replace newer local document with old cloud data",()=>{
 const old={atualizado:"2026-12-29T10:00:00Z"},newer={atualizado:"2026-12-30T10:00:00Z"};
 assert.equal(newerComparisonDocument(newer,old),newer);assert.equal(newerComparisonDocument(old,newer),newer);assert.equal(newerComparisonDocument(null,newer),newer);
});

test("workspace uses a scoped croqui read and only imports execution after explicit action",async()=>{
 const {readFile}=await import("node:fs/promises");
 const main=await readFile(new URL("../src/main.js",import.meta.url),"utf8");
 const ui=await readFile(new URL("../src/comparison-workspace.js",import.meta.url),"utf8");
 const branch=main.slice(main.indexOf(" if(name===COMPARISON_MODULE){"),main.indexOf(" if(name===VOLUME_MODULE){"));
 assert.match(branch,/eq\("owner_id",owner\)\.eq\("croqui_key",croquiKey\)\.eq\("project_id",scope\)/);
 assert.match(branch,/filter\(r=>r\._projectId===scope\)/);
 assert.match(ui,/importButton\.onclick=/);
 assert.match(ui,/source=structuredClone\(chosen\)/);
 assert.match(ui,/reset\(\);renderHistory\(\);\n return/);
});

test("new comparison PDF prints source metadata and comparison once; pending plan is identified",async()=>{
 const {moduleRecordHtml}=await import("../src/module-report.js");
 const fields={bancada:"Plano A",quantidadePlanejada:"3"};
 const pending=buildComparisonRecord({id:"r",projectId:"p",fields,now:"2026-12-30T10:00:00Z"});
 const done=buildComparisonRecord({id:"r",projectId:"p",fields,previous:pending,source,now:"2026-12-30T10:01:00Z"});
 const html=moduleRecordHtml("Comparativo Planejado × Executado",done);
 assert.match(html,/Comparação vinculada ao croqui/);
 assert.match(html,/DOC-TEST/);assert.equal((html.match(/Quantidade de furos/g)||[]).length,1);
 assert.doesNotMatch(html,/archive:a/);
 assert.match(moduleRecordHtml("Comparativo Planejado × Executado",pending),/Planejamento salvo — aguardando croqui/);
});

test("execution is rejected until a plan has been saved and remains unchanged",()=>{
 const fields={bancada:"Plano A",quantidadePlanejada:"3"};
 assert.throws(()=>buildComparisonRecord({id:"r",projectId:"p",fields,source}),/Salve o planejamento antes/);
 const saved=buildComparisonRecord({id:"r",projectId:"p",fields,now:"2026-12-30T10:00:00Z"});
 assert.throws(()=>buildComparisonRecord({id:"r",projectId:"p",fields:{...fields,quantidadePlanejada:"4"},source,previous:saved}),/planejamento mudou/);
 const revised=buildComparisonRecord({id:"r",projectId:"p",fields:{...fields,quantidadePlanejada:"4"},previous:saved,now:"2026-12-30T10:01:00Z"});
 assert.equal(buildComparisonRecord({id:"r",projectId:"p",fields:revised,source,previous:revised}).quantidadePlanejada,"4");
});
test("first page hides execution and results, and queries sources only in the saved-plan phase",async()=>{
 const {readFile}=await import("node:fs/promises");
 const ui=await readFile(new URL("../src/comparison-workspace.js",import.meta.url),"utf8");
 const main=await readFile(new URL("../src/main.js",import.meta.url),"utf8");
 assert.match(ui,/id="cmp-execution-step" hidden/);assert.match(ui,/id="cmp-results-step" hidden/);
 assert.match(ui,/phase==="execution"&&Boolean\(editing\)&&isPendingPlan\(editing\)/);
 assert.match(ui,/if\(!canImport\(\)\|\|loading\|\|busy/);
 assert.match(ui,/reset\(saved\);renderHistory\(\);/);
 assert.match(ui,/phase=record\?"saved":"plan"/);
 assert.match(ui,/comparativo-registrar-executado"\)\.onclick=.*phase="execution";preview\(\);void reload\(\)/);
 assert.doesNotMatch(main,/initialSources:comparisonSourceOptions\(readLocal\(\)\)/);
});
