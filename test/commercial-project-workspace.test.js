import test from "node:test";
import assert from "node:assert/strict";
import {requestCommercialProjects} from "../src/commercial-project-workspace.js";
const accountId="10000000-0000-4000-8000-000000000001",p="30000000-0000-4000-8000-000000000001",q="30000000-0000-4000-8000-000000000002";
const item={projectId:p,title:"Projeto A",archived:false,revision:1};
const list={status:"ok",projects:[item],nextCursor:null,canWrite:true,canArchive:true,operationalAccessGranted:false};
const fake=data=>({rpc:async()=>({data,error:null})});
test("isolated project request has account scope but never browser actor, role or payment fields",async()=>{
 const client={rpc:async(name,params)=>{
  assert.equal(name,"bd_commercial_project_request");
  assert.deepEqual(params,{p_account:accountId,p_action:"create",p_project:p,p_title:"Projeto A",p_revision:null,p_after:null,p_limit:50});
  return {data:{status:"created",project:item,operationalAccessGranted:false},error:null};
 }};
 assert.deepEqual(await requestCommercialProjects(client,{accountId,action:"create",projectId:p,title:" Projeto A "}),{status:"created",project:item});
});
test("unverified access, malformed ID, foreign project and invalid list are rejected",async()=>{
 for(const data of [{...list,operationalAccessGranted:true},{...list,canWrite:false},
  {...list,projects:[item,item]}, {...list,nextCursor:q},{...list,projects:[{...item,revision:0}]},
  {...list,projects:[{...item,projectId:"invalid"}]},{...list,projects:[{...item,archived:1}]}])
  await assert.rejects(requestCommercialProjects(fake(data),{accountId,action:"list"}));
 await assert.rejects(requestCommercialProjects(fake({status:"created",project:{...item,projectId:q},operationalAccessGranted:false}),{accountId,action:"create",projectId:p,title:"A"}));
 await assert.rejects(requestCommercialProjects(fake(list),{accountId:"not-an-account",action:"list"}));
 await assert.rejects(requestCommercialProjects(fake(list),{accountId,action:"archive",projectId:p,expectedRevision:0}));
});
test("approved listing, denied writes, quota and archive dispositions",async()=>{
 assert.deepEqual(await requestCommercialProjects(fake(list),{accountId,action:"list"}),{status:"ok",projects:[item],nextCursor:null,canWrite:true,canArchive:true});
 for(const status of ["denied","limit","conflict"]){
  assert.deepEqual(await requestCommercialProjects(fake({status,operationalAccessGranted:false}),{accountId,action:"create",projectId:p,title:"A"}),{status});
 }
 const archived={...item,archived:true,revision:2};
 assert.deepEqual(await requestCommercialProjects(fake({status:"archived",project:archived,operationalAccessGranted:false}),{accountId,action:"archive",projectId:p,expectedRevision:1}),{status:"archived",project:archived});
});
test("cursor is account-scoped and strictly advances across pages",async()=>{
 const next={...list,projects:[item],nextCursor:p};
 assert.equal((await requestCommercialProjects(fake(next),{accountId,action:"list",limit:1})).nextCursor,p);
 await assert.rejects(requestCommercialProjects(fake(next),{accountId,action:"list",after:p,limit:1}));
 await assert.rejects(requestCommercialProjects(fake({...next,projects:[{...item,projectId:q},item],nextCursor:null}),{accountId,action:"list",limit:2}));
});
