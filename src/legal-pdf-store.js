import {DOCUMENTS} from "./legal-catalog.js";
export const MAX_PDF_BYTES=20*1024*1024;
const allowed=new Set(DOCUMENTS.filter(d=>d.publicPdf).map(d=>d.id));
const FAVORITE_KEY="bd-legal-favorites-v1";
export function readFavorites(storage){
 try{const parsed=JSON.parse(storage.getItem(FAVORITE_KEY)||"[]");return new Set(Array.isArray(parsed)?parsed.filter(id=>DOCUMENTS.some(d=>d.id===id)):[]);}catch{return new Set();}
}
export function writeFavorites(storage,favorites){storage.setItem(FAVORITE_KEY,JSON.stringify([...favorites]));}
export async function validatePdf(id,file){
 if(!allowed.has(id))throw Error("Esta referência não permite armazenar PDF.");
 if(!file||file.size<5||file.size>MAX_PDF_BYTES)throw Error("Selecione um PDF de até 20 MB.");
 const signature=new TextDecoder().decode(await file.slice(0,5).arrayBuffer());
 if(signature!=="%PDF-")throw Error("Arquivo inválido: selecione um PDF verdadeiro.");
 return new Blob([file],{type:"application/pdf"});
}
export function openPdfStore(factory=globalThis.indexedDB){
 if(!factory)return Promise.reject(Error("Armazenamento offline indisponível neste navegador."));
 return new Promise((resolve,reject)=>{
  const req=factory.open("bd-legal-documents-v1",1);
  req.onupgradeneeded=()=>req.result.createObjectStore("pdfs");
  req.onerror=()=>reject(req.error);
  req.onblocked=()=>reject(Error("Feche outras janelas e tente novamente."));
  req.onsuccess=()=>resolve(req.result);
 });
}
async function transact(mode,operation){
 const db=await openPdfStore();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction("pdfs",mode);let req;
  tx.oncomplete=()=>resolve(req.result);
  tx.onerror=()=>reject(tx.error||Error("Falha de armazenamento."));
  tx.onabort=()=>reject(tx.error||Error("Armazenamento interrompido."));
  req=operation(tx.objectStore("pdfs"));
 });}finally{db.close();}
}
export async function savedPdfIds(){return new Set((await transact("readonly",s=>s.getAllKeys())).filter(id=>allowed.has(id)));}
export async function savePdf(id,file){const blob=await validatePdf(id,file);await transact("readwrite",s=>s.put({blob,savedAt:new Date().toISOString()},id));}
export async function readPdf(id){if(!allowed.has(id))throw Error("PDF não permitido.");return transact("readonly",s=>s.get(id));}
export async function deletePdf(id){if(!allowed.has(id))throw Error("PDF não permitido.");await transact("readwrite",s=>s.delete(id));}
