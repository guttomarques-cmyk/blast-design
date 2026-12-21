import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {
  OFFLINE_QUEUE_KEY, OPERATIONAL_MODULES, persistOperationalChange,
  enqueuePendingOperation, updatePendingQueue, acknowledgeOperation,
  replacePendingOperation, markOperationFailed, makePendingOperation,
  mergeOperationalRecords, createQueueSynchronizer, parseRecordList
} from "../src/record-integrity.js";

function memoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  let reject = false;
  return {
    getItem: key => map.get(key) ?? null,
    rejectNext: () => { reject = true; },
    async updateItems(keys, fn) {
      const changes = fn(Object.fromEntries(keys.map(k => [k, map.get(k) ?? null])));
      if (reject) { reject = false; throw new Error("QuotaExceededError"); }
      for (const [key,value] of Object.entries(changes)) value === null ? map.delete(key) : map.set(key,value);
    }
  };
}

const recordKey = "registros-a-projetos";
const queue = storage => parseRecordList(storage.getItem(OFFLINE_QUEUE_KEY));
const records = storage => parseRecordList(storage.getItem(recordKey));
const save = (storage, payload = {_id:"p1",nome:"Projeto de teste"}, options = {}) =>
  persistOperationalChange({storage,recordKey,ownerId:"a",name:"Projetos",id:payload._id,data:payload,action:"upsert",...options});

test("registro e fila são gravados juntos, sem depender da nuvem", async () => {
  const storage = memoryStorage();
  const result = await save(storage);
  assert.equal(result.queued, true);
  assert.deepEqual(records(storage), [{_id:"p1",nome:"Projeto de teste"}]);
  assert.equal(queue(storage)[0].data.nome, "Projeto de teste");
  assert.equal(queue(storage)[0].ownerId,"a");
});

test("falha na transação não retorna sucesso nem altera registros ou fila",async()=>{
  const storage=memoryStorage();
  await save(storage);
  const before=records(storage), pending=queue(storage);
  storage.rejectNext();
  await assert.rejects(save(storage,{_id:"p2",nome:"Teste"}),/QuotaExceededError/);
  assert.deepEqual(records(storage),before);
  assert.deepEqual(queue(storage),pending);
});

test("um registro atualizado substitui a versão antiga sem duplicar",async()=>{
  const storage=memoryStorage();
  await save(storage);
  await save(storage,{_id:"p1",nome:"Revisado"});
  assert.equal(records(storage).length,1);
  assert.equal(queue(storage).length,1);
  assert.equal(queue(storage)[0].data.nome,"Revisado");
});

test("demonstração não enfileira dados para servidor",async()=>{
  const storage=memoryStorage();
  const result=await save(storage,undefined,{demo:true});
  assert.equal(result.localOnly,true);
  assert.equal(result.queued,false);
  assert.equal(records(storage).length,1);
  assert.equal(queue(storage).length,0);
});

test("exclusão local é atômica com a fila e pode ser repetida",async()=>{
  const storage=memoryStorage();
  await save(storage);
  await persistOperationalChange({storage,recordKey,ownerId:"a",name:"Projetos",id:"p1",action:"delete"});
  assert.equal(records(storage).length,0);
  assert.equal(queue(storage).length,1);
  assert.equal(queue(storage)[0].action,"delete");
});

test("corrupção local não é tratada como lista vazia",async()=>{
  const storage=memoryStorage({[recordKey]:"{inválido}"});
  await assert.rejects(save(storage));
  assert.equal(storage.getItem(recordKey),"{inválido}");
  assert.equal(queue(storage).length,0);
});

test("confirmação antiga não apaga atualização mais nova ou outra conta",()=>{
  const old=makePendingOperation("a",{name:"Projetos",id:"p1",action:"upsert",data:{_id:"p1"}});
  const newer=makePendingOperation("a",{name:"Projetos",id:"p1",action:"delete"});
  const other=makePendingOperation("b",{name:"Projetos",id:"p1",action:"upsert",data:{_id:"p1"}});
  const pending=replacePendingOperation([old,other],newer);
  assert.deepEqual(acknowledgeOperation(pending,old),[other,newer]);
  assert.deepEqual(acknowledgeOperation(pending,newer),[other]);
});

