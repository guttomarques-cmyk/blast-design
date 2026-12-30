import test from 'node:test';
import assert from 'node:assert/strict';
import {productionCheckout,onRequest} from '../functions/api/comercial/checkout-producao.js';
const ORIGIN='https://blast-design-br.pages.dev';
const env={BD_COMMERCIAL_PRODUCTION_CHECKOUT_ENABLED:'1',BD_COMMERCIAL_PRODUCTION_DB_SECRET:'sb_secret_fixture',BD_ASAAS_PRODUCTION_CHECKOUT_KEY:'$aact_prod_fixture_write',BD_ASAAS_PRODUCTION_READ_KEY:'$aact_prod_fixture_read',BD_COMMERCIAL_TERMS_VERSION:'fixture-v1'};
const owner='11111111-1111-4111-8111-111111111111',id='22222222-2222-4222-8222-222222222222',checkoutId='33333333-3333-4333-8333-333333333333';
const data={id,planId:'profissional',period:'monthly',termsVersion:'fixture-v1',accepted:true};
const now=new Date('2026-12-29T12:00:00-03:00');
const order={id,ownerId:owner,planId:data.planId,period:data.period,amountCents:19990,firstDueDate:'2026-12-29',createdAt:now.toISOString(),state:'creating',checkoutId:null};
function req({body=data,origin=ORIGIN,url=ORIGIN+'/api/comercial/checkout-producao',authorization='Bearer aaa.bbb.ccc'}={}){return new Request(url,{method:'POST',headers:{origin,authorization,'content-type':'application/json'},body:JSON.stringify(body)});}
function fixtures({reserve='reserved',row=order,provider='ok',actorId=owner,active={...row,termsVersion:'fixture-v1',terminalEvent:false,bound:false}}={}){
 const calls=[];const f=async(url,init)=>{
  calls.push({url,method:init.method,body:init.body?JSON.parse(init.body):null});
  if(url.endsWith('/auth/v1/user'))return Response.json({id:actorId,aud:'authenticated',email_confirmed_at:'2026-12-28',is_anonymous:false});
  if(url.endsWith('/bd_billing_reserve_order'))return Response.json(reserve);
  if(url.endsWith('/bd_billing_order_status'))return Response.json(row);
  if(url.endsWith('/bd_billing_current_order'))return Response.json(active);
  if(url.endsWith('/bd_billing_record_checkout'))return Response.json(JSON.parse(init.body).p_checkout?'ready':'unknown');
  if(url==='https://api.asaas.com/v3/checkouts'){
   if(provider==='timeout')throw Error('timeout');
   return Response.json({id:checkoutId,status:'ACTIVE',externalReference:provider==='wrong'?'other':'bd-prod-'+id});
  }
  throw Error('unexpected call');
 };return {calls,fetchImpl:f};
}
const run=(f,request=req(),e=env)=>productionCheckout({request,env:e,fetchImpl:f,now,pilotReady:true});
test('real handler is hard-disabled despite all flags and secrets',async()=>{
 assert.equal((await onRequest({request:req(),env})).status,404);
});
test('rejects cross origin and invalid consent, extra price, or reused read key before any network call',async()=>{
 const {calls,fetchImpl}=fixtures();
 for(const request of [req({origin:'https://evil.example'}),req({body:{...data,accepted:false}}),req({body:{...data,amountCents:1}}),req({body:{...data,termsVersion:'old'}})])assert.ok((await run(fetchImpl,request)).status>=400);
 assert.equal((await run(fetchImpl,req(),{...env,BD_ASAAS_PRODUCTION_CHECKOUT_KEY:env.BD_ASAAS_PRODUCTION_READ_KEY})).status,503);assert.equal(calls.length,0);
});
test('new reservation calls provider one time only, commits verified ID before returning link',async()=>{
 const {calls,fetchImpl}=fixtures();const r=await run(fetchImpl);assert.equal(r.status,200);assert.deepEqual(await r.json(),{status:'ready',accessGranted:false,checkoutUrl:'https://asaas.com/checkoutSession/show?id='+checkoutId});
 assert.deepEqual(calls.map(c=>c.url.split('/').at(-1)),['user','bd_billing_reserve_order','bd_billing_order_status','checkouts','bd_billing_record_checkout']);
 assert.equal(calls[3].body.items[0].value,199.9);assert.equal(calls[4].body.p_checkout,checkoutId);
});
test('existing ready order is returned without POST, uncertain and expired orders cannot retry',async()=>{
 for(const [row,status] of [[{...order,state:'ready',checkoutId},200],[{...order,state:'unknown'},409],[{...order,state:'ready',checkoutId,createdAt:'2026-12-28T00:00:00Z'},409]]){
  const {calls,fetchImpl}=fixtures({reserve:'existing',row});assert.equal((await run(fetchImpl)).status,status);assert.equal(calls.some(c=>c.url.includes('api.asaas.com')),false);
 }
});
test('provider timeout or mismatch holds reservation as unknown without retry',async()=>{
 for(const provider of ['timeout','wrong']){const {calls,fetchImpl}=fixtures({provider});const r=await run(fetchImpl);assert.equal(r.status,503);assert.equal(calls.filter(c=>c.url.includes('api.asaas.com')).length,1);assert.equal(calls.at(-1).body.p_checkout,null);}
});
test('existing order owned by a different actor and duplicate open reservation fail closed',async()=>{
 for(const opts of [{row:{...order,ownerId:checkoutId}},{reserve:'open_order'}]){const {calls,fetchImpl}=fixtures(opts);assert.ok((await run(fetchImpl)).status>=400);assert.equal(calls.some(c=>c.url.includes('api.asaas.com')),false);}
});

