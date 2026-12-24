import test from "node:test";
import assert from "node:assert/strict";
import {engineeringDraftKey,createEngineeringDraft,parseEngineeringDraft,collectEditableDraftFields} from "../src/engineering-draft.js";
test("rascunho é isolado por conta e projeto, inclusive escopo geral",()=>{
 assert.notEqual(engineeringDraftKey("a","p"),engineeringDraftKey("b","p"));
 assert.notEqual(engineeringDraftKey("a","p"),engineeringDraftKey("a",null));
 assert.notEqual(engineeringDraftKey("a","geral"),engineeringDraftKey("a",null));
});
test("rascunho não conserva status de revisão, imagens, vínculos de evidência ou metadados",()=>{
 const draft=createEngineeringDraft({level:"avancado",mode:"bancada",fields:{nome:"Exemplo",nota:"",statusRevisao:"Revisado",comparacaoRegistro1:"id",evidenciaFragmentacao:"id",_id:"x",foto:"data:image/jpeg;base64,A"}});
 assert.deepEqual(draft.fields,{nome:"Exemplo"});
 assert.deepEqual(parseEngineeringDraft(JSON.stringify(draft)),draft);
 assert.equal(parseEngineeringDraft('{"version":2}'),null);
});
test("captura não copia campos vinculados somente leitura ou anexos",()=>{
 const fields=collectEditableDraftFields({elements:[{name:"nome",value:"teste",type:"text"},{name:"vinculo",value:"123",readOnly:true,type:"text"},{name:"hidden",value:"x",type:"hidden"},{name:"fotos",value:"file",type:"file"}]});
 assert.deepEqual(fields,{nome:"teste"});
});
