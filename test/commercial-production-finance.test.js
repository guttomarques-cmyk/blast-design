import test from 'node:test';
import assert from 'node:assert/strict';
import {commercialOrderQuote,checkoutPayload,hostedCheckout,nextCoverageDate,evaluateSubscription,verifyProductionSubscription,PRODUCTION_API} from '../functions/_lib/commercial-production-finance.js';
const order={id:'11111111-1111-4111-8111-111111111111',ownerId:'22222222-2222-4222-8222-222222222222',checkoutId:'33333333-3333-4333-8333-333333333333',planId:'profissional',period:'monthly',amountCents:19990,firstDueDate:'2026-12-29'};
const sub={id:'sub_test',customer:'cus_test',value:199.90,cycle:'MONTHLY',status:'ACTIVE',deleted:false};
const first={id:'pay_first',subscription:sub.id,customer:sub.customer,checkoutSession:order.checkoutId,dueDate:order.firstDueDate,value:199.90,status:'CONFIRMED',deleted:false};
const date=v=>new Date(v+'T12:00:00-03:00');
const evaluate=(s=sub,p=[first],n=date('2026-12-30'),o=order)=>evaluateSubscription(o,s,p,n);
const state=(s,p,n,o)=>evaluate(s,p,n,o).state;
test('server derives all six prices and recurrence cycles',()=>{
 for(const [p,m,a] of [['profissional',19990,203898],['empresarial',79990,815898],['corporativo',249990,2549898]]){
  assert.deepEqual([commercialOrderQuote(p,'monthly').totalCents,commercialOrderQuote(p,'annual').totalCents],[m,a]);
 }
 assert.throws(()=>commercialOrderQuote('free','annual')); assert.throws(()=>commercialOrderQuote('profissional','weekly'));
});
test('checkout payload is fixed to real catalog price and origin; no card data or client-chosen callback',()=>{
 const p=checkoutPayload(order,date('2026-12-29'));
 assert.equal(p.externalReference,'bd-prod-'+order.id);assert.equal(p.items[0].value,199.9);assert.equal(p.subscription.cycle,'MONTHLY');assert.deepEqual(p.billingTypes,['CREDIT_CARD']);
 for(const url of Object.values(p.callback))assert.equal(new URL(url).origin,'https://blast-design-br.pages.dev');
 assert.throws(()=>checkoutPayload({...order,amountCents:1},date('2026-12-29')));assert.throws(()=>checkoutPayload(order,date('2026-12-30')));
 const annual={...order,period:'annual',amountCents:203898};assert.equal(checkoutPayload(annual,date('2026-12-29')).subscription.cycle,'YEARLY');
});
test('hosted link never redirects to provider-injected destinations and rejects missing identity',()=>{
 const r={id:order.checkoutId,status:'ACTIVE',externalReference:'bd-prod-'+order.id,link:'https://evil.example/'};
 assert.equal(hostedCheckout(order,r).url,'https://asaas.com/checkoutSession/show?id='+order.checkoutId);
 assert.throws(()=>hostedCheckout(order,{...r,externalReference:'foreign'}));assert.throws(()=>hostedCheckout(order,{...r,status:'PAID'}));
});
test('end of month and leap year coverage are calendar-based',()=>{
 assert.equal(nextCoverageDate('2027-01-31','monthly'),'2027-02-28');assert.equal(nextCoverageDate('2028-01-31','monthly'),'2028-02-29');assert.equal(nextCoverageDate('2028-02-29','annual'),'2029-02-28');assert.throws(()=>nextCoverageDate('2027-02-29','monthly'));
});
test('verified payment is a candidate, never a grant',()=>{
 const r=evaluate();assert.equal(r.state,'verified_candidate');assert.equal(r.coverageUntil,'2027-01-29');assert.equal(r.accessGranted,false);assert.equal(r.paymentId,first.id);
});
test('renewals require the same bound subscription and current verified cycle',()=>{
 const renewal={...first,id:'pay_second',checkoutSession:null,dueDate:'2027-01-29',status:'RECEIVED'};
 assert.equal(state(sub,[first,renewal],date('2027-01-30')),'verified_candidate');
 assert.equal(evaluate(sub,[first,renewal],date('2027-01-30')).coverageUntil,'2027-02-28');
 assert.equal(state(sub,[first],date('2027-01-30')),'past_due');
 assert.equal(state(sub,[first,renewal],date('2026-12-29')),'verified_candidate');
 assert.equal(state(sub,[first,renewal],date('2027-01-30'),{...order,subscriptionId:'sub_other'}),'review_required');
});
test('cancellation, delinquency, refunds, cash, pending and risk do not authorize access',()=>{
 assert.equal(state({...sub,status:'INACTIVE'}),'canceled');
 for(const status of ['OVERDUE','REFUNDED','REFUND_REQUESTED','REFUND_IN_PROGRESS','CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE','RECEIVED_IN_CASH','PENDING','AWAITING_RISK_ANALYSIS']){
  const r=evaluate(sub,[{...first,status}]);assert.notEqual(r.state,'verified_candidate',status);assert.equal(r.accessGranted,false);
 }
 assert.equal(state(sub,[{...first,deleted:true}]),'refunded');
 assert.equal(state(sub,[first],date('2026-12-28')),'pending');
});
test('rejects cross-customer, cross-checkout, discounted/mismatched price, forged binding, duplicates',()=>{
 for(const p of [{...first,customer:'cus_foreign'},{...first,checkoutSession:null},{...first,checkoutSession:order.id},{...first,value:1},{...first,subscription:'sub_other'},{...first,dueDate:'2026-12-28'},{...first,status:'invented'}])assert.equal(state(sub,[p]),'review_required');
 assert.equal(state(sub,[first,{...first,id:'pay_duplicate'}]),'review_required');
 assert.equal(state({...sub,cycle:'YEARLY'}),'review_required');assert.equal(state({...sub,value:1}),'review_required');
 assert.equal(state(sub,[first],date('2026-12-30'),{...order,customerId:'cus_other'}),'review_required');
});
test('annual coverage and renewal preserve full-year price',()=>{
 const annual={...order,period:'annual',amountCents:203898},s={...sub,value:2038.98,cycle:'YEARLY'},p={...first,value:2038.98};
 assert.equal(evaluate(s,[p],date('2027-10-01'),annual).coverageUntil,'2027-12-29');
});
test('provider preflight only performs fixed-host GETs, rejects sandbox keys and incomplete pages',async()=>{
 const calls=[];const fake=async(url,init)=>{calls.push([url,init.method]);return Response.json(url.includes('?')?{object:'list',hasMore:false,totalCount:1,data:[first]}:sub);};
 assert.equal((await verifyProductionSubscription(order,sub.id,'$aact_prod_fixture',fake,date('2026-12-30'))).state,'verified_candidate');
 assert.deepEqual(calls.map(c=>c[1]),['GET','GET']);assert.ok(calls.every(c=>c[0].startsWith(PRODUCTION_API+'/subscriptions/')));
 calls.length=0;assert.equal((await verifyProductionSubscription(order,sub.id,'$aact_hmlg_fixture',fake)).state,'review_required');assert.equal(calls.length,0);
 const bad=async(url)=>Response.json(url.includes('?')?{object:'list',hasMore:false,totalCount:2,data:[first]}:sub);
 assert.equal((await verifyProductionSubscription(order,sub.id,'$aact_prod_fixture',bad)).reason,'incomplete_list');
});
test('provider rejects HTTP error, mismatched subscription, partial page and duplicate events',async()=>{
 for(const fake of [async()=>new Response('',{status:401}),async()=>Response.json({...sub,id:'sub_foreign'}),async(url)=>Response.json(url.includes('?')?{object:'list',hasMore:true,totalCount:1000,data:[first]}:sub)]){
  assert.equal((await verifyProductionSubscription(order,sub.id,'$aact_prod_fixture',fake)).state,'review_required');
 }
});
