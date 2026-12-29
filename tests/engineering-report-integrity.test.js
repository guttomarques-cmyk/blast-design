import test from "node:test";
import assert from "node:assert/strict";
import {moduleRecordHtml} from "../src/module-report.js";
import {linkedEconomics,COST_CATEGORIES} from "../src/engineering-integrity.js";
test("engineering history explicitly separates incomplete subtotal from total and identifies source",()=>{
 const costs=Object.fromEntries(COST_CATEGORIES.map(([k])=>[k,20]));costs.custoAcessorios="";
 const html=moduleRecordHtml("Engenharia Inteligente",{bancada:"A",custoTotal:99999,economiaAuditada:linkedEconomics({...costs,periodo:"Dez",criterioApuracao:"Direto",producaoToneladas:100}),integridadeVinculos:{entries:[{type:"custos",bench:"A",id:"registro-x"}],warnings:[]}});
 assert.match(html,/registro-x/);
 assert.match(html,/Subtotal informado/);
 assert.match(html,/Total apurado<\/th><td>Não calculável/);
 assert.doesNotMatch(html,/99999/);
 assert.match(html,/Comparação indisponível/);
});
test("legacy report is identified as before audited economic workflow",()=>{
 assert.match(moduleRecordHtml("Engenharia Inteligente",{bancada:"A",custoTotal:99}),/anterior à conferência econômica v2/);
});
