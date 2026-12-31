import {quotePlan} from './commercial-plans.js';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const API='/api/comercial/checkout-producao';
const OFFICIAL='https://blast-design-br.pages.dev';
export function validHostedCheckout(raw){
 try{const u=new URL(raw);return u.origin==='https://asaas.com'&&!u.username&&!u.password&&!u.hash&&u.pathname==='/checkoutSession/show'&&UUID.test(u.searchParams.get('id')||'')&&[...u.searchParams].length===1;}catch{return false;}
}
export async function contractingAvailability(fetchImpl=fetch){
 try{const r=await fetchImpl(API,{method:'GET',cache:'no-store',credentials:'same-origin',redirect:'error'});if(!r.ok)return null;const a=await r.json();
 if(a.status!=='available'||a.accessGranted!==false||!/^[A-Za-z0-9._-]{1,80}$/.test(a.termsVersion||'')||a.termsUrl!==OFFICIAL+'/termos-comerciais')return null;
 return {termsVersion:a.termsVersion,termsUrl:a.termsUrl};}catch{return null;}
}
export function purchaseIntent({planId,period,owner,termsVersion,storage,idFactory=()=>crypto.randomUUID()}){
 quotePlan(planId,period);if(!UUID.test(owner||'')||!/^[A-Za-z0-9._-]{1,80}$/.test(termsVersion||''))throw Error('invalid');
 const key='bd:contract:intent:'+owner;let id;
 // Keep the same reservation ID on refresh or repeated click. A different plan
 // while an order is pending is never silently substituted or sent as a sale.
 try{const last=JSON.parse(storage.getItem(key)||'null');if(last&&UUID.test(last.id||'')){
  if(last.planId!==planId||last.period!==period||last.termsVersion!==termsVersion)throw Error('open_order');id=last.id;}
 }catch(e){if(e.message==='open_order')throw e;}
 if(!id){id=idFactory();if(!UUID.test(id))throw Error('invalid');storage.setItem(key,JSON.stringify({id,planId,period,termsVersion}));}
 return {id,planId,period,termsVersion,accepted:true};
}
export async function requestHostedCheckout({intent,token,fetchImpl=fetch}){
 if(!token||!intent||intent.accepted!==true)throw Error('invalid');
 const r=await fetchImpl(API,{method:'POST',redirect:'error',cache:'no-store',credentials:'same-origin',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(intent)});
 const data=await r.json();if(!r.ok||data.status!=='ready'||data.accessGranted!==false||!validHostedCheckout(data.checkoutUrl))throw Error(data.status==='open_order'||data.status==='order_in_review'?'open_order':'unavailable');
 return data.checkoutUrl;
}

export async function currentContractOrder({token,fetchImpl=fetch}){
 if(!token)throw Error('unavailable');
 const r=await fetchImpl(API+'?order=active',{method:'GET',redirect:'error',cache:'no-store',credentials:'same-origin',headers:{authorization:'Bearer '+token}});
 const a=await r.json();
 if(!r.ok||a.accessGranted!==false)throw Error('unavailable');
 if(a.status==='none')return {status:'none'};
 if(!['ready','order_in_review'].includes(a.status)||quotePlan(a.planId,a.period).totalCents!==a.amountCents)throw Error('unavailable');
 if(a.status==='ready'&&!validHostedCheckout(a.checkoutUrl))throw Error('unavailable');
 return {status:a.status,planId:a.planId,period:a.period,amountCents:a.amountCents,...(a.status==='ready'?{checkoutUrl:a.checkoutUrl}:{})};
}

// Read only the server's current authorization; checkout redirects never grant access.
export function contractAccessStatus(data){
 if(!data||data.operationalAccessGranted!==false||!Array.isArray(data.memberships))throw Error("unavailable");
 if(data.status==="existing_profile"&&data.memberships.length===0)return {status:"existing_profile"};
 if(data.status==="not_enrolled"&&data.memberships.length===0)return {status:"none"};
 if(data.status!=="account_only")throw Error("unavailable");
 if(!data.memberships.length)throw Error("unavailable");
 const entries=data.memberships.map(m=>{
  if(!m||!UUID.test(m.accountId||"")||!["profissional","empresarial","corporativo"].includes(m.planId)||!["owner","manager","member","viewer","portal"].includes(m.role)||!["verified","pending","past_due","canceled","refunded","suspended","review_required"].includes(m.billingState))throw Error("unavailable");
  return m;
 });
 const active=entries.find(m=>m.billingState==="verified");
 return active?{status:"active",planId:active.planId}:{status:"account_blocked"};
}
