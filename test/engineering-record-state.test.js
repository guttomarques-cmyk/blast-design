import test from "node:test";
import assert from "node:assert/strict";
import { linkedFieldNames, composeLinkedFields, prepareReuseDraft, upsertAnalysisHistory } from "../src/engineering-record-state.js";
const maps={a:{label:"name",detail:"detail"},b:{total:"total",label:"name"}};
const sources={a:[{name:"A",detail:"first"},{name:"B"}],b:[{total:0,name:"C"}]};
test("selected source replacement clears missing fields instead of carrying old values",()=>{
 assert.deepEqual(composeLinkedFields(maps,sources,{a:"0"}),{label:"A",detail:"first",total:""});
 assert.deepEqual(composeLinkedFields(maps,sources,{a:"1"}),{label:"B",detail:"",total:""});
});
test("removing a source clears its data and keeps remaining links including zero",()=>{
 assert.deepEqual(composeLinkedFields(maps,sources,{a:"0",b:"0"}),{label:"C",detail:"first",total:"0"});
 assert.deepEqual(composeLinkedFields(maps,sources,{b:"0"}),{label:"C",detail:"",total:"0"});
 assert.deepEqual(composeLinkedFields(maps,sources,{}),{label:"",detail:"",total:""});
});
test("reuse creates fresh draft; never carries old sources, review or record IDs",()=>{
 const draft=prepareReuseDraft({_id:"one",_projectId:"p1",label:"prior",detail:"source detail",responsavel:"G",observacoes:"",statusRevisao:"Revisado",revisorTecnico:"R",evidenciaFragmentacao:"old",comparacaoRegistro1:"old",fontesRelacionadas:{a:1},controleDocumental:{revision:2}},linkedFieldNames(maps));
 assert.deepEqual(draft,{responsavel:"G",observacoes:""});
 assert.deepEqual(prepareReuseDraft(null,linkedFieldNames(maps)),{});
});
test("history appends saved analysis immediately and retry updates the same ID",()=>{
 const old=[{_id:"one",name:"test"}];
 const saved=upsertAnalysisHistory(old,{_id:"two",name:"new"});
 assert.equal(old.length,1);
 assert.deepEqual(saved.map(r=>r._id),["one","two"]);
 assert.deepEqual(upsertAnalysisHistory(saved,{_id:"two",name:"updated"}),[{_id:"one",name:"test"},{_id:"two",name:"updated"}]);
 assert.throws(()=>upsertAnalysisHistory([],{}),/identificador/);
});
