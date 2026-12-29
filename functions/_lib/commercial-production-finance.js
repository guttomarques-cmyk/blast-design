import { PLANS, quotePlan } from '../../src/commercial-plans.js';

// Production-only financial contract. Not a route: no real checkout can be
// invoked until the durable order/consent, provisioning and launch gates exist.
export const PRODUCTION_API = 'https://api.asaas.com/v3';
const APP = 'https://blast-design-br.pages.dev';
const HOSTED = 'https://asaas.com';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SUB = /^sub_[a-zA-Z0-9_-]{1,100}$/;
const PAY = /^pay_[a-zA-Z0-9_-]{1,100}$/;
const CUSTOMER = /^cus_[a-zA-Z0-9_-]{1,100}$/;
const PAID = new Set(['CONFIRMED','RECEIVED']);
const KNOWN = new Set(['PENDING','CONFIRMED','RECEIVED','OVERDUE','REFUNDED','RECEIVED_IN_CASH','REFUND_REQUESTED','REFUND_IN_PROGRESS','CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE','AWAITING_CHARGEBACK_REVERSAL','DUNNING_REQUESTED','DUNNING_RECEIVED','AWAITING_RISK_ANALYSIS','AUTHORIZED','DELETED','PARTIALLY_REFUNDED']);
const validDate = v => typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v;
const cents = v => typeof v==='number' && Number.isFinite(v) && v>0 && v<=1e8 && Math.abs(v*100-Math.round(v*100))<1e-5 ? Math.round(v*100) : null;
const billingDate = now => new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const cycleFor = period => period==='monthly'?'MONTHLY':'YEARLY';
export function commercialOrderQuote(planId, period) {
 const q=quotePlan(planId, period);
 return Object.freeze({...q,cycle:cycleFor(period)});
}
function validOrder(order) {
 if(!order || !UUID.test(order.id||'') || !UUID.test(order.ownerId||'') || !validDate(order.firstDueDate)) return false;
 try {return commercialOrderQuote(order.planId,order.period).totalCents===order.amountCents;} catch {return false;}
}
export function checkoutPayload(order, now=new Date()) {
 if(!validOrder(order) || !(now instanceof Date) || !Number.isFinite(now.valueOf()) || order.firstDueDate!==billingDate(now)) throw new Error('invalid_order');
 const plan=PLANS.find(p=>p.id===order.planId);
 const callback=status=>APP+'/contratacao?retorno='+status;
 return {billingTypes:['CREDIT_CARD'],chargeTypes:['RECURRENT'],minutesToExpire:30,
  externalReference:'bd-prod-'+order.id,
  callback:{successUrl:callback('retorno'),cancelUrl:callback('cancelado'),expiredUrl:callback('expirado')},
  items:[{name:'Blast 360 - '+plan.name,description:order.period==='monthly'?'Assinatura mensal':'Assinatura anual',quantity:1,value:order.amountCents/100}],
  subscription:{cycle:cycleFor(order.period),nextDueDate:order.firstDueDate}};
}
// Ignore any provider URL. Construct the official hosted checkout from the
// validated response ID; no arbitrary redirects are possible.
export function hostedCheckout(order, response) {
 if(!validOrder(order)||!UUID.test(response?.id||'')||response?.status!=='ACTIVE'||response?.externalReference!=='bd-prod-'+order.id) throw new Error('unverified_checkout');
 return {checkoutId:response.id,url:HOSTED+'/checkoutSession/show?id='+response.id};
}
export function nextCoverageDate(date,period) {
 if(!validDate(date)||!['monthly','annual'].includes(period)) throw new Error('invalid_date');
 const [y,m,d]=date.split('-').map(Number);
 const next=new Date(Date.UTC(y,m-1+(period==='monthly'?1:12),1));
 const max=new Date(Date.UTC(next.getUTCFullYear(),next.getUTCMonth()+1,0)).getUTCDate();
 next.setUTCDate(Math.min(d,max));
 return next.toISOString().slice(0,10);
}
const review = reason=>({state:'review_required',reason,coverageUntil:null,accessGranted:false});
const result = (state,coverageUntil=null)=>({state,coverageUntil,accessGranted:false});
// All arguments below are server-owned persisted order data or fresh authenticated
// provider GET results. The webhook and browser return URL are never evidence.
export function evaluateSubscription(order, subscription, payments, now=new Date()) {
 if(!validOrder(order)||!UUID.test(order.checkoutId||'')||!subscription||!SUB.test(subscription.id||'')||!CUSTOMER.test(subscription.customer||'')||!Array.isArray(payments)||!Number.isFinite(now.valueOf())) return review('invalid_binding');
 if(order.subscriptionId!=null && order.subscriptionId!==subscription.id) return review('subscription_mismatch');
 if(order.customerId!=null && order.customerId!==subscription.customer) return review('customer_mismatch');
 if(cents(subscription.value)!==order.amountCents||subscription.cycle!==cycleFor(order.period)) return review('quote_mismatch');
 const ids=new Set(),dates=new Set();let linked=0,first=null;
 for(const p of payments){
  if(!p||!PAY.test(p.id||'')||p.subscription!==subscription.id||p.customer!==subscription.customer||!validDate(p.dueDate)||cents(p.value)!==order.amountCents||!KNOWN.has(p.status)||typeof p.deleted!=='boolean'||ids.has(p.id)||dates.has(p.dueDate))return review('payment_mismatch');
  if(p.checkoutSession!=null&&p.checkoutSession!==order.checkoutId)return review('checkout_mismatch');
  if(p.checkoutSession===order.checkoutId){linked++; if(p.dueDate!==order.firstDueDate)return review('first_due_mismatch');first=p;}
  ids.add(p.id);dates.add(p.dueDate);
 }
 if(linked!==1||!first)return review('missing_checkout_link');
 if(subscription.deleted===true||['INACTIVE','EXPIRED'].includes(subscription.status))return result('canceled');
 if(subscription.status!=='ACTIVE')return review('unknown_subscription');
 const today=billingDate(now);
 // A confirmed future invoice may not start access early. Never extend an old
 // payment from today's date. Refunds and chargebacks remove that cycle's coverage.
 const current=payments.filter(p=>p.dueDate<=today&&today<nextCoverageDate(p.dueDate,order.period));
 if(current.length>1)return review('overlapping_cycles');
 if(!current.length)return payments.some(p=>p.dueDate<=today)?result('past_due'):result('pending');
 const p=current[0];
 if(p.deleted||['REFUNDED','PARTIALLY_REFUNDED','REFUND_REQUESTED','REFUND_IN_PROGRESS','CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE','AWAITING_CHARGEBACK_REVERSAL','DELETED'].includes(p.status))return result('refunded');
 if(!PAID.has(p.status))return result(p.status==='OVERDUE'?'past_due':'pending');
 return {...result('verified_candidate',nextCoverageDate(p.dueDate,order.period)),paymentId:p.id,subscriptionId:subscription.id,customerId:subscription.customer};
}

