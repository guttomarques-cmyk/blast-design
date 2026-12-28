const DB_NAME="blast-design-storage";
const DB_VERSION=1;
const STORE_NAME="kv";
const memory=new Map();
const DEMO_STORAGE_SESSION_KEY="bd-demo-storage-session";
function storageKey(key){
 let sessionId=null;
 try{if(sessionStorage.getItem("bd-demo-active")==="1")sessionId=sessionStorage.getItem(DEMO_STORAGE_SESSION_KEY)||"default";}catch{}
 return sessionId?"bd-demo:"+sessionId+":"+String(key):String(key);
}
let database=null;
let writeChain=Promise.resolve();
let initialization=null;

// Only BLAST DESIGN record keys belong to this migration. Auth and other
// applications retain their own browser storage. Never restore old auth tokens.
export function planLegacyMigration(local, existing){
 const records=[];const redundant=[];
 for(let i=0;i<local.length;i++){
  const key=local.key(i);
  if(typeof key!=="string"||!key.startsWith("blast-design-"))continue;
  const value=local.getItem(key);
  if(value===null)continue;
  if(!existing.has(key))records.push({key,value});
  else if(existing.get(key)===value)redundant.push({key,value});
 }
 return {records,redundant};
}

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
 if(initialization)return initialization;
 initialization=initialize().catch(error=>{database?.close();database=null;memory.clear();initialization=null;throw error;});
 return initialization;
}
async function initialize(){
 if(!("indexedDB" in globalThis))throw new Error("Este navegador não oferece IndexedDB. Atualize o navegador para usar o BLAST DESIGN.");
 database=await abrirBanco();
 const existentes=await new Promise((resolve,reject)=>{
  const tx=database.transaction(STORE_NAME,"readonly"),request=tx.objectStore(STORE_NAME).getAll();
  request.onsuccess=()=>resolve(request.result||[]);
  request.onerror=()=>reject(request.error);
 });
 for(const item of existentes)memory.set(item.key,item.value);
 // Never remove a divergent or concurrently changed local copy.
 const {records,redundant}=planLegacyMigration(localStorage,memory);
 if(records.length){
  await transacao("readwrite",store=>{for(const item of records)store.put(item);});
  for(const item of records)memory.set(item.key,item.value);
 }
 for(const {key,value} of [...records,...redundant]){
  if(localStorage.getItem(key)===value)localStorage.removeItem(key);
 }
}
function storagePrefix(){
 let sessionId=null;
 try{if(sessionStorage.getItem("bd-demo-active")==="1")sessionId=sessionStorage.getItem(DEMO_STORAGE_SESSION_KEY)||"default";}catch{}
 return sessionId?"bd-demo:"+sessionId+":":"";
}
// Uma única transação para ler, modificar e gravar várias chaves.
// Os valores são obtidos do banco (não apenas da memória desta aba).
function atualizarItens(keys, transform){
 const unique=[...new Set(keys.map(String))];
 const scoped=unique.map(storageKey);
 if(!database)return Promise.reject(new Error("Armazenamento local indisponível; tente reabrir o aplicativo."));
 const task=writeChain.then(()=>new Promise((resolve,reject)=>{
  const tx=database.transaction(STORE_NAME,"readwrite"),store=tx.objectStore(STORE_NAME);
  const current={},changes={};
  let remaining=unique.length, failure=null;
  const abort=error=>{failure=error;try{tx.abort();}catch{}reject(error);};
  tx.onabort=()=>reject(failure||tx.error||new Error("Gravação local cancelada."));
  tx.onerror=()=>reject(failure||tx.error||new Error("Falha ao gravar no IndexedDB."));
  tx.oncomplete=()=>{
   for(const [k,v] of Object.entries(changes)){const scopedKey=scoped[unique.indexOf(k)];if(v===null)memory.delete(scopedKey);else memory.set(scopedKey,v);}
   resolve();
  };
  const apply=()=>{
   try{
    const result=transform(current);
    if(!result||typeof result!=="object"||typeof result.then==="function")throw new Error("Atualização local inválida.");
    for(const [k,v] of Object.entries(result)){
     const idx=unique.indexOf(k);if(idx<0)throw new Error("Chave fora da transação.");
     changes[k]=v===null?null:String(v);
     if(v===null)store.delete(scoped[idx]);else store.put({key:scoped[idx],value:changes[k]});
    }
   }catch(error){abort(error);}
  };
  if(!remaining){apply();return;}
  unique.forEach((k,i)=>{
   const request=store.get(scoped[i]);
   request.onsuccess=()=>{current[k]=request.result?.value??null;if(!--remaining)apply();};
  });
 }));
 // Uma falha não impede novas tentativas; quem solicitou a operação recebe o erro.
 writeChain=task.catch(()=>{});
 return task;
}
function notifyStorageFailure(){if(typeof globalThis.dispatchEvent==="function"&&typeof globalThis.Event==="function")globalThis.dispatchEvent(new Event("bd-storage-error"));}
export const bdStorage={
 updateItems:atualizarItens,
 setItemDurable(key,value){return atualizarItens([key],()=>({[String(key)]:String(value)}));},
 getItem(key){key=storageKey(key);return memory.has(key)?memory.get(key):null;},
 setItem(key,value){
  key=storageKey(key);value=String(value);memory.set(key,value);
  if(!database)return;
  writeChain=writeChain.then(()=>transacao("readwrite",store=>store.put({key,value}))).catch(error=>{console.error("BLAST DESIGN: falha ao persistir no IndexedDB.",error);notifyStorageFailure();});
 },
 removeItem(key){
  key=storageKey(key);memory.delete(key);
  if(!database)return;
  writeChain=writeChain.then(()=>transacao("readwrite",store=>store.delete(key))).catch(error=>{console.error("BLAST DESIGN: falha ao remover item do IndexedDB.",error);notifyStorageFailure();});
 },
 key(index){const prefix=storagePrefix(),keys=Array.from(memory.keys()).filter(k=>prefix?k.startsWith(prefix):!k.startsWith("bd-demo:"));return keys.map(k=>prefix?k.slice(prefix.length):k)[index]??null;},
 get length(){const prefix=storagePrefix();return Array.from(memory.keys()).filter(k=>prefix?k.startsWith(prefix):!k.startsWith("bd-demo:")).length;}
};
