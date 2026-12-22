import test from "node:test";
import assert from "node:assert/strict";
import {makeReviewSnapshot,validateReviewSnapshot,reviewEvidence,validateModelReview,ENGINEERING_AI_MODEL} from "../src/engineering-ai-contract.js";
import {createEngineeringReviewHandler} from "../functions/api/engenharia/revisao.js";
const snapshot={required:12,complete:8,blockers:2,historyTotal:3,historyDocumented:2,financeTotal:4,financeUsable:2,financeGroups:1,linkedSources:2};
const allowed=async()=>({ok:true,userId:"test-user"});
const request=(body=snapshot,method="POST",origin)=>new Request("https://preview.example/api/engenharia/revisao",{method,headers:{"content-type":"application/json",...(origin?{origin}:{})},...(method==="POST"?{body:JSON.stringify(body)}:{})});
const validOutput={choices:[{message:{content:JSON.stringify({ordered_ids:["doc_blockers","finance_gap","history_gap"],conclusion:"integrada"})}}]};
test("Resumo não contém dados brutos nem identificadores",()=>{
 const r=makeReviewSnapshot({qualidadeDados:{required:12,completeRequired:8,blockingCount:2,items:[{secret:"NOME"}]},integracaoDados:{historicoEconomico:{totalRecords:4,usableRecords:2,comparableGroups:[{private:"VALOR"}]}},fontesRelacionadas:{a:{name:"NOME"},b:{}},private:"DADO"},[{controleDocumental:{responsible:"NOME"}},{controleDocumental:{}},{secret:"NOME"}]);
 assert.deepEqual(r,snapshot);assert.doesNotMatch(JSON.stringify(r),/NOME|VALOR|DADO/);
});
test("Rejeita campos adicionais e contagens incoerentes",()=>{
 assert.throws(()=>validateReviewSnapshot({...snapshot,prompt:"texto livre"}));
 assert.throws(()=>validateReviewSnapshot({...snapshot,complete:13}));
 assert.throws(()=>validateReviewSnapshot({...snapshot,financeGroups:2}));
});
test("Valida prioridades e reconstrói evidência sem texto livre",()=>{
 const e=reviewEvidence(snapshot);const r=validateModelReview(validOutput,e);
 assert.equal(r.findings[0].id,"doc_blockers");assert.equal(r.focus,"integrada");
 assert.throws(()=>validateModelReview({ordered_ids:["doc_blockers","inventado"],conclusion:"documentacao"},e));
 assert.throws(()=>validateModelReview({ordered_ids:["finance_gap","doc_blockers"],conclusion:"integrada"},e));
 assert.throws(()=>validateModelReview({ordered_ids:["doc_blockers","history_gap"],conclusion:"integrada",extra:"texto livre"},e));
});
test("Sem sessão administrativa não chama o modelo",async()=>{
 let called=0;const handler=createEngineeringReviewHandler({authorize:async()=>({ok:false,response:new Response(null,{status:403})})});
 const response=await handler({request:request(),env:{AI:{run:async()=>{called++;}}}});
 assert.equal(response.status,403);assert.equal(called,0);
});
test("Sem binding não informa sucesso nem inventa resultado",async()=>{
 const handler=createEngineeringReviewHandler({authorize:allowed});
 const r=await handler({request:request(),env:{}});assert.equal(r.status,503);assert.equal((await r.json()).code,"missing_binding");
});
test("Consulta de status não executa inferência",async()=>{
 let called=0;const handler=createEngineeringReviewHandler({authorize:allowed});
 const r=await handler({request:request(snapshot,"GET"),env:{AI:{run:async()=>{called++;}}}});
 assert.equal(r.status,200);assert.equal((await r.json()).inferenceVerified,false);assert.equal(called,0);
});
test("Solicitação válida chama o modelo indicado e respeita intervalo",async()=>{
 let calls=0;const handler=createEngineeringReviewHandler({authorize:allowed,now:()=>1700000000000});
 const env={AI:{run:async(model,payload)=>{calls++;assert.equal(model,ENGINEERING_AI_MODEL);assert.equal(payload.store,false);assert.match(payload.messages[1].content,/finance_gap/);return validOutput;}}};
 const r=await handler({request:request(),env});assert.equal(r.status,200);assert.equal((await r.json()).review.findings[0].id,"doc_blockers");
 const second=await handler({request:request(),env});assert.equal(second.status,429);assert.equal(calls,1);
});
test("Resposta inválida do provedor não gera revisão simulada",async()=>{
 const handler=createEngineeringReviewHandler({authorize:allowed});
 const r=await handler({request:request(),env:{AI:{run:async()=>({response:"texto fora do formato"})}}});
 assert.equal(r.status,502);assert.equal((await r.json()).review,undefined);
});
test("Origem externa, texto livre e corpo excessivo são rejeitados antes da inferência",async()=>{
 let calls=0;const handler=createEngineeringReviewHandler({authorize:allowed});
 const env={AI:{run:async()=>{calls++;return validOutput;}}};
 assert.equal((await handler({request:request(snapshot,"POST","https://external.example"),env})).status,403);
 assert.equal((await handler({request:request({...snapshot,freeText:"teste"}),env})).status,400);
 assert.equal((await handler({request:request({...snapshot,freeText:"x".repeat(5000)}),env})).status,400);
 assert.equal(calls,0);
});
