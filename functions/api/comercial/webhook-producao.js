// Dormant receipt-only webhook. No access, account, payment or checkout is created.
const ORIGIN='https://blast-design-br.pages.dev';
const DB='https://biqsdwzdkxdyqkzvaalr.supabase.co/rest/v1/rpc/bd_billing_receive_event';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EVENTS=new Set(['CHECKOUT_CREATED','CHECKOUT_PAID','CHECKOUT_CANCELED','CHECKOUT_EXPIRED','SUBSCRIPTION_CREATED','SUBSCRIPTION_UPDATED','SUBSCRIPTION_INACTIVATED','SUBSCRIPTION_DELETED','PAYMENT_CREATED','PAYMENT_UPDATED','PAYMENT_CONFIRMED','PAYMENT_RECEIVED','PAYMENT_OVERDUE','PAYMENT_DELETED','PAYMENT_RESTORED','PAYMENT_REFUNDED','PAYMENT_PARTIALLY_REFUNDED','PAYMENT_REFUND_REQUESTED','PAYMENT_REFUND_IN_PROGRESS','PAYMENT_CHARGEBACK_REQUESTED','PAYMENT_CHARGEBACK_DISPUTE','PAYMENT_AWAITING_CHARGEBACK_REVERSAL','PAYMENT_RECEIVED_IN_CASH_UNDONE']);
const res=(status,code)=>new Response(JSON.stringify({status:code,accessGranted:false}),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const enc=new TextEncoder();
async function same(a,b){
 if(typeof a!=='string'||a.length>256||typeof b!=='string')return false;
 const [x,y]=await Promise.all([a,b].map(v=>crypto.subtle.digest('SHA-256',enc.encode(v))));
 let diff=0;const u=new Uint8Array(x),v=new Uint8Array(y);for(let i=0;i<u.length;i++)diff|=u[i]^v[i];return diff===0;
}
async function readBody(request){
 const reader=request.body?.getReader();if(!reader)throw Error('body');
 let count=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;count+=value.byteLength;if(count>65536)throw Error('size');chunks.push(value);}}
 finally{await reader.cancel().catch(()=>{});}
 const all=new Uint8Array(count);let offset=0;for(const chunk of chunks){all.set(chunk,offset);offset+=chunk.length;}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(all));
}
export function eventPointer(body){
 if(!body||!EVENTS.has(body.event)||typeof body.id!=='string'||!/^[A-Za-z0-9_&-]{1,200}$/.test(body.id))return null;
 const kind=body.event.startsWith('PAYMENT_')?'payment':body.event.startsWith('SUBSCRIPTION_')?'subscription':'checkout';
 const id=body[kind]?.id;
 if(typeof id!=='string'||!(kind==='payment'?/^pay_[A-Za-z0-9_-]{1,100}$/:kind==='subscription'?/^sub_[A-Za-z0-9_-]{1,100}$/:UUID).test(id))return null;
 return {p_id:body.id,p_kind:kind,p_resource:id,p_event:body.event};
}
export async function receiveProductionWebhook({request,env={},fetchImpl=fetch}){
 if(new URL(request.url).origin!==ORIGIN||env.BD_COMMERCIAL_PRODUCTION_RECEIPT_ENABLED!=='1')return res(404,'disabled');
 if(request.method!=='POST')return res(405,'method_not_allowed');
 const token=env.BD_ASAAS_PRODUCTION_WEBHOOK_TOKEN?.trim(),db=env.BD_COMMERCIAL_PRODUCTION_DB_SECRET?.trim();
 if(!/^[A-Za-z0-9_-]{32,128}$/.test(token||'')||!/^sb_secret_[A-Za-z0-9_-]+$/.test(db||'')||token===db||db===env.BD_SANDBOX_LIFECYCLE_DB_SECRET?.trim()||db===env.BD_SANDBOX_LEDGER_SECRET?.trim()||token===env.BD_ASAAS_PRODUCTION_READ_KEY?.trim())return res(503,'unavailable');
 if(!await same(request.headers.get('asaas-access-token'),token))return res(403,'forbidden');
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return res(415,'invalid_media');
 let body;try{body=await readBody(request);}catch{return res(400,'invalid_body');}
 const pointer=eventPointer(body);if(!pointer)return res(400,'invalid_event');
 try{
  const response=await fetchImpl(DB,{method:'POST',redirect:'error',headers:{apikey:db,accept:'application/json','content-type':'application/json'},body:JSON.stringify(pointer),signal:AbortSignal.timeout(8000)});
  if(!response.ok){await response.body?.cancel().catch(()=>{});return res(503,'unavailable');}
  const receipt=await response.json();
  if(receipt==='received'||receipt==='duplicate')return res(200,receipt);
  return res(receipt==='conflict'?409:503,'receipt_unconfirmed');
 }catch{return res(503,'unavailable');}
}
export async function onRequest({request,env}){return receiveProductionWebhook({request,env});}
