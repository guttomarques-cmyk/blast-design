// Isolated preview only. The scheduler has a dedicated token, never a provider or DB key.
import {isSandboxOrigin} from "../../../src/commercial-sandbox-origin.js";
import {sandboxLifecycleSettings} from "./webhook.js";
import {reconcileBatch} from "../../../commercial-sandbox-reconciler.js";
const out=(status,body)=>new Response(JSON.stringify({environment:"sandbox",operationalAccessGranted:false,...body}),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
const encoder=new TextEncoder();
async function same(a,b){
 if(typeof a!=="string"||!/^Bearer [a-f0-9]{64}$/.test(a))return false;
 const [x,y]=await Promise.all([a.slice(7),b].map(v=>crypto.subtle.digest("SHA-256",encoder.encode(v))));
 let diff=0;for(let i=0;i<32;i++)diff|=new Uint8Array(x)[i]^new Uint8Array(y)[i];
 return diff===0;
}
export async function onRequestPost({request,env}){
 if(!isSandboxOrigin(new URL(request.url).origin)||env.BD_SANDBOX_RECONCILE_ENABLED!=="1")return out(404,{status:"disabled"});
 const ctx=sandboxLifecycleSettings(env),token=env.BD_SANDBOX_RECONCILE_TOKEN?.trim();
 if(!ctx||!(/^[a-f0-9]{64}$/.test(token||""))||[ctx.key,ctx.ledger,env.BD_SANDBOX_WEBHOOK_TOKEN?.trim()].includes(token))return out(404,{status:"disabled"});
 if(!await same(request.headers.get("authorization"),token))return out(403,{status:"forbidden"});
 try{
  const counts=await reconcileBatch(env);
  // Counts only; no IDs, provider payload, or permission grants.
  return out(counts.status==="ok"&&counts.errors===0?200:503,{...counts});
 }catch{return out(503,{status:"unavailable"});}
}
