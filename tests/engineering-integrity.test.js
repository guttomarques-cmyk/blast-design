import test from "node:test";
import assert from "node:assert/strict";
import {COST_CATEGORIES,alternativeKey,linkedEconomics,linkedSourceIntegrity,snapshotAnalysis} from "../src/engineering-integrity.js";
import {recordedAnalyses} from "../src/engenharia-integracao.js";
const ledger={_id:"cost1",_projectId:"p1",bancada:"A",periodo:"2026-12",criterioApuracao:"Direto",producaoToneladas:"100",...Object.fromEntries(COST_CATEGORIES.map(([key])=>[key,"10"]))};
const alt={cenarioNome:"Orçamento",altProducao:"80",altBaseEquivalente:"confirmada",...Object.fromEntries(COST_CATEGORIES.map(([key])=>[alternativeKey(key),"8"]))};
test("current ledger categories match alternative, complete basis computes correct values",()=>{
 const result=linkedEconomics(ledger,alt);
 assert.equal(result.current.total,70);
 assert.equal(result.current.perTon,.7);
 assert.equal(result.alternative.total,56);
 assert.equal(result.comparable,true);
 assert.equal(result.deltaPerTon,0);
});
test("incomplete and invalid data never become zero; explicit zero remains valid",()=>{
 const a=linkedEconomics({...ledger,custoAcessorios:"",custoEquipamentos:"invalid"},alt);
 assert.equal(a.current.subtotal,50);
 assert.equal(a.current.total,null);
 assert.equal(a.current.perTon,null);
 assert.equal(a.comparable,false);
 const b=linkedEconomics({...ledger,custoAcessorios:0},alt);
 assert.equal(b.current.total,60);
 const c=linkedEconomics(null,alt);
 assert.equal(c.current.subtotal,null);
 assert.equal(c.current.perTon,null);
});
test("same cost basis is explicitly confirmed; a zero baseline does not invent percentage",()=>{
 assert.equal(linkedEconomics(ledger,{...alt,altBaseEquivalente:""}).comparable,false);
 assert.equal(linkedEconomics({...ledger,periodo:""},alt).comparable,false);
 const zero=Object.fromEntries(COST_CATEGORIES.map(([key])=>[key,0]));
 const r=linkedEconomics({...ledger,...zero},alt);
 assert.equal(r.current.perTon,0);
 assert.equal(r.comparable,true);
 assert.equal(r.percentageChange,null);
});
test("overflow and invalid mass cannot produce Infinity or misleading comparisons",()=>{
 const huge=Object.fromEntries(COST_CATEGORIES.map(([key])=>[key,Number.MAX_VALUE]));
 assert.equal(linkedEconomics({...ledger,...huge},alt).current.total,null);
 assert.equal(linkedEconomics({...ledger,producaoToneladas:0},alt).current.perTon,null);
 assert.equal(linkedEconomics({...ledger,producaoToneladas:1e-320},alt).comparable,false);
});
test("different benches and other projects are blocked, dates are marked as historical reference",()=>{
 const selected={bancada:{codigo:"A",_id:"x",_projectId:"p1",data:"2026-12-01"},custos:ledger,perfuracao:{_id:"f",bancada:"B",_projectId:"p2",data:"2026-12-02"}};
 assert.equal(linkedSourceIntegrity(selected,"p1").errors.length,2);
 assert.equal(linkedSourceIntegrity({bancada:selected.bancada,custos:ledger},"p1",{bench:"B"}).errors.length,1);
 const ok=linkedSourceIntegrity({...selected,perfuracao:{...selected.perfuracao,bancada:"  a ",_projectId:"p1"},custos:{...ledger,data:"2026-12-03"}},"p1");
 assert.equal(ok.errors.length,0);
 assert.ok(ok.warnings.some(w=>w.includes("datas diferentes")));
});
test("analysis fingerprint changes with edits, source changes and mode changes",()=>{
 const a=snapshotAnalysis({a:1,b:2},{custos:"0"},"simplificado","bancada");
 assert.equal(a,snapshotAnalysis({b:2,a:1},{custos:"0"},"simplificado","bancada"));
 assert.notEqual(a,snapshotAnalysis({a:2,b:2},{custos:"0"},"simplificado","bancada"));
 assert.notEqual(a,snapshotAnalysis({a:1,b:2},{custos:"1"},"simplificado","bancada"));
});
test("historical v2 analysis uses audited source snapshot instead of legacy fields",()=>{
 const rows=recordedAnalyses([{_projectId:"p1",_id:"e1",modo:"bancada",malhaAtual:"Documento",economiaAuditada:linkedEconomics(ledger,alt),custoTotal:1}],"p1");
 assert.equal(rows[0].total,70);
 assert.equal(rows[0].costPerTon,.7);
});
