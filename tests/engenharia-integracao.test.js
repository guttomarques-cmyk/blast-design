import test from "node:test";
import assert from "node:assert/strict";
import { fragmentationEvidence, recordedAnalyses, selectRecordedAnalyses } from "../src/engenharia-integracao.js";
import { COST_FIELDS } from "../src/engenharia-inteligente-calculos.js";
const photo = {imageName:"a.jpg",analysis:{count:5,percentilesAreaProxy:{P20:2,P50:4,P80:8,P90:9}}};
test("fragmentação separada por foto, projeto e base aparente",()=>{
  const records=[{_id:"r",_projectId:"p",metadata:{bench:"B"},photos:[photo,photo,{analysis:null}]},{_id:"x",_projectId:"q",photos:[photo]}];
  const items=fragmentationEvidence(records,"p");
  assert.equal(items.length,2); assert.equal(items[1].photoIndex,1);
  assert.deepEqual(items[0].percentilesCm,[2,4,8,9]);
  assert.match(items[0].basis,/não equivale/); assert.equal(items[0].annotations,undefined);
  assert.deepEqual(fragmentationEvidence(records,null),[]);
});
test("recusa percentis ausentes, inconsistentes ou contagem inválida",()=>{
  const bad=[{analysis:{count:0,percentilesAreaProxy:photo.analysis.percentilesAreaProxy}},{analysis:{count:5,percentilesAreaProxy:{P20:3,P50:2,P80:8,P90:9}}}];
  assert.deepEqual(fragmentationEvidence([{_id:"r",_projectId:"p",photos:bad}],"p"),[]);
});
test("histórico exige projeto, malha cadastrada e modo bancada; custo não transforma lacuna em zero",()=>{
  const entry={_id:"a",_projectId:"p",modo:"bancada",malhaAtual:"Registro A",producaoCusto:10,premissasCustos:"Período janeiro",...Object.fromEntries(COST_FIELDS.map(k=>[k,10]))};
  const rows=recordedAnalyses([entry,{...entry,_id:"b",custoBits:""},{...entry,_id:"c",_projectId:"q"},{...entry,_id:"d",modo:"embocamento"}],"p");
  assert.equal(rows.length,2);assert.equal(rows[0].costPerTon,8);assert.equal(rows[1].costPerTon,null);
  assert.deepEqual(selectRecordedAnalyses(rows,["b","b","x","a"]).map(r=>r.id),["b","a"]);
});
