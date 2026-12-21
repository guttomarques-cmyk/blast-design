import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bindDemoInviteCreate } from "../src/demo-invite-create.js";

function fixture({duration="15",requestInvite,timeoutMs=100}={}) {
  const form=new EventTarget(), button=new EventTarget();
  form.elements={namedItem:name=>name==="duration"?{value:duration}:null};
  button.disabled=false;
  button.setAttribute=()=>{};
  button.removeAttribute=()=>{};
  const events=[],requests=[];
  let complete;
  const finished=new Promise(resolve=>{complete=resolve;});
  const create=bindDemoInviteCreate({
    form,button,timeoutMs,
    requestInvite: (minutes,signal)=>{
      requests.push({minutes,signal});
      return requestInvite?.(minutes,signal)??Promise.resolve({data:{token:"a".repeat(64)},error:null});
    },
    onPending:()=>events.push("pending"),
    onSuccess:(data,minutes)=>{events.push({data,minutes});complete();},
    onFailure:error=>{events.push({error});complete();}
  });
  return {form,button,events,requests,finished,create};
}
const freshEvent=type=>new Event(type,{cancelable:true});
test("integração usa botão direto e chama RPC",()=>{
  const source=readFileSync(new URL("../src/demo.js",import.meta.url),"utf8");
  assert.match(source,/<button id="bd-demo-generate"[^>]*type="button"/);
  assert.match(source,/bindDemoInviteCreate\(\{/);
  assert.match(source,/supabase\.rpc\("bd_create_demo_invite",\{p_duration_minutes:duration\}\)\.abortSignal\(signal\)/);
});
test("clique gera convite e mostra confirmação nas três durações",async()=>{
  for(const duration of ["10","15","30"]){
    const f=fixture({duration});
    const event=freshEvent("click");
    f.button.dispatchEvent(event);
    assert.equal(event.defaultPrevented,true);
    assert.equal(f.events[0],"pending");
    await f.finished;
    assert.equal(f.requests.length,1);
    assert.equal(f.requests[0].minutes,Number(duration));
    assert.equal(f.events[1].minutes,Number(duration));
    assert.equal(f.button.disabled,false);
  }
});
test("envio pelo teclado também funciona",async()=>{
  const f=fixture(); f.form.dispatchEvent(freshEvent("submit"));
  await f.finished; assert.equal(f.requests.length,1);
});
test("cliques durante a mesma solicitação não duplicam convite",async()=>{
  let resolve; const rpc=new Promise(r=>resolve=r);
  const f=fixture({requestInvite:()=>rpc});
  f.button.dispatchEvent(freshEvent("click")); f.form.dispatchEvent(freshEvent("submit")); f.button.dispatchEvent(freshEvent("click"));
  assert.equal(f.button.disabled,true);
  resolve({data:{token:"b".repeat(64)}}); await f.finished;
  assert.equal(f.requests.length,1); assert.equal(f.button.disabled,false);
});
test("erro de permissão é exibido; botão volta a funcionar",async()=>{
  const f=fixture({requestInvite:async()=>({error:{code:"42501"}})});
  await f.create(freshEvent("click"));
  assert.equal(f.events[1].error.code,"42501"); assert.equal(f.button.disabled,false);
});
test("erro de rede não deixa o botão travado",async()=>{
  const f=fixture({requestInvite:async()=>{throw new Error("network");}});
  await f.create(freshEvent("click"));
  assert.equal(f.events[1].error.message,"network"); assert.equal(f.button.disabled,false);
});
test("timeout informa falha sem repetir solicitação",async()=>{
  const f=fixture({timeoutMs:10,requestInvite:()=>new Promise(()=>{})});
  await f.create(freshEvent("click"));
  assert.equal(f.events[1].error.code,"demo_timeout");assert.equal(f.requests[0].signal.aborted,true);assert.equal(f.requests.length,1);assert.equal(f.button.disabled,false);
});
test("resposta sem token válido não produz link",async()=>{
  const f=fixture({requestInvite:async()=>({data:{token:"inválido"}})});
  await f.create(freshEvent("click"));assert.equal(f.events[1].error.code,"invalid_response");assert.equal(f.button.disabled,false);
});
test("duração inválida não envia solicitação",async()=>{
  const f=fixture({duration:"60"});await f.create(freshEvent("click"));assert.equal(f.events[0].error.code,"invalid_duration");assert.equal(f.requests.length,0);
});
