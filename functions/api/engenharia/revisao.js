import { requireAnalysisAccess as requireEngineeringAdmin } from "../../_lib/fragmentation-auth.js";
import { ENGINEERING_AI_MODEL,validateReviewSnapshot,reviewEvidence,validateModelReview } from "../../../src/engineering-ai-contract.js";
const json=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...headers}});
const PROMPT="Você é um assistente de revisão de registros administrativos. Selecione as evidências mais importantes de documentação, rastreabilidade, inconsistência e completude contábil. Não invente fatos, não emita aprovação ou instruções técnicas. Escolha de 2 a 4 IDs existentes por prioridade, sem duplicação. Se doc_blockers existir, deve ser o primeiro. Selecione conclusion: documentacao, contabilidade, historico ou integrada; os IDs devem sustentar a conclusão, e integrada exige duas categorias distintas. Responda exclusivamente JSON com ordered_ids (array de IDs) e conclusion (string). Não inclua texto livre.";
async function readSmallJson(request){
 if(Number(request.headers.get("content-length"))>4096||!request.body)throw Error("Resumo grande ou ausente.");
 const reader=request.body.getReader(),decoder=new TextDecoder();
 let size=0,body="";
 while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();throw Error("Resumo grande.");}body+=decoder.decode(value,{stream:true});}
 return JSON.parse(body+decoder.decode());
}
export function createEngineeringReviewHandler({authorize=requireEngineeringAdmin,now=Date.now}={}){
 const pending=new Set(),recent=new Map(),cooldown=15000;
 return async({request,env})=>{
  const origin=request.headers.get("origin");
  if(origin&&origin!==new URL(request.url).origin)return json({error:"Origem não permitida."},403);
  const access=await authorize(request);if(!access.ok)return access.response;
  if(!env.AI||typeof env.AI.run!=="function")return json({error:"IA não configurada neste ambiente. Os cálculos continuam disponíveis.",code:"missing_binding"},503);
  if(request.method==="GET")return json({configured:true,inferenceVerified:false,model:ENGINEERING_AI_MODEL});
  if(request.method!=="POST")return json({error:"Método não permitido."},405,{Allow:"GET, POST"});
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")||""))return json({error:"Formato de dados inválido."},415);
  let snapshot;try{snapshot=validateReviewSnapshot(await readSmallJson(request));}catch{return json({error:"Resumo inválido ou excessivo."},400);}
  const evidence=reviewEvidence(snapshot);
  if(evidence.length<2)return json({error:"Dados insuficientes para a revisão."},400);
  const key=String(access.userId),time=now();
  for(const [id,value] of recent)if(time-value>=cooldown)recent.delete(id);
  if(pending.has(key)||recent.has(key))return json({error:"Aguarde antes de solicitar outra revisão.",code:"cooldown"},429,{"retry-after":"15"});
  pending.add(key);recent.set(key,time);
  try{
   if(access.reserve){const allowance=await access.reserve();if(!allowance.ok)return allowance.response;}
   const result=await env.AI.run(ENGINEERING_AI_MODEL,{messages:[{role:"system",content:PROMPT},{role:"user",content:JSON.stringify(evidence)}],response_format:{type:"json_object"},max_completion_tokens:1000,temperature:0.2,store:false});
   const review=validateModelReview(result,evidence);
   return json({provider:"Cloudflare Workers AI",model:ENGINEERING_AI_MODEL,createdAt:new Date(now()).toISOString(),review});
  }catch{return json({error:"A IA não retornou uma revisão válida. Verifique a disponibilidade e tente novamente; nenhuma conclusão foi simulada.",code:"inference_failed"},502);}
  finally{pending.delete(key);recent.set(key,now());}
 };
}
const handler=createEngineeringReviewHandler();
export const onRequestGet=handler;
export const onRequestPost=handler;

