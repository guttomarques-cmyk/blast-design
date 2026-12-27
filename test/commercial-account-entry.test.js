import test from "node:test";
import assert from "node:assert/strict";
import {commercialEntryEnabled,parseCommercialAccount,fetchCommercialAccount} from "../src/commercial-account-entry.js";
import {PREVIEW_ORIGIN} from "../src/commercial-sandbox-origin.js";
const input={flag:"1",origin:PREVIEW_ORIGIN,online:true,hasProfile:false};
const membership={accountId:"10000000-0000-4000-8000-000000000001",planId:"profissional",role:"owner",billingState:"verified"};
const response={status:"account_only",operationalAccessGranted:false,memberships:[membership]};
test("commercial entry is opt-in preview only, never a fallback for existing profiles or offline use",()=>{
 assert.equal(commercialEntryEnabled(input),true);
 for(const args of [{flag:"0"},{origin:"https://blast-design-br.pages.dev"},{online:false},{hasProfile:true}])
 assert.equal(commercialEntryEnabled({...input,...args}),false);
});
test("commercial status cannot grant operational access or elevate to administrator",()=>{
 assert.deepEqual(parseCommercialAccount(response),[{accountId:membership.accountId,plan:"Profissional",role:"Titular",billingState:"Pagamento verificado"}]);
 for(const value of [null,{...response,operationalAccessGranted:true},{...response,status:"existing_profile"},
 {...response,memberships:[{...membership,role:"admin"}]},{...response,memberships:[{...membership,planId:"__proto__"}]},
 {...response,memberships:[{...membership,billingState:"<script>"}]},{...response,memberships:[membership,membership]},
 {...response,memberships:[{...membership,accountId:"bad"}]},{...response,memberships:[]}])
 assert.equal(parseCommercialAccount(value),null);
});
test("RPC derives identity at the server: no user or tenant parameters",async()=>{
 let calls=0;
 const client={rpc:async(...args)=>{calls++;assert.deepEqual(args,["bd_commercial_my_account_status"]);return {data:response,error:null};}};
 assert.equal((await fetchCommercialAccount(client)).length,1);assert.equal(calls,1);
 await assert.rejects(fetchCommercialAccount({rpc:async()=>({error:{message:"private"},data:null})}),/Não foi possível consultar/);
});
