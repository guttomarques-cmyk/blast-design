import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileProduction,onRequest} from '../functions/api/comercial/reconciliar-producao.js';
const env={BD_COMMERCIAL_PRODUCTION_RECONCILIATION_ENABLED:'1',BD_COMMERCIAL_PRODUCTION_DB_SECRET:'sb_secret_fixture',BD_ASAAS_PRODUCTION_READ_KEY:'$aact_prod_fixture_read',BD_COMMERCIAL_PRODUCTION_RECONCILE_TOKEN:'b'.repeat(48)};
const now=new Date('2026-12-30T12:00:00-03:00');
const order={id:'11111111-1111-4111-8111-111111111111',ownerId:'22222222-2222-4222-8222-222222222222',checkoutId:'33333333-3333-4333-8333-333333333333',planId:'profissional',period:'monthly',amountCents:19990,firstDueDate:'2026-12-29',state:'ready'};
const sub={id:'sub_test',customer:'cus_test',value:199.90,cycle:'MONTHLY',status:'ACTIVE',deleted:false};
const pay={id:'pay_first',subscription:sub.id,customer:sub.customer,checkoutSession:order.checkoutId,dueDate:order.firstDueDate,value:199.90,status:'CONFIRMED',deleted:false};
const job={id:'evt_fixture',kind:'payment',resourceId:pay.id,event:'PAYMENT_CONFIRMED',leaseId:'44444444-4444-4444-8444-444444444444'};
const req=(token=env.BD_COMMERCIAL_PRODUCTION_RECONCILE_TOKEN)=>new Request('https://blast-design-br.pages.dev/api/comercial/reconciliar-producao',{method:'POST',headers:{authorization:'Bearer '+token}});
function fixture({j=job,p=pay,s=sub,existing=false,foreign=false,error=false}={}){
 const calls=[];const f=async(url,init)=>{
  const body=init.body?JSON.parse(init.body):null;calls.push({url,method:init.method,body});
  if(url.endsWith('bd_billing_enqueue_refresh'))return Response.json(0);
  if(url.endsWith('bd_billing_claim_events'))return Response.json([j]);
  if(url.endsWith('bd_billing_lookup_order'))return Response.json(body.p_subscription?(existing?{...order,subscriptionId:sub.id,customerId:sub.customer,paymentId:pay.id}:null):(foreign?{...order,checkoutId:order.id}:order));
  if(url.endsWith('bd_billing_apply_snapshot'))return Response.json(body.p_activate?'applied':'recorded');
  if(url.endsWith('bd_billing_finish_event'))return Response.json('finished');
  if(error&&url.includes('api.asaas.com'))return new Response('',{status:503});
  if(url.includes('/payments?'))return Response.json({object:'list',totalCount:1,hasMore:false,data:[p]});
  if(url.includes('/subscriptions/'))return Response.json(s);
  if(url.endsWith('/payments/'+pay.id))return Response.json(p);
  throw Error('unexpected call');
 };return {calls,f};
}
const run=(f,request=req())=>reconcileProduction({request,env,fetchImpl:f,pilotReady:true,clock:()=>now});
test('worker cannot run in live route; rejects incorrect secret',async()=>{
 assert.equal((await onRequest({request:req(),env})).status,404);
 const {calls,f}=fixture();assert.equal((await run(f,req('wrong'))).status,403);assert.equal(calls.length,0);
});
test('payment event re-reads provider, binds only matching order and records without provisioning',async()=>{
 const {calls,f}=fixture();const r=await run(f);assert.equal((await r.json()).recorded,1);
 const apply=calls.find(c=>c.url.endsWith('bd_billing_apply_snapshot'));assert.equal(apply.body.p_activate,false);assert.equal(apply.body.p_state,'verified_candidate');assert.equal(apply.body.p_order,order.id);
 assert.ok(calls.filter(c=>c.url.includes('api.asaas.com')).every(c=>c.method==='GET'));
});
test('checkout event alone is informational and cross-checkout mismatch does not bind',async()=>{
 for(const opts of [{j:{...job,kind:'checkout',resourceId:order.checkoutId,event:'CHECKOUT_PAID'}},{foreign:true}]){
  const {calls,f}=fixture(opts);await run(f);assert.equal(calls.some(c=>c.url.endsWith('bd_billing_apply_snapshot')),false);
 }
});
test('subscription cancellation and renewal on existing binding are recorded without activation',async()=>{
 const {calls,f}=fixture({j:{...job,kind:'subscription',resourceId:sub.id,event:'SUBSCRIPTION_DELETED'},existing:true,s:{...sub,status:'INACTIVE'}});await run(f);
 const apply=calls.find(c=>c.url.endsWith('bd_billing_apply_snapshot'));assert.equal(apply.body.p_state,'canceled');assert.equal(apply.body.p_coverage,null);assert.equal(apply.body.p_activate,false);
});
test('provider failure retries event and does not mutate billing rights',async()=>{
 const {calls,f}=fixture({error:true});const r=await run(f);assert.equal((await r.json()).retry,1);assert.equal(calls.some(c=>c.url.endsWith('bd_billing_apply_snapshot')),false);assert.equal(calls.at(-1).body.p_disposition,'retry');
});

test("explicit synthetic activation requires both gates and an authenticated verified payment",async()=>{
 const activationEnv={...env,BD_COMMERCIAL_PRODUCTION_ACTIVATION_ENABLED:"1"};
 for(const [settings,expected] of [[{env:activationEnv,activationReady:false},false],[{env,activationReady:true},false],[{env:activationEnv,activationReady:true},true]]){
  const {calls,f}=fixture(); const r=await reconcileProduction({request:req(),fetchImpl:f,pilotReady:true,clock:()=>now,...settings});
  const body=await r.json(),apply=calls.find(c=>c.url.endsWith("bd_billing_apply_snapshot"));
  assert.equal(apply.body.p_activate,expected);
  assert.equal(apply.body.p_state,"verified_candidate");
  assert.equal(body.applied,expected?1:0);
 }
 assert.equal((await onRequest({request:req(),env:activationEnv})).status,404);
});
test("activation mode cannot use return URL, an unpaid event or a mismatched provider order to enroll",async()=>{
 const activationEnv={...env,BD_COMMERCIAL_PRODUCTION_ACTIVATION_ENABLED:"1"};
 for(const opts of [{j:{...job,kind:"checkout",resourceId:order.checkoutId,event:"CHECKOUT_PAID"}},{p:{...pay,status:"PENDING"}},{foreign:true},{error:true}]){
  const {calls,f}=fixture(opts);
  await reconcileProduction({request:req(),env:activationEnv,fetchImpl:f,pilotReady:true,activationReady:true,clock:()=>now});
  assert.equal(calls.some(c=>c.url.endsWith("bd_billing_apply_snapshot")),false);
 }
});
test("activation mode blocks a previously enrolled owner on verified cancellation",async()=>{
 const {calls,f}=fixture({j:{...job,kind:"subscription",resourceId:sub.id,event:"SUBSCRIPTION_DELETED"},existing:true,s:{...sub,status:"INACTIVE"}});
 const r=await reconcileProduction({request:req(),env:{...env,BD_COMMERCIAL_PRODUCTION_ACTIVATION_ENABLED:"1"},fetchImpl:f,pilotReady:true,activationReady:true,clock:()=>now});
 assert.equal((await r.json()).applied,1);
 const apply=calls.find(c=>c.url.endsWith("bd_billing_apply_snapshot"));
 assert.equal(apply.body.p_activate,true);
 assert.equal(apply.body.p_state,"canceled");assert.equal(apply.body.p_coverage,null);
});
