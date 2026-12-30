import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {createAdminSessionGuard} from "../src/admin-session-guard.js";

function deferred(){let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};}
const session=id=>({user:{id},access_token:"fixture"});
function fixture({sessionLookup,network}){
 const handlers={},btn={disabled:false,addEventListener:(_,fn)=>{handlers.click=fn;}},status={textContent:""};
 const document={querySelector:selector=>selector==="#verify-finance"?btn:status};
 const supabase={auth:{getSession:sessionLookup,onAuthStateChange:fn=>{handlers.auth=fn;}}};
 const window={addEventListener:(event,fn)=>{handlers[event]=fn;}};
 const source=readFileSync(new URL("../src/finance-readiness-ui.js",import.meta.url),"utf8").replace(/^import .*;$/gm,"");
 vm.runInNewContext(source,{document,supabase,window,location:{origin:"https://blast-design-br.pages.dev"},fetch:network,createAdminSessionGuard});
 return {handlers,btn,status};
}
test("financial diagnostic does not fetch if signout happens before session resolves",async()=>{
 const lookup=deferred();let calls=0;
 const ui=fixture({sessionLookup:()=>lookup.promise,network:async()=>{calls++;}});
 ui.handlers.auth("INITIAL_SESSION",session("a"));const request=ui.handlers.click();
 ui.handlers.auth("SIGNED_OUT",null);lookup.resolve({data:{session:session("a")}});await request;
 assert.equal(calls,0);assert.match(ui.status.textContent,/Entre novamente/);assert.equal(ui.btn.disabled,false);
});
test("financial diagnostic ignores a response from the previous account even if fetch ignores abort",async()=>{
 const response=deferred();const started=deferred();
 const ui=fixture({sessionLookup:async()=>({data:{session:session("a")}}),network:async(_,options)=>{started.resolve(options.signal);return response.promise;}});
 ui.handlers.auth("INITIAL_SESSION",session("a"));
 const request=ui.handlers.click();const signal=await started.promise;
 ui.handlers.auth("SIGNED_IN",session("b"));assert.equal(signal.aborted,true);
 response.resolve({json:async()=>({message:"RESPOSTA ANTIGA"})});await request;
 assert.doesNotMatch(ui.status.textContent,/RESPOSTA ANTIGA/);
 assert.equal(ui.btn.disabled,false);
});
