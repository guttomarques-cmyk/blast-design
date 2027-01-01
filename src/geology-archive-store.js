const DB_NAME="bd-geology-document-archive-v1";
const STORE="records";
export function openArchive() {
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB_NAME,1);
  req.onupgradeneeded=()=>{const s=req.result.createObjectStore(STORE,{keyPath:["owner","id"]});s.createIndex("owner","owner");};
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error);
 });
}
function tx(db,mode,action){
 return new Promise((resolve,reject)=>{
  let result;
  const transaction=db.transaction(STORE,mode);
  transaction.oncomplete=()=>resolve(result);
  transaction.onerror=()=>reject(transaction.error);
  transaction.onabort=()=>reject(transaction.error||new Error("Transação cancelada."));
  const request=action(transaction.objectStore(STORE));
  request.onsuccess=()=>{result=request.result;};
 });
}
export const listRecords=(db,owner)=>tx(db,"readonly",s=>s.index("owner").getAll(IDBKeyRange.only(owner)));
export const saveRecord=(db,owner,record)=>tx(db,"readwrite",s=>s.put({...record,owner}));
export const deleteRecord=(db,owner,id)=>tx(db,"readwrite",s=>s.delete([owner,id]));
export function validRecord(record){
 return Boolean(record.title?.trim()&&/^\d{4}-\d{2}-\d{2}$/.test(record.date||"")&&
  ["draft","reviewed"].includes(record.review)&&
  (record.review!=="reviewed"||(record.reviewer?.trim()&&record.reference?.trim())));
}
export function recordMatches(record,query){
 return [record.title,record.location,record.author].join(" ").normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().includes(query.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().trim());
}