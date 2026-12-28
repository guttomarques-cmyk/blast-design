import test from "node:test";
import assert from "node:assert/strict";
import {DOCUMENTS,searchDocuments} from "../src/legal-catalog.js";
import {validatePdf,readFavorites,writeFavorites,MAX_PDF_BYTES} from "../src/legal-pdf-store.js";
test("catálogo contém 36 NRs vigentes, 2 revogadas, 22 NRMs e COLOG 147",()=>{
 const nr=DOCUMENTS.filter(d=>d.group==="NR");
 assert.equal(nr.length,38);assert.equal(nr.filter(d=>d.status.startsWith("Vigente")).length,36);
 assert.deepEqual(nr.filter(d=>d.status==="Revogada").map(d=>d.id),["nr-02","nr-27"]);
 assert.equal(DOCUMENTS.filter(d=>d.group==="NRM").length,22);
 assert.equal(DOCUMENTS.find(d=>d.id==="colog-147").status,"Listada no Siscomex; revisão em 2026");
 assert.equal(new Set(DOCUMENTS.map(d=>d.id)).size,DOCUMENTS.length);
 for(const d of DOCUMENTS){
  assert.equal(new URL(d.url).protocol,"https:");
  if(d.group==="ABNT"||d.status==="Revogada")assert.equal(d.publicPdf,false);
 }
});
test("pesquisa por código, acentos e filtros combinados",()=>{
 assert(searchDocuments({query:"NR 22",group:"NR"}).some(d=>d.id==="nr-22"));
 assert(searchDocuments({query:"nr22",group:"NR"}).some(d=>d.id==="nr-22"));
 assert(searchDocuments({query:"silica",group:"NR"}).some(d=>d.id==="nr-22"));
 assert.deepEqual(searchDocuments({query:"colog 147",group:"COLOG"}).map(d=>d.id),["colog-147"]);
 assert.deepEqual(searchDocuments({group:"NR",favoritesOnly:true,offlineOnly:true,favorites:new Set(["nr-22","nr-19"]),saved:new Set(["nr-22"])}).map(d=>d.id),["nr-22"]);
 assert.equal(searchDocuments({query:"sem-resultados-inexistentes"}).length,0);
});
test("favoritos persistem sem tocar em chaves do aplicativo",()=>{
 const map=new Map([["sb-token","preservado"]]);const store={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 writeFavorites(store,new Set(["nr-22","nao-existe"]));
 assert.deepEqual([...readFavorites(store)],["nr-22"]);assert.equal(map.get("sb-token"),"preservado");
 assert.equal(readFavorites({getItem:()=>"{bad"}).size,0);
});
test("PDFs públicos: validação de assinatura, limite e bloqueio ABNT",async()=>{
 const good=new Blob(["%PDF-1.4\n%%EOF"],{type:"application/pdf"});
 assert.equal((await validatePdf("nr-22",good)).type,"application/pdf");
 await assert.rejects(validatePdf("abnt-9653",good),/não permite/);
 await assert.rejects(validatePdf("nr-02",good),/não permite/);
 await assert.rejects(validatePdf("nr-22",new Blob(["<html>"])),/inválido/);
 await assert.rejects(validatePdf("nr-22",{size:MAX_PDF_BYTES+1}),/20 MB/);
});