async function providerGet(key, path, fetchImpl) {
 if(typeof key!=='string'||!key.startsWith('$aact_prod_')) throw Error('production_key_required');
 const response=await fetchImpl(PRODUCTION_API+path,{method:'GET',redirect:'error',headers:{accept:'application/json',access_token:key,'User-Agent':'Blast-360-Billing-Readiness'},signal:AbortSignal.timeout(8000)});
 if(!response.ok){await response.body?.cancel().catch(()=>{});throw Error('provider_unavailable');}
 return response.json();
}
// This read-only preflight is intentionally not reachable via a public endpoint.
// Pagination is bounded and rejects inconsistent or incomplete datasets.
export async function verifyProductionSubscription(order, subscriptionId, key, fetchImpl=fetch, now=new Date()){
 if(!validOrder(order)||!UUID.test(order.checkoutId||'')||!SUB.test(subscriptionId||'')||(order.subscriptionId&&order.subscriptionId!==subscriptionId))return review('invalid_binding');
 try{
  const sub=await providerGet(key,'/subscriptions/'+subscriptionId,fetchImpl);
  if(sub?.id!==subscriptionId)return review('subscription_mismatch');
  const all=[];let expectedTotal=null;
  for(let page=0;page<10;page++){
   const query=new URLSearchParams({limit:'100',offset:String(page*100)});
   const rows=await providerGet(key,'/subscriptions/'+subscriptionId+'/payments?'+query,fetchImpl);
   if(rows?.object!=='list'||!Array.isArray(rows.data)||rows.data.length>100||typeof rows.hasMore!=='boolean'||!Number.isSafeInteger(rows.totalCount)||rows.totalCount<0||(expectedTotal!==null&&expectedTotal!==rows.totalCount))return review('inconsistent_list');
   expectedTotal=rows.totalCount;all.push(...rows.data);
   if(!rows.hasMore){if(all.length!==expectedTotal)return review('incomplete_list');return evaluateSubscription(order,sub,all,now);}
   if(rows.data.length!==100)return review('incomplete_list');
  }
  return review('pagination_limit');
 }catch{return review('provider_unavailable');}
}

export async function productionPaymentPointer(paymentId,key,fetchImpl=fetch){
 if(!PAY.test(paymentId||''))return null;
 const p=await providerGet(key,'/payments/'+paymentId,fetchImpl);
 if(p?.id!==paymentId||!SUB.test(p.subscription||'')||!CUSTOMER.test(p.customer||'')||(p.checkoutSession!=null&&!UUID.test(p.checkoutSession)))return null;
 return {paymentId:p.id,subscriptionId:p.subscription,customerId:p.customer,checkoutId:p.checkoutSession||null};
}
