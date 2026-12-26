// Synthetic commercial account API. It never calls legacy operational tables or
// starts any technical module. The actor is derived from isolated Supabase Auth.
import {sandboxLifecycleSettings,rpc} from "./webhook.js";
import {isSandboxOrigin,PREVIEW_ORIGIN} from "../../../src/commercial-sandbox-origin.js";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const res=(status,body)=>new Response(JSON.stringify({environment:"sandbox",operationalAccessGranted:false,...body}),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
async function authorize(request,env){
 if(!isSandboxOrigin(new URL(request.url).origin)||env.BD_SANDBOX_ENTITLEMENTS_ENABLED!=="1")return {response:res(404,{status:"disabled"})};
 if(request.method==="POST"&&request.headers.get("origin")!==PREVIEW_ORIGIN)return {response:res(403,{status:"origin_denied"})};
 const ctx=sandboxLifecycleSettings(env), publicKey=env.BD_SANDBOX_LIFECYCLE_PUBLISHABLE_KEY?.trim();
 if(!ctx||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publicKey||""))return {response:res(503,{status:"unavailable"})};
 const authorization=request.headers.get("authorization");
 if(!authorization||authorization.length>8192||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(authorization))return {response:res(401,{status:"unauthorized"})};
 // Validate token with the ISOLATED project, never decode untrusted JWT claims.
 const authURL=new URL("/auth/v1/user",ctx.db).href;
 const response=await fetch(authURL,{method:"GET",headers:{apikey:publicKey,authorization,accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(8000)});
 if(!response.ok){await response.body?.cancel().catch(()=>{});return {response:res([401,403].includes(response.status)?401:503,{status:[401,403].includes(response.status)?"unauthorized":"unavailable"})};}
 const user=await response.json();
 if(!uuid.test(user?.id||"")||user.is_anonymous===true||user.aud!=="authenticated")return {response:res(401,{status:"unauthorized"})};
 return {ctx,actor:user.id};
}
async function boundedBody(request){
 const reader=request.body?.getReader();if(!reader)throw Error("body");
 let n=0;const parts=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>4096)throw Error("size");parts.push(value);}}
 finally{await reader.cancel().catch(()=>{});}
 const all=new Uint8Array(n);let off=0;for(const p of parts){all.set(p,off);off+=p.length;}
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(all));
}
export async function onRequestGet({request,env}){
 try{
  const auth=await authorize(request,env);if(auth.response)return auth.response;
  const tenant=new URL(request.url).searchParams.get("tenant");if(!uuid.test(tenant||""))return res(400,{status:"invalid"});
  const result=await rpc(auth.ctx,"bd_sb_account_status",{p_tenant:tenant,p_actor:auth.actor});
  if(result===null)return res(404,{status:"not_found"});
  // SQL returns only membership-scoped plan, roles and usage. No provider identifiers.
  if(result.tenantId!==tenant||typeof result.active!=="boolean")return res(503,{status:"unavailable"});
  return res(200,{status:"ok",account:result});
 }catch{return res(503,{status:"unavailable"});}
}
export async function onRequestPost({request,env}){
 try{
  const auth=await authorize(request,env);if(auth.response)return auth.response;
  let b;try{b=await boundedBody(request);}catch{return res(400,{status:"invalid"});}
  if(!b||!uuid.test(b.tenantId||"")||!uuid.test(b.id||""))return res(400,{status:"invalid"});
  const common={p_tenant:b.tenantId,p_actor:auth.actor};
  let name,args;
  switch(b.action){
   case "allocate_project":case "allocate_ai":name="bd_sb_allocate";args={...common,p_kind:b.action==="allocate_project"?"project":"ai",p_id:b.id};break;
   case "archive_project":name="bd_sb_archive_project";args={...common,p_project:b.id};break;
   case "add_member":
    if(!["manager","member","viewer"].includes(b.role))return res(400,{status:"invalid"});
    name="bd_sb_add_member";args={...common,p_user:b.id,p_role:b.role};break;
   case "remove_member":name="bd_sb_remove_member";args={...common,p_user:b.id};break;
   default:return res(400,{status:"invalid"});
  }
  // No plan, owner, paid, or price is accepted from any request.
  const result=await rpc(auth.ctx,name,args);
  if(["allocated","existing","archived","removed"].includes(result))return res(200,{status:result});
  if(result==="limit")return res(409,{status:"limit"});
  if(["denied","not_found"].includes(result))return res(404,{status:"not_found"});
  return res(503,{status:"unavailable"});
 }catch{return res(503,{status:"unavailable"});}
}
