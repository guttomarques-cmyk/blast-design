import test from 'node:test';
import assert from 'node:assert/strict';
import {receiveProductionWebhook,eventPointer} from '../functions/api/comercial/webhook-producao.js';
const env={BD_COMMERCIAL_PRODUCTION_RECEIPT_ENABLED:'1',BD_ASAAS_PRODUCTION_WEBHOOK_TOKEN:'a'.repeat(48),BD_COMMERCIAL_PRODUCTION_DB_SECRET:'sb_secret_fixture'};
const body={id:'evt_fixture',event:'PAYMENT_RECEIVED',payment:{id:'pay_test',value:199.9,creditCard:{number:'test'},customer:'cus_fixture'}};
function req({url='https://blast-design-br.pages.dev/api/comercial/webhook-producao',token=env.BD_ASAAS_PRODUCTION_WEBHOOK_TOKEN,data=body,method='POST'}={}){return new Request(url,{method,headers:{'content-type':'application/json','asaas-access-token':token},...(method==='POST'?{body:JSON.stringify(data)}:{})});}
const deny=()=>{throw Error('must not fetch')};
test('disabled by default, rejects preview origin, wrong token, GET and shared Sandbox key',async()=>{
 for(const [request,e,code] of [[req(),{},404],[req({url:'https://preview.blast-design-br.pages.dev/api/comercial/webhook-producao'}),env,404],[req({token:'wrong'}),env,403],[req({method:'GET'}),env,405],[req(),{...env,BD_SANDBOX_LEDGER_SECRET:env.BD_COMMERCIAL_PRODUCTION_DB_SECRET},503]]){
  assert.equal((await receiveProductionWebhook({request,env:e,fetchImpl:deny})).status,code);
 }
});
test('only event pointer enters the official database; never data or financial grant',async()=>{
 let call;const fetchImpl=async(url,init)=>{call={url,init};return Response.json('received')};
 const response=await receiveProductionWebhook({request:req(),env,fetchImpl});assert.equal(response.status,200);assert.deepEqual(await response.json(),{status:'received',accessGranted:false});
 assert.match(call.url,/^https:\/\/biqsdwzdkxdyqkzvaalr\.supabase\.co\/rest\/v1\/rpc\/bd_billing_receive_event$/);
 assert.deepEqual(JSON.parse(call.init.body),{p_id:'evt_fixture',p_kind:'payment',p_resource:'pay_test',p_event:'PAYMENT_RECEIVED'});
});
test('event dedup accepts only durable receipt; conflict and provider failure fail closed',async()=>{
 for(const [result,status] of [['duplicate',200],['conflict',409],['invalid',503]])assert.equal((await receiveProductionWebhook({request:req(),env,fetchImpl:async()=>Response.json(result)})).status,status);
 assert.equal((await receiveProductionWebhook({request:req(),env,fetchImpl:async()=>new Response('',{status:500})})).status,503);
});
test('valid subscription and checkout pointers; rejects forged or oversized body',async()=>{
 assert.equal(eventPointer({id:'evt_1',event:'SUBSCRIPTION_CREATED',subscription:{id:'sub_test'}}).p_kind,'subscription');
 assert.equal(eventPointer({id:'evt_2',event:'CHECKOUT_PAID',checkout:{id:'33333333-3333-4333-8333-333333333333'}}).p_kind,'checkout');
 for(const data of [{...body,event:'UNKNOWN'},{...body,payment:{id:'../x'}},{...body,pad:'x'.repeat(70000)}])assert.equal((await receiveProductionWebhook({request:req({data}),env,fetchImpl:deny})).status,400);
});
