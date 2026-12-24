import test from "node:test";
import assert from "node:assert/strict";
import {moduleHash,workspaceRoute,scopedRecords} from "../src/workspace-navigation.js";
import {recordPage,recordSummary} from "../src/record-list.js";
import {COST_FIELDS,summarizeCosts,costRecordsCsv} from "../src/cost-record-summary.js";

test("navegação mantém o projeto explicitamente, inclusive após recarregar",()=>{
 assert.deepEqual(workspaceRoute(moduleHash("Gestão de Custos","projeto 1")),{type:"module",module:"Gestão de Custos",projectId:"projeto 1"});
 assert.deepEqual(workspaceRoute(moduleHash("Projetos")),{type:"module",module:"Projetos",projectId:null});
 assert.deepEqual(workspaceRoute("#projeto=abc"),{type:"project",projectId:"abc"});
 assert.deepEqual(workspaceRoute("#portal"),{type:"portal"});
});
test("bancadas de nomes duplicados não cruzam projetos; projeto inválido não usa lista global",()=>{
 const projects=[{_id:"a",nome:"Mesmo"},{_id:"b",nome:"Mesmo"}];
 const rows=[{_id:"1",_projectId:"a",projeto:"Mesmo"},{_id:"2",_projectId:"b",projeto:"Mesmo"},{_id:"3",projeto:"Mesmo"}];
 assert.deepEqual(scopedRecords(rows,"a",projects,"Bancadas"),[rows[0]]);
 assert.deepEqual(scopedRecords(rows,"b",projects,"Bancadas"),[rows[1]]);
 assert.deepEqual(scopedRecords(rows,"unknown",projects,"Bancadas"),[]);
 assert.deepEqual(scopedRecords(rows,"a",[projects[0]],"Bancadas"),[rows[0],rows[2]]);
});
test("pesquisa sem acentos, ordenação e paginação, sem expor identificadores pessoais",()=>{
 const rows=[{nome:"São José",data:"2026-01-01",documentoIdentificacao:"123456789",fotos:[{data:"data:image/jpeg;base64,A"}]},{nome:"São José 2",data:"2026-02-01"}];
 const p=recordPage(rows,{query:"sao jose",pageSize:1,page:1});
 assert.equal(p.count,2);assert.equal(p.pageCount,2);assert.equal(p.items[0],rows[1]);
 assert.equal(recordPage(rows,{query:"123456789"}).count,0);
 assert(!recordSummary(rows[0]).includes("123456789"));
 assert.equal(recordPage(rows,{query:"base64"}).count,0);
 assert.equal(recordPage(rows,{query:"zz"}).count,0);
 assert.equal(recordPage(rows,{page:999,pageSize:1}).page,2);
});
test("custos em branco não significam zero e subtotal não vira total",()=>{
 const partial=summarizeCosts({custoPerfuracao:"100",producaoToneladas:10});
 assert.equal(partial.partial,100);assert.equal(partial.total,null);assert.equal(partial.perTon,null);assert.equal(partial.count,1);
 const complete=summarizeCosts({...Object.fromEntries(COST_FIELDS.map(k=>[k,"0"])),custoPerfuracao:"100",producaoToneladas:10});
 assert.equal(complete.total,100);assert.equal(complete.perTon,10);
 assert.equal(summarizeCosts({custoPerfuracao:-1}).invalid.length,1);
});
test("CSV não transforma texto em fórmula e não publica total parcial",()=>{
 const csv=costRecordsCsv([{bancada:"=1+1",custoPerfuracao:100,producaoToneladas:10}]);
 assert(csv.startsWith("\ufeff"));assert(csv.includes('"\'=1+1"'));assert(csv.includes('"Parcial";"100";"";"10";""'));
});