test("mescla histórico sem duplicações e respeita atualização e exclusão pendentes",()=>{
  const remote=[{_id:"p1",nome:"remoto"},{_id:"p2",nome:"remoto"}];
  const local=[{_id:"p1",nome:"antigo"},{_id:"p3",nome:"local"}];
  const pending=[{id:"p1",action:"upsert",data:{_id:"p1",nome:"novo"}},{id:"p2",action:"delete"}];
  assert.deepEqual(mergeOperationalRecords(remote,local,pending),[{_id:"p1",nome:"novo"},{_id:"p3",nome:"local"}]);
});

function synchronizer(storage, send, config={}){
  return createQueueSynchronizer({
    read:()=>queue(storage),
    acknowledge:op=>updatePendingQueue(storage,list=>acknowledgeOperation(list,op)),
    fail:(op,reason)=>updatePendingQueue(storage,list=>markOperationFailed(list,op,reason)),
    send,isOnline:()=>true,currentOwner:()=>"a",isNetworkError:err=>err?.message==="offline",...config
  });
}

test("erro de esquema preserva registro local e não bloqueia os demais",async()=>{
  const storage=memoryStorage();
  await save(storage);
  await save(storage,{_id:"p2",nome:"Teste 2"});
  const sent=[];
  await synchronizer(storage,async op=>{
    sent.push(op.id);
    if(op.id==="p1")throw Object.assign(new Error("check"),{code:"23514"});
  })("a");
  assert.deepEqual(sent,["p1","p2"]);
  assert.equal(queue(storage).length,1);
  assert.equal(queue(storage)[0].lastFailure,"schema");
  assert.equal(records(storage).length,2);
});

test("falha de rede preserva operação para a próxima tentativa",async()=>{
  const storage=memoryStorage();
  await save(storage);
  await synchronizer(storage,async()=>{throw new Error("offline");})("a");
  assert.equal(queue(storage)[0].lastFailure,"connection");
  await synchronizer(storage,async()=>{})("a");
  assert.equal(queue(storage).length,0);
  assert.equal(records(storage).length,1);
});

test("atualização durante sincronização não se perde e outra conta não é enviada",async()=>{
  const storage=memoryStorage();
  await save(storage);
  await enqueuePendingOperation(storage,"b",{name:"Projetos",id:"p9",action:"upsert",data:{_id:"p9"}});
  const sent=[];
  const sync=synchronizer(storage,async op=>{
    sent.push(op.data.nome);
    if(op.data.nome==="Projeto de teste")await save(storage,{_id:"p1",nome:"Revisado"});
  });
  await Promise.all([sync("a"),sync("a")]);
  assert.deepEqual(sent,["Projeto de teste","Revisado"]);
  assert.equal(queue(storage).length,1);
  assert.equal(queue(storage)[0].ownerId,"b");
});

test("troca de conta interrompe novos envios",async()=>{
  const storage=memoryStorage();
  await save(storage);
  await save(storage,{_id:"p2",nome:"Teste 2"});
  let owner="a";
  const sent=[];
  await synchronizer(storage,async op=>{sent.push(op.id);owner="b";},{currentOwner:()=>owner})("a");
  assert.deepEqual(sent,["p1"]);
  assert.equal(queue(storage)[0].id,"p2");
});

test("módulos cadastrados estão presentes no esquema inicial e na migração",()=>{
  const main=readFileSync(new URL("../src/main.js",import.meta.url),"utf8");
  const formSection=main.split("const CAMPOS = {")[1].split("\n};")[0];
  const declared=[...formSection.matchAll(/^  "([^"]+)":/gm)].map(m=>m[1]);
  for(const module of [...declared,"Documentos","Engenharia Inteligente","Engenharia de Fragmentação"]) assert.ok(OPERATIONAL_MODULES.includes(module),module);
  for(const filename of ["operational-records.sql","operational-records-module-compatibility.sql"]){
    const sql=readFileSync(new URL("../supabase/"+filename,import.meta.url),"utf8");
    for(const module of OPERATIONAL_MODULES)assert.ok(sql.includes("'"+module+"'"),filename+": "+module);
  }
});
