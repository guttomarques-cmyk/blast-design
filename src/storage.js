const DB_NAME="blast-design-storage";
const DB_VERSION=1;
const STORE_NAME="kv";
const memory=new Map();
const DEMO_STORAGE_SESSION_KEY="bd-demo-storage-session";
const VISITOR_STORAGE_SESSION_KEY="bd-visitor-storage-session";
function storageKey(key){
 let sessionId=null;
 try{if(sessionStorage.getItem("bd-demo-active")==="1")sessionId=sessionStorage.getItem(DEMO_STORAGE_SESSION_KEY)||"default";}catch{}
 if(sessionId)return "bd-demo:"+sessionId+":"+String(key);
 try{if(sessionStorage.getItem("bd-visitor-active")==="1")return "bd-visitor:"+(sessionStorage.getItem(VISITOR_STORAGE_SESSION_KEY)||"visitor")+":"+String(key);}catch{}
 return String(key);
}
let database=null;
let writeChain=Promise.resolve();

function abrirBanco(){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open(DB_NAME,DB_VERSION);
  request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains(STORE_NAME))db.createObjectStore(STORE_NAME,{keyPath:"key"});};
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error||new Error("Não foi possível abrir o armazenamento local."));
  request.onblocked=()=>reject(new Error("O armazenamento está ocupado em outra aba. Feche as outras abas do BLAST DESIGN e tente novamente."));
 });
}
function transacao(mode,acao){
 return new Promise((resolve,reject)=>{
  const tx=database.transaction(STORE_NAME,mode);
  const store=tx.objectStore(STORE_NAME);
  let result;
  try{result=acao(store);}catch(error){reject(error);return;}
  tx.oncomplete=()=>resolve(result?.result);
  tx.onerror=()=>reject(tx.error||result?.error||new Error("Falha ao gravar no IndexedDB."));
  tx.onabort=()=>reject(tx.error||new Error("Gravação local cancelada."));
 });
}
export async function inicializarArmazenamento(){
 if(database)return;
 if(!("indexedDB" in globalThis))throw new Error("Este navegador não oferece IndexedDB. Atualize o navegador para usar o BLAST DESIGN.");
 database=await abrirBanco();
 const existentes=await new Promise((resolve,reject)=>{
  const tx=database.transaction(STORE_NAME,"readonly"),request=tx.objectStore(STORE_NAME).getAll();
  request.onsuccess=()=>resolve(request.result||[]);
  request.onerror=()=>reject(request.error);
 });
 for(const item of existentes)memory.set(item.key,item.value);
 // Migra todos os dados legados antes de removê-los do LocalStorage.
 const legado=[];
 const chavesLegadas=[];
 for(let i=0;i<localStorage.length;i++){
  const key=localStorage.key(i);
  if(key!==null){chavesLegadas.push(key);if(!memory.has(key)){const value=localStorage.getItem(key);legado.push({key,value});}}
 }
 if(legado.length){
  await transacao("readwrite",store=>{for(const item of legado)store.put(item);});
  for(const item of legado)memory.set(item.key,item.value);
  // Remove cópias antigas somente depois de confirmar a gravação no IndexedDB.
  for(const key of chavesLegadas)localStorage.removeItem(key);
 }
}
function storagePrefix(){
 let sessionId=null;
 try{if(sessionStorage.getItem("bd-demo-active")==="1")sessionId=sessionStorage.getItem(DEMO_STORAGE_SESSION_KEY)||"default";}catch{}
 if(sessionId)return "bd-demo:"+sessionId+":";
 try{if(sessionStorage.getItem("bd-visitor-active")==="1")return "bd-visitor:"+(sessionStorage.getItem(VISITOR_STORAGE_SESSION_KEY)||"visitor")+":";}catch{}
 return "";
}
export const bdStorage={
 getItem(key){key=storageKey(key);return memory.has(key)?memory.get(key):null;},
 setItem(key,value){
  key=storageKey(key);value=String(value);memory.set(key,value);
  if(!database)return;
  writeChain=writeChain.then(()=>transacao("readwrite",store=>store.put({key,value}))).catch(error=>{console.error("BLAST DESIGN: falha ao persistir no IndexedDB.",error);});
 },
 removeItem(key){
  key=storageKey(key);memory.delete(key);
  if(!database)return;
  writeChain=writeChain.then(()=>transacao("readwrite",store=>store.delete(key))).catch(error=>{console.error("BLAST DESIGN: falha ao remover item do IndexedDB.",error);});
 },
 key(index){const prefix=storagePrefix(),keys=Array.from(memory.keys()).filter(k=>prefix?k.startsWith(prefix):!k.startsWith("bd-demo:")&&!k.startsWith("bd-visitor:"));return keys.map(k=>prefix?k.slice(prefix.length):k)[index]??null;},
 get length(){const prefix=storagePrefix();return Array.from(memory.keys()).filter(k=>prefix?k.startsWith(prefix):!k.startsWith("bd-demo:")&&!k.startsWith("bd-visitor:")).length;}
};