const activeRequest=(authorization='Bearer aaa.bbb.ccc')=>new Request(ORIGIN+'/api/comercial/checkout-producao?order=active',{headers:{authorization}});
test('recover existing checkout from new browser, without any provider call or new reservation',async()=>{
 const {calls,fetchImpl}=fixtures({row:{...order,state:'ready',checkoutId}});
 const result=await run(fetchImpl,activeRequest());assert.equal(result.status,200);
 assert.deepEqual(await result.json(),{status:'ready',accessGranted:false,planId:'profissional',period:'monthly',amountCents:19990,checkoutUrl:'https://asaas.com/checkoutSession/show?id='+checkoutId});
 assert.deepEqual(calls.map(c=>c.url.split('/').at(-1)),['user','bd_billing_current_order']);
 assert.deepEqual(calls[1].body,{p_owner:owner});
});
test('uncertain, expired, bound, terminal and old terms orders never return checkout link',async()=>{
 const ready={...order,state:'ready',checkoutId,termsVersion:'fixture-v1',terminalEvent:false,bound:false};
 for(const active of [{...ready,state:'unknown',checkoutId:null},{...ready,createdAt:'2026-12-28T00:00:00Z'},{...ready,bound:true},{...ready,terminalEvent:true},{...ready,termsVersion:'obsolete'}]){
  const {calls,fetchImpl}=fixtures({active});const r=await run(fetchImpl,activeRequest());assert.equal(r.status,200);const b=await r.json();assert.equal(b.status,'order_in_review');assert.equal(b.checkoutUrl,undefined);assert.equal(calls.length,2);
 }
});
test('status is owner-scoped, fail-closed and requires authentication',async()=>{
 const f=fixtures({active:null});assert.deepEqual(await (await run(f.fetchImpl,activeRequest())).json(),{status:'none',accessGranted:false});
 const foreign=fixtures({active:{...order,ownerId:checkoutId}});assert.equal((await run(foreign.fetchImpl,activeRequest())).status,503);
 const auth=fixtures();assert.equal((await run(auth.fetchImpl,activeRequest('invalid'))).status,401);assert.equal(auth.calls.length,0);
});
