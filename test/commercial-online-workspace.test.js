import test from "node:test";
import assert from "node:assert/strict";
import {createCommercialApi,decodeMemberships,decodeRecord,decodeProject,isPhoto,COMMERCIAL_MODULES} from "../src/commercial-online-workspace.js";
const A="10000000-0000-4000-8000-000000000001", P="10000000-0000-4000-8000-000000000002", R="10000000-0000-4000-8000-000000000003";
const record={id:R,payload:{observacoes:"fixture"},revision:1,createdAt:"2026-01-01T00:00:00Z"};
test("valid commercial account is explicit and never administrative",()=>{
 const m={accountId:A,planId:"empresarial",role:"member",billingState:"verified"};
 assert.deepEqual(decodeMemberships({status:"account_only",operationalAccessGranted:false,memberships:[m]}),[m]);
 assert.throws(()=>decodeMemberships({status:"account_only",operationalAccessGranted:true,memberships:[m]}));
 assert.throws(()=>decodeMemberships({status:"account_only",operationalAccessGranted:false,memberships:[m,m]}));
 assert.deepEqual(decodeMemberships({status:"not_enrolled",operationalAccessGranted:false,memberships:[]}),[]);
});
test("invalid and cross-scope responses fail closed",()=>{
 assert.throws(()=>decodeProject({projectId:"bad",title:"x",archived:false,revision:1}));
 assert.throws(()=>decodeRecord({...record,revision:0}));
 assert.throws(()=>decodeRecord({...record,payload:[]}));
 assert.equal(isPhoto({nome:"photo",data:"javascript:alert(1)"}),false);
 assert.equal(isPhoto({nome:"photo",data:"data:image/jpeg;base64,AA=="}),true);
 assert(!COMMERCIAL_MODULES.includes("Equipe"));
 assert(!COMMERCIAL_MODULES.includes("Pedidos de Serviço"));
});
test("record requests always carry explicit account, project and module",async()=>{
 const seen=[];let alive=true;
 const api=createCommercialApi({rpc:async(name,args)=>{seen.push([name,args]);return {data:{status:"ok",records:[record],nextCursor:null,canWrite:true,canArchive:false}};}},()=>{if(!alive)throw Error("session changed");});
 const found=await api.records(A,P,"Sismografia");assert.equal(found.rows[0].id,R);
 assert.deepEqual(seen[0],["bd_commercial_module_request",{p_account:A,p_project:P,p_module:"Sismografia",p_action:"list",p_after:null,p_limit:5}]);
 await assert.rejects(()=>api.records(A,P,"Equipe"),/Escopo/);
 await assert.rejects(()=>api.records(A,P,"Pedidos de Serviço"),/Escopo/);
 await assert.rejects(()=>api.record(A,P,"Pedidos de Serviço","create",R,{}),/Escopo/);
 assert.equal(api.serviceRequests,undefined);
 assert.equal(api.serviceRequest,undefined);
 alive=false;await assert.rejects(()=>api.records(A,P,"Sismografia"),/session changed/);assert.equal(seen.length,1);
});
test("denied, stale and oversized records are not reported as saved",async()=>{
 let seen=0;
 const api=createCommercialApi({rpc:async()=>{seen++;return {data:{status:"conflict"}};}},()=>{});
 await assert.rejects(()=>api.record(A,P,"Bancadas","update",R,{},1),/mudou/);
 await assert.rejects(()=>api.record(A,P,"Bancadas","create",R,{v:"a".repeat(2100000)}),/limite/);
 assert.equal(seen,1);
});
test("current session is checked after asynchronous response",async()=>{
 let alive=true;
 const api=createCommercialApi({rpc:async()=>{alive=false;return {data:{status:"created",record}};}},()=>{if(!alive)throw Error("session changed");});
 await assert.rejects(()=>api.record(A,P,"Bancadas","create",R,{}),/session changed/);
});
test("record confirmation must match requested identity",async()=>{
 const api=createCommercialApi({rpc:async()=>({data:{status:"created",record:{...record,id:A}}})},()=>{});
 await assert.rejects(()=>api.record(A,P,"Bancadas","create",R,{}),/não confere/);
});
