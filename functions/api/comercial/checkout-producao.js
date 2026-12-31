import { checkoutPayload, commercialOrderQuote, hostedCheckout, PRODUCTION_API } from '../../_lib/commercial-production-finance.js';
const ORIGIN='https://blast-design-br.pages.dev';
const BASE='https://biqsdwzdkxdyqkzvaalr.supabase.co';
const PUBLIC_KEY='sb_publishable_PrnCqnN55xOs7cu6JeMeTA_qryYhcln';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const response=(status,code,extra={})=>new Response(JSON.stringify({status:code,accessGranted:false,...extra}),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
async function smallBody(request){
 const reader=request.body?.getReader();if(!reader)throw Error('body');let length=0;const parts=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>4096)throw Error('size');parts.push(value);}}
 finally{await reader.cancel().catch(()=>{});}
 const all=new Uint8Array(length);let offset=0;for(const p of parts){all.set(p,offset);offset+=p.length;}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(all));
}
async function actor(request,fetchImpl){
 const authorization=request.headers.get('authorization');if(typeof authorization!=='string'||authorization.length>8192||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(authorization))return null;
 const r=await fetchImpl(BASE+'/auth/v1/user',{method:'GET',redirect:'error',headers:{apikey:PUBLIC_KEY,authorization,accept:'application/json'},signal:AbortSignal.timeout(8000)});
 if(!r.ok){await r.body?.cancel().catch(()=>{});return null;}
 const u=await r.json();return UUID.test(u?.id||'')&&u.aud==='authenticated'&&u.is_anonymous!==true&&typeof u.email_confirmed_at==='string'?u.id:null;
}
async function rpc(key,name,body,fetchImpl){
 const r=await fetchImpl(BASE+'/rest/v1/rpc/'+name,{method:'POST',redirect:'error',headers:{apikey:key,accept:'application/json','content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
 if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error('db');}return r.json();
}
// Recover ONLY a persisted checkout owned by the authenticated actor. A lost
// browser reservation cannot authorize a second provider POST. Terminal events
// and financial bindings stop recovery even if the original 30 minute window
// has not elapsed; these events are not evidence of paid access.
function recoverOrder(order,owner,terms,now){
 if(order===null)return {status:'none'};
 if(!order||!UUID.test(order.id||'')||order.ownerId!==owner)return null;
 let quote;try{quote=commercialOrderQuote(order.planId,order.period);}catch{return null;}
 if(quote.totalCents!==order.amountCents)return null;
 const info={planId:quote.planId,period:quote.period,amountCents:quote.totalCents};
 const created=Date.parse(order.createdAt);
 if(order.state==='ready'&&order.termsVersion===terms&&order.terminalEvent===false&&order.bound===false&&UUID.test(order.checkoutId||'')&&Number.isFinite(created)&&now.valueOf()>=created&&now.valueOf()<created+30*60*1000)
  return {status:'ready',...info,checkoutUrl:'https://asaas.com/checkoutSession/show?id='+order.checkoutId};
 return {status:'order_in_review',...info};
}
// The production handler deliberately never supplies pilotReady=true. Changing
// an environment flag alone CANNOT activate sales before release review.
export async function productionCheckout({request,env={},fetchImpl=fetch,now=new Date(),pilotReady=false}){
 if(!pilotReady||env.BD_COMMERCIAL_PRODUCTION_CHECKOUT_ENABLED!=='1'||new URL(request.url).origin!==ORIGIN)return response(404,'disabled');
 const db=env.BD_COMMERCIAL_PRODUCTION_DB_SECRET?.trim(),key=env.BD_ASAAS_PRODUCTION_CHECKOUT_KEY?.trim(),terms=env.BD_COMMERCIAL_TERMS_VERSION?.trim();
 if(!/^sb_secret_[A-Za-z0-9_-]+$/.test(db||'')||!key?.startsWith('$aact_prod_')||key===env.BD_ASAAS_PRODUCTION_READ_KEY?.trim()||db===env.BD_SANDBOX_LEDGER_SECRET?.trim()||db===env.BD_SANDBOX_LIFECYCLE_DB_SECRET?.trim()||!/^[A-Za-z0-9._-]{1,80}$/.test(terms||''))return response(503,'unavailable');
 if(request.method==='GET'){
  const query=new URL(request.url).search;
  if(!query)return response(200,'available',{termsVersion:terms,termsUrl:ORIGIN+'/termos-comerciais'});
  if(query!=='?order=active')return response(400,'invalid');
  try{
   const owner=await actor(request,fetchImpl);if(!owner)return response(401,'unauthorized');
   const row=await rpc(db,'bd_billing_current_order',{p_owner:owner},fetchImpl);
   const result=recoverOrder(row,owner,terms,now);if(!result)return response(503,'order_unconfirmed');
   const {status,...info}=result;return response(200,status,info);
  }catch{return response(503,'unavailable');}
 }
 if(request.method!=='POST')return response(405,'method_not_allowed');
 if(request.headers.get('origin')!==ORIGIN)return response(403,'origin_denied');
 let input;try{input=await smallBody(request);}catch{return response(400,'invalid');}
 if(!input||Object.keys(input).some(k=>!['id','planId','period','termsVersion','accepted'].includes(k))||!UUID.test(input.id||'')||input.accepted!==true||input.termsVersion!==terms)return response(400,'invalid');
 let quote;try{quote=commercialOrderQuote(input.planId,input.period);}catch{return response(400,'invalid');}
 try{
  const owner=await actor(request,fetchImpl);if(!owner)return response(401,'unauthorized');
  const ids={p_id:input.id,p_owner:owner};
  const state=await rpc(db,'bd_billing_reserve_order',{...ids,p_plan:quote.planId,p_period:quote.period,p_terms:terms},fetchImpl);
  if(!['reserved','existing'].includes(state))return response(state==='open_order'||state==='conflict'?409:403,state==='open_order'?'open_order':'not_available');
  const order=await rpc(db,'bd_billing_order_status',ids,fetchImpl);
  if(!order||order.id!==input.id||order.ownerId!==owner||order.planId!==quote.planId||order.period!==quote.period||order.amountCents!==quote.totalCents)return response(503,'order_unconfirmed');
  if(state==='existing'){
   const active=await rpc(db,'bd_billing_current_order',{p_owner:owner},fetchImpl);
   const recovery=active?.id===order.id?recoverOrder(active,owner,terms,now):null;
   if(recovery?.status==='ready')return response(200,'ready',{checkoutUrl:recovery.checkoutUrl});
   // A repeat request never retries the provider. A reconciliation process must
   // resolve creating/unknown orders before a future attempt is permitted.
   return response(409,'order_in_review');
  }
  if(order.state!=='creating'||order.checkoutId!==null)return response(503,'order_unconfirmed');
  const unknown=async()=>{try{await rpc(db,'bd_billing_record_checkout',{...ids,p_checkout:null},fetchImpl);}catch{}return response(503,'order_in_review');};
  let payload;try{payload=checkoutPayload(order,now);}catch{return unknown();}
  let checkout;
  try{
   const r=await fetchImpl(PRODUCTION_API+'/checkouts',{method:'POST',redirect:'error',headers:{accept:'application/json','content-type':'application/json',access_token:key,'User-Agent':'Blast-360-Checkout'},body:JSON.stringify(payload),signal:AbortSignal.timeout(60000)});
   if(!r.ok){await r.body?.cancel().catch(()=>{});return unknown();}
   checkout=hostedCheckout(order,await r.json());
  }catch{return unknown();}
  const saved=await rpc(db,'bd_billing_record_checkout',{...ids,p_checkout:checkout.checkoutId},fetchImpl);
  if(!['ready','existing'].includes(saved))return response(503,'order_in_review');
  return response(200,'ready',{checkoutUrl:checkout.url});
 }catch{return response(503,'unavailable');}
}
export function onRequest({request,env}){return productionCheckout({request,env});}
