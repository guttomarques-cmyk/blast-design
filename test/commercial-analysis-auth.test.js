import test from "node:test";
import assert from "node:assert/strict";
import {requireAnalysisAccess} from "../functions/_lib/fragmentation-auth.js";
const A="10000000-0000-4000-8000-000000000001",P="10000000-0000-4000-8000-000000000002";
const request=new Request("https://example.test/api/fragmentacao/segment",{headers:{authorization:"Bearer fixture","x-bd-account":A,"x-bd-project":P}});
test("commercial provider auth uses scoped check and distinct reservation",async()=>{
 const calls=[];const auth=await requireAnalysisAccess(request,async(url,init)=>{const body=JSON.parse(init.body);calls.push(body);return Response.json({status:body.p_reserve?"reserved":"ok"});});
 assert(auth.ok);assert((await auth.reserve()).ok);assert.deepEqual(calls,[{p_account:A,p_project:P,p_reserve:false},{p_account:A,p_project:P,p_reserve:true}]);
});
test("provider cannot run with denied scope or exhausted quota",async()=>{
 const denied=await requireAnalysisAccess(request,async()=>Response.json({status:"denied"}));assert.equal(denied.response.status,403);
 const auth=await requireAnalysisAccess(request,async(url,init)=>Response.json({status:JSON.parse(init.body).p_reserve?"limit":"ok"}));assert.equal((await auth.reserve()).response.status,429);
});
