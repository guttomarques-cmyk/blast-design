import test from "node:test";
import assert from "node:assert/strict";
import {beginPortalView,singlePortalAction} from "../src/portal-view-state.js";

test("resposta de tela anterior não é aceita após troca de sessão ou saída",()=>{
 const root={isConnected:true};
 const first=beginPortalView(root);assert.equal(first(),true);
 const second=beginPortalView(root);assert.equal(first(),false);assert.equal(second(),true);
 root.isConnected=false;assert.equal(second(),false);
});
test("envio duplo é bloqueado, sem perder o controle em caso de erro",async()=>{
 const control={disabled:false};let calls=0;let release;let errors=0;
 const action=singlePortalAction(control,async()=>{calls++;await new Promise(resolve=>release=resolve);throw Error("offline");},()=>errors++);
 const initial=action();assert.equal(control.disabled,true);
 await action();assert.equal(calls,1);
 release();await initial;
 assert.equal(control.disabled,false);assert.equal(errors,1);
});
test("falha da operação anterior não aparece na sessão nova",async()=>{
 const root={isConnected:true};const current=beginPortalView(root);
 const control={disabled:false};let release;let errors=0;let calls=0;
 const action=singlePortalAction(control,async()=>{calls++;await new Promise(resolve=>release=resolve);throw Error("offline");},()=>errors++,current);
 const pending=action();beginPortalView(root);release();await pending;await action();
 assert.equal(errors,0);assert.equal(calls,1);assert.equal(control.disabled,false);
});

test("alternar um painel bloqueia respostas de consultas anteriores",()=>{
 const panel={isConnected:true};const request=beginPortalView(panel);
 beginPortalView(panel);const reopened=beginPortalView(panel);
 assert.equal(request(),false);assert.equal(reopened(),true);
});
