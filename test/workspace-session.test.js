import test from "node:test";
import assert from "node:assert/strict";
import {shouldCloseWorkspaceForAuthEvent,requireCurrentSessionActor,isConfirmedEmailIdentity} from "../src/workspace-session.js";
const session=id=>({user:{id,email_confirmed_at:"2026-12-30T12:00:00Z"}});
test("a different SDK identity or lost session closes the currently mounted workspace",()=>{
 for(const event of ["INITIAL_SESSION","SIGNED_IN","TOKEN_REFRESHED","USER_UPDATED"]){
  assert.equal(shouldCloseWorkspaceForAuthEvent(event,session("B"),"A"),true);
  assert.equal(shouldCloseWorkspaceForAuthEvent(event,null,"A"),true);
  assert.equal(shouldCloseWorkspaceForAuthEvent(event,session("A"),"A"),false);
  assert.equal(shouldCloseWorkspaceForAuthEvent(event,session("B"),null),false);
 }
 assert.equal(shouldCloseWorkspaceForAuthEvent("SIGNED_OUT",null,"A"),true);
 assert.equal(shouldCloseWorkspaceForAuthEvent("SIGNED_OUT",null,null),true);
 assert.equal(shouldCloseWorkspaceForAuthEvent("PASSWORD_RECOVERY",session("B"),"A"),false);
});
test("delayed login does not accept the response for an obsolete user",async()=>{
 let reads=0;
 const auth={getSession:async()=>{reads++;return {data:{session:session("B")},error:null};}};
 await assert.rejects(requireCurrentSessionActor(auth,"A"),/sessão mudou/);
 assert.equal(await requireCurrentSessionActor(auth,"B"),"B");
 await assert.rejects(requireCurrentSessionActor(auth,null),/Sessão indisponível/);
 assert.equal(reads,2);
 await assert.rejects(requireCurrentSessionActor({getSession:async()=>({data:{session:null},error:null})},"A"),/sessão mudou/);
 await assert.rejects(requireCurrentSessionActor({getSession:async()=>({data:{session:session("A")},error:{}})},"A"),/sessão mudou/);
});

test("email confirmation is required before mounting the workspace",async()=>{
 assert.equal(isConfirmedEmailIdentity(session("A").user),true);
 for(const email_confirmed_at of [undefined,null,"","not a date"]){
  const unconfirmed={user:{id:"A",email_confirmed_at}};
  assert.equal(isConfirmedEmailIdentity(unconfirmed.user),false);
  await assert.rejects(requireCurrentSessionActor({getSession:async()=>({data:{session:unconfirmed},error:null})},"A"),err=>err.code==="email_not_confirmed");
 }
});
