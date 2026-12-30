import test from 'node:test';import assert from 'node:assert/strict';
import {validHostedCheckout,contractingAvailability,purchaseIntent,requestHostedCheckout,currentContractOrder,contractAccessStatus} from '../src/commercial-contracting.js';
const id='11111111-1111-4111-8111-111111111111',owner='22222222-2222-4222-8222-222222222222';
const url='https://asaas.com/checkoutSession/show?id='+id;
const valid={status:'available',accessGranted:false,termsVersion:'fixture-v1',termsUrl:'https://blast-design-br.pages.dev/termos-comerciais'};
test('availability defaults closed and validates official terms location',async()=>{
 assert.equal(await contractingAvailability(async()=>new Response('',{status:404})),null);
 assert.equal(await contractingAvailability(async()=>Response.json({...valid,termsUrl:'https://evil.example'})),null);
 assert.deepEqual(await contractingAvailability(async()=>Response.json(valid)),{termsVersion:valid.termsVersion,termsUrl:valid.termsUrl});
});
test('only exact hosted Asaas URL is accepted',()=>{assert.equal(validHostedCheckout(url),true);for(const bad of [url+'&extra=1',url+'#hash',url.replace('asaas.com','asaas.com.evil.example'),url.replace('https','http'),'javascript:alert(1)'])assert.equal(validHostedCheckout(bad),false);});
test('repeat submissions keep same order id and refuse silent change of plan/period',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};const input={planId:'profissional',period:'monthly',termsVersion:'fixture-v1',owner,storage,idFactory:()=>id};
 const a=purchaseIntent(input),b=purchaseIntent({...input,idFactory:()=>{throw Error('must reuse')}});assert.deepEqual(a,b);assert.equal(a.id,id);assert.throws(()=>purchaseIntent({...input,period:'annual'}),/open_order/);
});
test('checkout request sends intent and session only, rejects redirect injection and uncertain order',async()=>{
 const intent={id,planId:'profissional',period:'monthly',termsVersion:'fixture-v1',accepted:true};let request;
 assert.equal(await requestHostedCheckout({intent,token:'fixture',fetchImpl:async(path,init)=>{request={path,init};return Response.json({status:'ready',accessGranted:false,checkoutUrl:url});}}),url);
 assert.equal(request.path,'/api/comercial/checkout-producao');assert.deepEqual(JSON.parse(request.init.body),intent);
 for(const body of [{status:'ready',accessGranted:false,checkoutUrl:'https://evil.example'},{status:'order_in_review',accessGranted:false},{status:'ready',accessGranted:true,checkoutUrl:url}])await assert.rejects(requestHostedCheckout({intent,token:'fixture',fetchImpl:async()=>Response.json(body)}));
});

test('authoritative current order status accepts only matching prices and verified hosted link',async()=>{
 const ready={status:'ready',accessGranted:false,planId:'profissional',period:'monthly',amountCents:19990,checkoutUrl:url};
 assert.equal((await currentContractOrder({token:'fixture',fetchImpl:async()=>Response.json(ready)})).checkoutUrl,url);
 for(const data of [{...ready,amountCents:1},{...ready,checkoutUrl:'https://evil.example'},{...ready,accessGranted:true}])
  await assert.rejects(currentContractOrder({token:'fixture',fetchImpl:async()=>Response.json(data)}));
 assert.deepEqual(await currentContractOrder({token:'fixture',fetchImpl:async()=>Response.json({status:'none',accessGranted:false})}),{status:'none'});
});

test("account display uses only authenticated server membership and blocks another purchase when linked",()=>{
 const member={accountId:id,planId:"empresarial",role:"owner",billingState:"verified"};
 const reply={status:"account_only",operationalAccessGranted:false,memberships:[member]};
 assert.deepEqual(contractAccessStatus(reply),{status:"active",planId:"empresarial"});
 assert.deepEqual(contractAccessStatus({...reply,memberships:[{...member,billingState:"past_due"}]}),{status:"account_blocked"});
 assert.deepEqual(contractAccessStatus({status:"not_enrolled",operationalAccessGranted:false,memberships:[]}),{status:"none"});
 assert.deepEqual(contractAccessStatus({status:"existing_profile",operationalAccessGranted:false,memberships:[]}),{status:"existing_profile"});
 assert.throws(()=>contractAccessStatus({...reply,operationalAccessGranted:true}));
 assert.throws(()=>contractAccessStatus({...reply,memberships:[]}));
 assert.throws(()=>contractAccessStatus({...reply,memberships:[{...member,accountId:"wrong"}]}));
});
