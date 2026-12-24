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
 // O Supabase Auth usa o localStorage do navegador. Versões anteriores desta
 // migração podem ter movido essas chaves para o IndexedDB; restaure-as antes
 // de inicializar a sessão, sem sobrescrever uma sessão mais recente.
 const chavesAuthParaRemover=[];
 for(const item of existentes){
  memory.set(item.key,item.value);
  if(item.key.startsWith("sb-")){
   try{
    if(localStorage.getItem(item.key)===null&&item.value!==null&&item.value!==undefined){
     localStorage.setItem(item.key,item.value);
    }
    if(localStorage.getItem(item.key)!==null){
     memory.delete(item.key);
     chavesAuthParaRemover.push(item.key);
    }
   }catch(error){
    console.warn("BLAST DESIGN: não foi possível restaurar uma chave de autenticação do navegador; cópia local preservada.",error);
   }
  }
 }
 if(chavesAuthParaRemover.length){
  await transacao("readwrite",store=>{for(const key of chavesAuthParaRemover)store.delete(key);});
 }
 // Migra todos os dados legados antes de removê-los do LocalStorage.
 const legado=[];
 const chavesLegadas=[];
 for(let i=0;i<localStorage.length;i++){
  const key=localStorage.key(i);
  // Chaves "sb-" pertencem ao Supabase Auth e precisam permanecer no
  // localStorage, que é o armazenamento de sessão configurado no cliente.
  if(key!==null&&!key.startsWith("sb-")&&!memory.has(key)){
   // Só removemos do LocalStorage as chaves efetivamente copiadas para o
   // IndexedDB. Se já existe uma versão no IndexedDB, preservamos a cópia
   // legada para evitar apagar dados em caso de divergência entre versões.
   chavesLegadas.push(key);
   const value=localStorage.getItem(key);
   legado.push({key,value});
  }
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
export const bdStorage={
 updateItems:atualizarItens,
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
 key(index){const prefix=storagePrefix(),keys=Array.from(memory.keys()).filter(k=>prefix?k.startsWith(prefix):!k.startsWith("bd-demo:"));return keys.map(k=>prefix?k.slice(prefix.length):k)[index]??null;},
 get length(){const prefix=storagePrefix();return Array.from(memory.keys()).filter(k=>prefix?k.startsWith(prefix):!k.startsWith("bd-demo:")).length;}
};
