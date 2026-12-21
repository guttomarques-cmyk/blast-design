import test from "node:test";
import assert from "node:assert/strict";
import {mergeSelectedFiles,appendPhotoAttachments} from "../src/photo-attachments.js";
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
