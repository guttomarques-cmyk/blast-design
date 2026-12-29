import test from "node:test";
import assert from "node:assert/strict";
import {COMPARISON_VERSION,COMPARISON_METRICS,croquiActual,comparisonRows,comparisonNotice} from "../src/comparison-record.js";
import {moduleRecordHtml} from "../src/module-report.js";

test("croqui supplies only executed values and leaves the plan independent",()=>{
 const result=croquiActual({campos:{codigo:"TESTE",afastamento:"7",espacamento:"8","altura-bancada":"9",profundidade:"99"},furos:[{prevista:99,executada:"5"},{prevista:99,executada:"7"}]});
 assert.deepEqual(result.values,{quantidadeExecutada:"2",profundidadeMediaExecutada:"6.00",afastamentoExecutado:"7",espacamentoExecutado:"8",alturaExecutada:"9"});
 assert.deepEqual(result.coverage,{measured:2,total:2});
 for(const metric of COMPARISON_METRICS)assert(!Object.hasOwn(result.values,metric.planned));
});
test("incomplete execution depths never use the planned depth or zero",()=>{
 const result=croquiActual({campos:{profundidade:"99"},furos:[{prevista:99,executada:""},{prevista:99,executada:"5"}]});
 assert.equal(result.values.profundidadeMediaExecutada,"");
 assert.deepEqual(result.coverage,{measured:1,total:2});
 assert.equal(croquiActual({}).values.quantidadeExecutada,"");
});
test("comparison uses exact field names, blank differs from zero, and subtraction remains actual minus plan",()=>{
 const input={quantidadePlanejada:"3",quantidadeExecutada:"2",afastamentoPlanejado:"7",afastamentoExecutado:"8",espacamentoPlanejado:"0",espacamentoExecutado:"2",alturaPlanejada:"9",alturaExecutada:""};
 const rows=comparisonRows(input);
 assert.equal(rows[0].difference,-1);assert.equal(rows[2].difference,1);assert.equal(rows[3].percent,null);assert.equal(rows[3].difference,2);assert.equal(rows[4].difference,null);
});
test("reports flag the original legacy record instead of silently swapping values",()=>{
 const old={quantidadePlanejada:"7",quantidadeExecutada:"8"};
 assert(comparisonNotice(old));
 const legacy=moduleRecordHtml("Comparativo Planejado × Executado",old);
 assert(legacy.includes("não foram invertidos automaticamente"));
 assert(!legacy.includes("desvios documentados"));
 const next=moduleRecordHtml("Comparativo Planejado × Executado",{...old,versaoComparativo:COMPARISON_VERSION});
 assert(next.includes("desvios documentados"));assert(!next.includes("não foram invertidos automaticamente"));
});
