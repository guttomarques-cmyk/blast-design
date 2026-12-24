import test from "node:test";
import assert from "node:assert/strict";
import {assessImageForInference,checkFragmentationAI,segmentRockFragments,normalizeSegmentationResponse,FragmentationAIUnavailableError} from "../src/fragmentation-ai-provider.js";
import {resolveReportPhoto} from "../src/fragmentation-photo-evidence.js";

const fixture=()=>new File([new Uint8Array(20_100)],"fixture.png",{type:"image/png"});
const meta={imageWidth:900,imageHeight:700};
const payload={...meta,modelName:"FIXTURE DE TESTE",instances:[{polygon:[{x:1,y:1},{x:5,y:1},{x:5,y:5}],confidence:0.9}],imageQuality:{score:null}};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json"}});
const mockNever=()=>new Promise(()=>{});

test("cliente recusa formatos e dimensões que servidor rejeita antes do envio",()=>{
 const common={size:25_000,width:900,height:700};
 for(const type of ["image/gif","image/heic","image/svg+xml",""]) assert.equal(assessImageForInference({...common,type}).eligible,false);
 for(const type of ["image/png","image/jpeg","image/webp"]) assert.equal(assessImageForInference({...common,type}).eligible,true);
 assert.equal(assessImageForInference({...common,type:"image/png",width:30001}).eligible,false);
});
test("serviço de saúde com timeout explícito em vez de processamento infinito",async()=>{
 const result=await checkFragmentationAI({accessToken:"fixture",fetchImpl:mockNever,timeoutMs:10});
 assert.equal(result.available,false);assert.match(result.reason,/prazo/);
});
test("saúde configurada sem confundir configuração com inferência verificada",async()=>{
 const result=await checkFragmentationAI({accessToken:"fixture",fetchImpl:async()=>json({available:true,configured:true,inferenceVerified:false})});
 assert.equal(result.available,true);assert.equal(result.inferenceVerified,false);
});
test("saúde recusa acesso sem sessão sem efetuar requisição",async()=>{
 let calls=0;const result=await checkFragmentationAI({fetchImpl:async()=>{calls++;return json({});}});
 assert.equal(calls,0);assert.equal(result.available,false);
});
test("inferência com timeout não dispara reenvio automático",async()=>{
 let calls=0;
 await assert.rejects(segmentRockFragments(fixture(),{accessToken:"fixture",metadata:meta,fetchImpl:()=>{calls++;return mockNever();},timeoutMs:10}),e=>e instanceof FragmentationAIUnavailableError&&/tempo de espera/.test(e.message));
 assert.equal(calls,1);
});
test("inferência sem sessão e requisição cancelada não saem do cliente",async()=>{
 let calls=0;const fetchImpl=()=>{calls++;return mockNever();};
 await assert.rejects(segmentRockFragments(fixture(),{fetchImpl}),FragmentationAIUnavailableError);
 const controller=new AbortController();controller.abort();
 await assert.rejects(segmentRockFragments(fixture(),{fetchImpl,accessToken:"fixture",signal:controller.signal}),{name:"AbortError"});
 assert.equal(calls,0);
});
test("dimensões divergentes não podem alterar a escala ou produzir contornos na fotografia errada",async()=>{
 await assert.rejects(segmentRockFragments(fixture(),{accessToken:"fixture",metadata:meta,fetchImpl:async()=>json({...payload,imageWidth:450})}),/não correspondem/);
 const result=await segmentRockFragments(fixture(),{accessToken:"fixture",metadata:meta,fetchImpl:async()=>json(payload)});
 assert.equal(result.instances.length,1);assert.equal(result.imageQuality.score,null);
});
test("score de qualidade ausente ou nulo nunca vira uma medição de zero",()=>{
 for(const imageQuality of [{},{score:null}])assert.equal(normalizeSegmentationResponse({...payload,imageQuality}, {width:900,height:700}).imageQuality.score,null);
 assert.equal(normalizeSegmentationResponse({...payload,imageQuality:{score:0}}, {width:900,height:700}).imageQuality.score,0);
});
test("timeout cobre também corpo HTTP pendente",async()=>{
 await assert.rejects(segmentRockFragments(fixture(),{accessToken:"fixture",metadata:meta,fetchImpl:async()=>({ok:true,status:200,json:mockNever}),timeoutMs:10}),/tempo de espera/);
});
test("um anexo indisponível não derruba os demais anexos do PDF",async()=>{
 const image={naturalWidth:90,naturalHeight:70};
 const load=async src=>{if(src==="good")return image;throw new Error("anexo inválido");};
 const results=await Promise.all(["good","bad",null].map(src=>resolveReportPhoto(src,load)));
 assert.deepEqual(results,[{image,available:true},{image:null,available:false},{image:null,available:false}]);
 const blank=await resolveReportPhoto("blank",async()=>({naturalWidth:0,naturalHeight:0}));
 assert.equal(blank.available,false);
});
