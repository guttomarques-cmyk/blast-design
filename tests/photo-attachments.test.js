import test from "node:test";
import assert from "node:assert/strict";
import {mergeSelectedFiles,appendPhotoAttachments,stagePhotoSelections} from "../src/photo-attachments.js";
const file=(name)=>({name,size:1,lastModified:1,type:"image/jpeg"});
const photo=(data)=>({nome:data,data:"data:image/jpeg;base64,"+data});
test("escolhas sucessivas acumulam fotos sem duplicar o mesmo arquivo",()=>{
 const first=mergeSelectedFiles([],[file("a.jpg")]);
 const second=mergeSelectedFiles(first.files,[file("a.jpg"),file("b.jpg")]);
 assert.deepEqual(second.files.map(x=>x.name),["a.jpg","b.jpg"]);
});
test("limite de seleção é explícito",()=>{
 const r=mergeSelectedFiles([file("a")],[file("b"),file("c")],2);
 assert.equal(r.files.length,2);assert.equal(r.ignored,1);
});
test("acrescentar fotos preserva anexos antigos sem duplicá-los",()=>{
 const items=[photo("AAAA")];
 const result=appendPhotoAttachments(items,[photo("AAAA"),photo("BBBB")]);
 assert.deepEqual(result,[photo("AAAA"),photo("BBBB")]);assert.equal(items.length,1);
});
test("não sobrescreve anexos em formato desconhecido ou acima do limite",()=>{
 assert.throws(()=>appendPhotoAttachments("legado",[photo("AAAA")]));
 assert.throws(()=>appendPhotoAttachments([photo("AAAA")],[photo("BBBB")],1));
 assert.throws(()=>appendPhotoAttachments([],[{data:"https://example.invalid/x"}]));
});

test("prepara os JPEGs completamente durante a seleção e não guarda a referência File",async()=>{
 const external={...file("android.jpg"),unavailableLater:false};
 const result=await stagePhotoSelections([], [external],4,async f=>{assert.equal(f.unavailableLater,false);return photo("AAAA");});
 external.unavailableLater=true;
 assert.equal(result.entries[0].photo.data,"data:image/jpeg;base64,AAAA");
 assert.equal("unavailableLater" in result.entries[0],false);
 assert.equal(result.errors.length,0);
});
test("uma foto que não pôde ser preparada é identificada sem descartar as prontas",async()=>{
 const result=await stagePhotoSelections([], [file("ok.jpg"),file("falhou.jpg")],4,async f=>{
  if(f.name==="falhou.jpg")throw new Error("Falha de leitura");
  return photo("AAAA");
 });
 assert.equal(result.entries.length,1);
 assert.deepEqual(result.errors,[{name:"falhou.jpg",message:"Falha de leitura"}]);
});
