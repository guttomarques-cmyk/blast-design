import test from "node:test";
import assert from "node:assert/strict";
import {createAdminSessionGuard} from "../src/admin-session-guard.js";

const session=id=>({user:{id},access_token:"fixture"});
test("logout before session lookup completes invalidates the pending request",()=>{
 let cleared=0;const g=createAdminSessionGuard(()=>cleared++);
 const t=g.begin();g.authChange("SIGNED_OUT",null);
 assert.equal(g.bind(t,session("a")),false);
 assert.equal(g.current(t),false);assert.equal(t.controller.signal.aborted,true);
 assert.equal(cleared,1);
});
test("account switch cancels stale response without resetting a new request",()=>{
 let cleared=0;const g=createAdminSessionGuard(()=>cleared++);
 g.authChange("INITIAL_SESSION",session("a"));
 const old=g.begin();assert.equal(g.bind(old,session("a")),true);
 g.authChange("SIGNED_IN",session("b"));
 const fresh=g.begin();assert.equal(g.bind(fresh,session("b")),true);
 assert.equal(g.finish(old),false);assert.equal(g.current(fresh),true);
 assert.equal(old.controller.signal.aborted,true);assert.equal(cleared,1);
 assert.equal(g.finish(fresh),true);
});
test("account switch clears already displayed data after request finishes",()=>{
 let cleared=0;const g=createAdminSessionGuard(()=>cleared++);
 const t=g.begin();assert.ok(g.bind(t,session("a")));assert.ok(g.finish(t));
 g.authChange("INITIAL_SESSION",session("b"));assert.equal(cleared,1);
});
test("same user token refresh does not invalidate a request",()=>{
 const g=createAdminSessionGuard(()=>assert.fail("unexpected invalidation"));
 g.authChange("INITIAL_SESSION",session("a"));const t=g.begin();assert.ok(g.bind(t,session("a")));
 g.authChange("TOKEN_REFRESHED",session("a"));assert.ok(g.current(t));assert.equal(g.begin(),null);
});
test("page suspension clears data and prevents a delayed response",()=>{
 let cleared=0;const g=createAdminSessionGuard(()=>cleared++);
 const t=g.begin();g.bind(t,session("a"));g.invalidate();
 assert.equal(cleared,1);assert.equal(g.current(t),false);assert.equal(g.finish(t),false);
});
test("missing and mismatched sessions fail closed",()=>{
 const g=createAdminSessionGuard(()=>{});g.authChange("INITIAL_SESSION",session("b"));
 const t=g.begin();assert.equal(g.bind(t,session("a")),false);assert.equal(g.bind(t,null),false);
 assert.equal(g.bind(t,{user:{id:"b"}}),false);assert.equal(g.bind(t,session("b")),true);
});
