import test from "node:test";
import assert from "node:assert/strict";
import {CROQUI_FIELDS, blankCroqui, archiveCurrent, restoreArchive, croquisForReport} from "../src/croqui-drafts.js";
import {hasCroquiEvidence} from "../src/report-presentation.js";

const now="2026-12-28T21:30:00.000Z";
const sample={campos:{unidade:"Unidade de teste",codigo:"DOC-001",observacoes:"Anotação"},furos:[{id:1,observacao:"Registro de teste"}],linhasConfiguradas:[1],desenho:[[{x:0,y:0},{x:1,y:1}]],fotoBancada:"data:image/jpeg;base64,AA",fotosCarregamento:[{nome:"registro",data:"data:image/jpeg;base64,AA"}],itensExplosivos:[{nome:"Registro",quantidade:1}],svg2d:"<svg></svg>",svg3d:"<svg></svg>",croquiLimpo:false,atualizado:now};
test("limpeza completa cria novo rascunho vazio e conserva uma cópia integral",()=>{
 const result=archiveCurrent(sample,[],now);
 for(const f of CROQUI_FIELDS)assert.equal(result.campos[f],"");
 assert.deepEqual(result.furos,[]);assert.deepEqual(result.linhasConfiguradas,[0]);assert.deepEqual(result.desenho,[]);
 assert.equal(result.fotoBancada,"");assert.deepEqual(result.fotosCarregamento,[]);assert.deepEqual(result.itensExplosivos,[]);
 assert.equal(result.croquiLimpo,true);assert.equal(result.svg2d,"");assert.equal(result.svg3d,"");
 assert.deepEqual(result.arquivados[0].croqui,sample);
 assert.equal(croquisForReport(result).length,1);
});
test("uma segunda limpeza vazia não cria documento fantasma nem apaga arquivos",()=>{
 const result=archiveCurrent(sample,[],now);
 const again=archiveCurrent(result,result.arquivados,now);
 assert.deepEqual(again.arquivados,result.arquivados);
 assert(!hasCroquiEvidence({...blankCroqui(now),svg2d:"<svg></svg>",svg3d:"<svg></svg>"}));
});
test("abrir arquivo preserva outro rascunho preenchido e não duplica o documento reaberto",()=>{
 const first=archiveCurrent(sample,[],now);
 const next={...blankCroqui(now),campos:{codigo:"DOC-002"}};
 const restored=restoreArchive(next,first.arquivados,first.arquivados[0].id,now);
 assert.deepEqual(restored.campos,sample.campos);assert.equal(restored.fotoBancada,sample.fotoBancada);
 assert.equal(restored.arquivados.length,1);
 assert.equal(restored.arquivados[0].croqui.campos.codigo,"DOC-002");
 assert.equal(croquisForReport(restored).length,2);
});
