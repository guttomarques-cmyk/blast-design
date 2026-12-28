import {test} from "node:test";
import assert from "node:assert/strict";
import {localDate,suggestBenchCode,accountTechnician,benchProjectOptions,hasBenchInput} from "../src/bench-registration.js";

test("data local e código editável independente da lista de registros",()=>{
 assert.equal(localDate(new Date(2026,11,28,23,59)), "2026-12-28");
 assert.equal(suggestBenchCode("2026-12-28",()=>"abcdef12-3456-4789-aaaa-aaaaaaaaaaaa"),"BANC-20261228-ABCDEF123456");
 assert.notEqual(suggestBenchCode("2026-12-28"),suggestBenchCode("2026-12-28"));
});
test("nome vem do perfil da conta atual ou dos metadados; não presume nome pelo e-mail",()=>{
 const user={id:"a",email:"nome@example.invalid",user_metadata:{name:" Nome da conta "}};
 assert.equal(accountTechnician(user,{user_id:"a",full_name:"Nome de perfil"}),"Nome de perfil");
 assert.equal(accountTechnician(user,{user_id:"b",full_name:"Outra conta"}),"Nome da conta");
 assert.equal(accountTechnician({id:"a",email:user.email}),"");
});
test("projetos homônimos continuam diferenciados por identificador e contexto",()=>{
 assert.deepEqual(benchProjectOptions([{_id:"a",nome:"Pedreira",cliente:"A"},{_id:"b",nome:"Pedreira",cliente:"B"},{nome:"Inválido"}]),[
  {id:"a",name:"Pedreira",label:"Pedreira · A"},{id:"b",name:"Pedreira",label:"Pedreira · B"}
 ]);
});
test("sugestões sozinhas não criam uma inspeção vazia",()=>{
 const suggested={codigo:"BANC-123",data:"2026-12-28",responsavel:"Técnico"};
 assert.equal(hasBenchInput({...suggested,projeto:"Projeto",_projectId:"a",fotos:[]},suggested),false);
 assert.equal(hasBenchInput({...suggested,frente:"Frente A"},suggested),true);
 assert.equal(hasBenchInput({...suggested,codigo:"Código oficial"},suggested),true);
 assert.equal(hasBenchInput({...suggested,fotos:[{nome:"registro"}]},suggested),true);
 assert.equal(hasBenchInput({...suggested,frente:"   "},suggested),false);
});
