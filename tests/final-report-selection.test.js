import test from "node:test";
import assert from "node:assert/strict";
import {finalReportProject,finalReportChoices,selectFinalReportChoices} from "../src/final-report-selection.js";
const projects=[{_id:"a",nome:"Mesmo"},{_id:"b",nome:"Mesmo"}];
const recordsByModule={A:[{_id:"1",_projectId:"a"},{_id:"2",_projectId:"b"},{_id:"3",projeto:"Mesmo"},{_id:"4",_projectId:"removed"},{_projectId:"a"}],B:[{_id:"1",_projectId:"a"}]};
const storedDrawing={content:"draft",arquivados:[{id:"old",croqui:{content:"archive"}},{id:"empty",croqui:{}}]};
const args={projects,recordsByModule,storedDrawing,hasEvidence:r=>Boolean(r?.content)};
test("no valid project never yields records",()=>{
 for(const projectId of [null,"","removed","geral"]) {
  assert.equal(finalReportProject(projectId,projects),null);
  assert.deepEqual(finalReportChoices({...args,projectId}),[]);
 }
});
test("final reports require exact project and record IDs, never names",()=>{
 const choices=finalReportChoices({...args,projectId:"a"});
 assert.deepEqual(choices.filter(x=>x.kind==="record").map(x=>[x.module,x.record._id]),[["A","1"],["B","1"]]);
 assert.deepEqual(finalReportChoices({...args,projectId:"b"}).filter(x=>x.kind==="record").map(x=>x.record._id),["2"]);
});
test("archives and current work are selectable independently, none implicit",()=>{
 const choices=finalReportChoices({...args,projectId:"a"});
 assert.equal(selectFinalReportChoices(choices,[choices[0].key]).length,1);
 assert.equal(choices.filter(x=>x.kind==="archive").length,1);
 assert.equal(choices.filter(x=>x.kind==="draft").length,1);
 assert.equal(selectFinalReportChoices(choices,[JSON.stringify(["archive","old"])])[0].record.content,"archive");
 assert.throws(()=>selectFinalReportChoices(choices,[]),/Marque/);
 assert.throws(()=>selectFinalReportChoices(choices,[JSON.stringify(["record","A","2"])]),/indisponível/);
 assert.throws(()=>selectFinalReportChoices(choices,[choices[0].key,"deleted"]),/indisponível/);
});

test("final PDF integration never presents account-wide scope and requires an explicit selection",async()=>{
 const {readFile}=await import("node:fs/promises");
 const main=await readFile(new URL("../src/main.js",import.meta.url),"utf8");
 const generator=main.slice(main.indexOf("async function gerarRelatorioTecnicoCompleto"),main.indexOf("function abrirModulo"));
 assert.match(generator,/finalReportProject\(reportProjectId,projetos\)/);
 assert.match(generator,/selectFinalReportChoices\(opcoesRelatorioFinal/);
 assert.doesNotMatch(generator,/Croqui geral sem vínculo|IDENTIFICAÇÃO DOS PROJETOS/);
 assert.doesNotMatch(main,/<option value="geral">Relatório geral/);
 assert.match(main,/data\.getAll\("selectedRecord"\)/);
 assert.match(main,/includeHistory\?historicoDocumento\.slice\(\)\.reverse\(\):\[novoHistorico\]/);
});
