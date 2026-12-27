import test from "node:test";
import assert from "node:assert/strict";
import {sharingApi,invitePattern} from "../src/commercial-sharing.js";
import {decodeMemberships} from "../src/commercial-online-workspace.js";
test("portal scope is explicit, no technical role granted",()=>{
 const m=decodeMemberships({status:"account_only",operationalAccessGranted:false,memberships:[{accountId:"12345678-1234-1234-1234-123456789abc",planId:"empresarial",billingState:"verified",role:"portal"}]});
 assert.equal(m[0].role,"portal");assert.equal(m[0].usage,undefined);
});
test("invite code is opaque; response must be confirmed and scope current",async()=>{
 assert(invitePattern.test("a".repeat(64)));assert(!invitePattern.test("https://example.org"));
 let alive=true;const api=sharingApi({rpc:async()=>{alive=false;return {data:{status:"redeemed"}};}},()=>{if(!alive)throw Error("scope");});
 await assert.rejects(api.team({p_action:"redeem",p_code:"a".repeat(64)},"redeemed"),/scope/);
 const declined=sharingApi({rpc:async()=>({data:{status:"denied"}})},()=>{});
 await assert.rejects(declined.portal({p_action:"download"}),/Acesso negado/);
});
