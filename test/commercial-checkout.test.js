import test from "node:test";
import assert from "node:assert/strict";
import {createHmac,hkdfSync} from "node:crypto";
import {LIFECYCLE_PROJECT_REF} from "../src/commercial-sandbox-origin.js";
import worker from "../worker.js";
import {PREVIEW_ORIGIN,SANDBOX_API,checkoutPayload,validSandboxLink,checkoutLinkFromResponse} from "../functions/api/comercial/checkout.js";
import {quotePlan} from "../src/commercial-plans.js";
const owner="11111111-1111-4111-8111-111111111111";
const actor="44444444-4444-4444-8444-444444444444";
const other="22222222-2222-4222-8222-222222222222";
const checkoutId="33333333-3333-4333-8333-333333333333";
const link="https://sandbox.asaas.com/checkoutSession/show/"+checkoutId;
const ledgerFixture="sb_secret_fixture_only";
const cfg={ASAAS_API_KEY:"test-secret",ASAAS_API_URL:SANDBOX_API,BD_SANDBOX_LEDGER_SECRET:"sb_secret_legacy_fixture",BD_SANDBOX_CHECKOUT_ENABLED:"1",BD_SANDBOX_ISOLATED_CHECKOUT_ENABLED:"1",BD_SANDBOX_LIFECYCLE_PROJECT_REF:LIFECYCLE_PROJECT_REF,BD_SANDBOX_LIFECYCLE_DB_SECRET:ledgerFixture,BD_SANDBOX_CHECKOUT_ACTOR_ID:actor,BD_SANDBOX_CHECKOUT_OWNER_ID:owner};
const j=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});
const req=(body={planId:"profissional",period:"monthly"},opts={})=>new Request((opts.origin??PREVIEW_ORIGIN)+"/api/comercial/checkout"+(opts.scope===null?"":"?scope="+(opts.scope??"isolated")),{
 method:opts.method??"POST",headers:{authorization:opts.noAuth?"":"Bearer fixture",origin:opts.headerOrigin??PREVIEW_ORIGIN,"content-type":"application/json"},
 ...(opts.method==="GET"?{}:{body:JSON.stringify(body)})
});
function mock(t,{role="admin",active=true,upstreamStatus=200,url=link,dbFail=false,payment=null,paymentList=null,checkoutResponse=null,providerError={private:"test-secret"},imageFallback=false,ledgerProbeStatus=200,adminId=actor,legacyRows=[],subscriptionList=null,subscriptionPayments=null}={}){
 const calls=[],rows=[];
 t.mock.method(globalThis,"fetch",async (input,options)=>{
  const u=new URL(input);calls.push({url:String(u),options});
  if(u.pathname==="/auth/v1/user"){assert.equal(u.hostname,"biqsdwzdkxdyqkzvaalr.supabase.co");return j({id:adminId});}
  if(u.pathname.endsWith("/bd_profiles"))return j([{role,active}]);
  if(u.pathname.endsWith("/bd_commercial_sandbox_checkouts")){
    if(u.hostname==="biqsdwzdkxdyqkzvaalr.supabase.co"){
      assert.equal(options.method,"GET");assert.equal(options.headers.authorization,"Bearer fixture");assert.notEqual(options.headers.apikey,ledgerFixture);assert.equal(u.searchParams.get("owner_id"),"eq."+adminId);
      return j(legacyRows.filter(r=>r.owner_id===adminId&&(!u.searchParams.has("id")||u.searchParams.get("id")==="eq."+r.id)));
    }
    assert.equal(u.hostname,LIFECYCLE_PROJECT_REF+".supabase.co");
    if(options.method==="HEAD"){
      assert.equal(options.headers.apikey,ledgerFixture);assert.equal(options.headers.authorization,undefined);assert.equal(u.searchParams.get("select"),"id");assert.equal(u.searchParams.get("limit"),"0");assert.equal(u.searchParams.get("owner_id"),"eq."+owner);
      return new Response(null,{status:dbFail?503:ledgerProbeStatus});
    }
    if(options.method==="GET"){
      assert.equal(options.headers.authorization,undefined);
      assert.equal(options.headers.apikey,ledgerFixture);
      assert.equal(u.searchParams.get("owner_id"),"eq."+owner);
    }else{
      assert.equal(options.headers.apikey,ledgerFixture);
      assert.equal(options.headers.authorization,undefined);
      if(options.method==="POST")assert.equal(JSON.parse(options.body).owner_id,owner);
      if(options.method==="PATCH"){assert.equal(u.searchParams.get("owner_id"),"eq."+owner);assert(u.searchParams.has("id"));assert(u.searchParams.has("state"));}
    }
    if(dbFail)return j({},503);
    if(options.method==="POST"){
      if(rows.some(r=>["creating","ready","unknown"].includes(r.state)))return j({},409);
      const row={...JSON.parse(options.body),state:"creating",created_at:new Date().toISOString(),expires_at:new Date(Date.now()+3900000).toISOString()};
      rows.push(row);return j([row],201);
    }
    if(options.method==="PATCH"){
      const row=rows.find(r=>u.searchParams.get("id")==="eq."+r.id);
      if(!row)return j([]);
      Object.assign(row,JSON.parse(options.body));return j([row]);
    }
    return j(rows.filter(r=>r.owner_id===owner&&(!u.searchParams.has("id")||u.searchParams.get("id")==="eq."+r.id)&&(!u.searchParams.has("state")||["creating","ready","unknown"].includes(r.state))));
  }
  if(u.pathname==="/v3/subscriptions")return j(typeof subscriptionList==="function"?subscriptionList(u):subscriptionList??{object:"list",hasMore:false,data:[]});
  if(u.pathname==="/v3/payments"&&u.searchParams.has("subscription"))return j(typeof subscriptionPayments==="function"?subscriptionPayments(u):subscriptionPayments??{object:"list",hasMore:false,data:[]});
  if(u.pathname==="/v3/payments")return j(paymentList??{object:"list",hasMore:false,data:payment?[payment]:[]});
  if(String(u)===SANDBOX_API+"/checkouts"&&imageFallback){
   return JSON.parse(options.body).items[0].imageBase64===""?j({id:checkoutId,link}):j({errors:[{code:"invalid_action",description:"Arquivo inválido: extensão não suportada."}]},400);
  }
  if(String(u)===SANDBOX_API+"/checkouts")return j(upstreamStatus===200?(checkoutResponse??{id:checkoutId,link:url}):providerError,upstreamStatus);
  throw Error("unexpected request "+u);
 });
 return {calls,rows,provider:()=>calls.filter(c=>c.url===SANDBOX_API+"/checkouts")};
}
test("recurring amount, cycle, reference and callbacks calculated on the server",()=>{
 const monthly=checkoutPayload(quotePlan("profissional","monthly"),checkoutId,new Date("2026-12-25T01:00:00Z"));
 const annual=checkoutPayload(quotePlan("empresarial","annual"),checkoutId,new Date("2026-12-25T01:00:00Z"));
 assert.deepEqual(monthly.chargeTypes,["RECURRENT"]);assert.deepEqual(monthly.billingTypes,["CREDIT_CARD"]);
 assert.equal(monthly.items[0].value,199.9);assert.equal(annual.items[0].value,8158.98);
 assert.equal(monthly.subscription.nextDueDate,"2026-12-25");assert.equal(annual.subscription.cycle,"YEARLY");assert(annual.subscription.endDate>annual.subscription.nextDueDate);
 assert(!("customerData" in monthly));assert.equal(monthly.callback.successUrl,PREVIEW_ORIGIN+"/homologacao-comercial?checkout=returned");
});
test("all plans meet Asaas Checkout item and subscription schema: name length, image, ISO calendar dates",()=>{
 for(const id of ["profissional","empresarial","corporativo"]){
  for(const period of ["monthly","annual"]){
   const payload=checkoutPayload(quotePlan(id,period),checkoutId,new Date("2026-12-25T01:00:00Z"));
   const item=payload.items[0];
   assert(item.name.length<=30);
   assert(item.description.length<=150);
   assert.match(item.imageBase64,/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/);
   const png=Buffer.from(item.imageBase64.split(",")[1],"base64");
   assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10]);
   assert.equal(png.readUInt32BE(16),512);assert.equal(png.readUInt32BE(20),512);
   assert(png.length<100000);
   assert.equal(item.quantity,1);
   assert.match(payload.subscription.nextDueDate,/^\d{4}-\d{2}-\d{2}$/);
   assert.match(payload.subscription.endDate,/^\d{4}-\d{2}-\d{2}$/);
   assert(payload.subscription.endDate>payload.subscription.nextDueDate);
  }
 }
});
test("rejects production, redirect tricks and mismatched checkout IDs",()=>{
 assert(validSandboxLink(link,checkoutId));
 assert(validSandboxLink("https://sandbox.asaas.com/checkoutSession/show?id="+checkoutId,checkoutId));
 for(const raw of ["https://asaas.com/checkoutSession/show/"+checkoutId,"https://sandbox.asaas.com.attacker.test/checkoutSession/show/"+checkoutId,"https://sandbox.asaas.com/checkoutSession/show/"+other,"https://sandbox.asaas.com/checkoutSession/show?id="+checkoutId+"&next=evil"])assert(!validSandboxLink(raw,checkoutId));
});
test("checkout creates a reserved, signed owned attempt once; never grants or confirms payment",async t=>{
 const m=mock(t);const result=await worker.fetch(req(),cfg);assert.equal(result.status,201);
 const b=await result.json();assert.equal(b.attempt.link,link);assert.equal(b.accessGranted,false);assert.equal(b.attempt.paymentConfirmed,false);
 assert.equal(m.rows[0].owner_id,owner);assert.equal(m.rows[0].proof.length,64);
 assert.equal(m.provider().length,1);assert.equal(m.provider()[0].options.headers.access_token,"test-secret");
 assert.equal(JSON.parse(m.provider()[0].options.body).items[0].value,199.9);
 const repeat=await worker.fetch(req(),cfg);assert.equal(repeat.status,200);assert.equal(m.provider().length,1);
 const conflict=await worker.fetch(req({planId:"corporativo",period:"annual"}),cfg);assert.equal(conflict.status,409);assert.equal(m.provider().length,1);
 const history=await (await worker.fetch(req(null,{method:"GET"}),cfg)).json();assert.equal(history.attempts.length,1);assert.equal(history.attempts[0].link,link);assert(!JSON.stringify(history).includes("proof")&&!JSON.stringify(history).includes(owner));
 m.rows[0].amount_cents=1;const altered=await (await worker.fetch(req(null,{method:"GET"}),cfg)).json();assert.equal(altered.attempts[0].state,"unknown");assert(!altered.attempts[0].link);
});
test("live origin, CSRF and invalid request never call Asaas",async t=>{
 const m=mock(t);
 assert.equal((await worker.fetch(req(undefined,{origin:"https://blast-design-br.pages.dev"}),cfg)).status,404);
 assert.equal((await worker.fetch(req(undefined,{headerOrigin:"https://example.test"}),cfg)).status,403);
 assert.equal((await worker.fetch(req(undefined,{noAuth:true}),cfg)).status,401);
 assert.equal((await worker.fetch(req({planId:"profissional",period:"monthly",value:1}),cfg)).status,400);
 assert.equal((await worker.fetch(req({planId:"profissional",period:"weekly"}),cfg)).status,400);
 assert.equal((await worker.fetch(req(),{...cfg,ASAAS_API_URL:"https://api.asaas.com/v3"})).status,503);
 assert.equal(m.provider().length,0);assert.equal(m.rows.length,0);
});
test("clients cannot create or read another user's checkout",async t=>{
 const m=mock(t,{role:"client"});
 assert.equal((await worker.fetch(req(),cfg)).status,403);
 assert.equal((await worker.fetch(req(null,{method:"GET"}),cfg)).status,403);
 assert.equal(m.rows.length,0);assert.equal(m.provider().length,0);
});
test("database unavailable never requests a provider checkout",async t=>{
 const m=mock(t,{dbFail:true});assert.equal((await worker.fetch(req(),cfg)).status,503);assert.equal(m.provider().length,0);
});
test("provider rejects credentials, response never leaks data or confirms payment",async t=>{
 const m=mock(t,{upstreamStatus:403});const res=await worker.fetch(req(),cfg);assert.equal(res.status,502);const body=await res.json();assert.equal(body.status,"provider_rejected");assert.equal(m.rows[0].state,"rejected");assert(!JSON.stringify(body).includes("test-secret"));
});
test("invalid provider ID holds attempt and prevents duplicate creation",async t=>{
 const m=mock(t,{checkoutResponse:{id:"invalid",link:"https://sandbox.asaas.com.attacker.invalid/checkoutSession/show/"+checkoutId}});
 const res=await worker.fetch(req(),cfg);assert.equal(res.status,502);assert.equal(m.rows[0].state,"unknown");assert.equal((await worker.fetch(req(),cfg)).status,409);assert.equal(m.provider().length,1);
});

test("payment observation requires signed owner-bound attempt, matched checkout, amount and confirmed recurring payment; no access",async t=>{
 const m=mock(t,{payment:{checkoutSession:checkoutId,subscription:"sub_fixture",value:199.9,status:"RECEIVED",customer:"private-fixture"}});
 const created=await(await worker.fetch(req(),cfg)).json();
 const check=id=>new Request(PREVIEW_ORIGIN+"/api/comercial/checkout?scope=isolated&reconcile="+id,{headers:{authorization:"Bearer fixture"}});
 const verified=await(await worker.fetch(check(created.attempt.id),cfg)).json();
 assert.equal(verified.status,"payment_observed");assert.equal(verified.paymentConfirmed,true);assert.equal(verified.accessGranted,false);assert(!JSON.stringify(verified).includes("private-fixture"));
 const foreign=await worker.fetch(check(other),cfg);assert.equal(foreign.status,404);
 m.rows[0].amount_cents=1;const changed=await worker.fetch(check(created.attempt.id),cfg);assert.equal(changed.status,409);
 assert.equal(m.calls.filter(c=>c.url.includes("/v3/payments?")).length,1);
});
test("paid callback, wrong amount or unconfirmed status cannot grant or claim payment",async t=>{
 const m=mock(t,{payment:{checkoutSession:checkoutId,subscription:"sub_fixture",value:1,status:"RECEIVED"}});
 const created=await(await worker.fetch(req(),cfg)).json();
 const check=new Request(PREVIEW_ORIGIN+"/api/comercial/checkout?scope=isolated&reconcile="+created.attempt.id,{headers:{authorization:"Bearer fixture"}});
 const result=await(await worker.fetch(check,cfg)).json();
 assert.equal(result.paymentConfirmed,false);assert.equal(result.accessGranted,false);assert.equal(result.status,"payment_not_confirmed");
});

test("image error diagnostic uses only fixed labels and never returns provider secrets",async t=>{
 const m=mock(t,{upstreamStatus:400,providerError:{errors:[{code:"invalid_action",description:"Imagem: formato Base64 inválido, MIME PNG; tamanho e largura. test-secret CPF 12345678900"}]}});
 const response=await worker.fetch(req(),cfg);const data=await response.json();
 assert.equal(response.status,502);assert.equal(m.rows[0].state,"rejected");
 assert.match(data.message,/imagem do item/);assert.match(data.message,/codificação Base64/);assert.match(data.message,/tipo de imagem/);
 assert(!JSON.stringify(data).includes("test-secret"));assert(!JSON.stringify(data).includes("12345678900"));
});

test("only explicit unsupported-extension rejection allows a single no-image alternative under the same reservation",async t=>{
 const m=mock(t,{imageFallback:true});const res=await worker.fetch(req(),cfg);assert.equal(res.status,201);const data=await res.json();assert.equal(data.attempt.link,link);assert.equal(data.accessGranted,false);assert.equal(m.rows.length,1);assert.equal(m.provider().length,2);
 const [first,second]=m.provider().map(c=>JSON.parse(c.options.body));assert.equal(first.externalReference,second.externalReference);assert.equal(second.items[0].imageBase64,"");assert.equal(second.items[0].value,first.items[0].value);assert.deepEqual(second.subscription,first.subscription);
});

test("ID-only successful provider response generates a sandbox-only hosted link",async t=>{
 const m=mock(t,{checkoutResponse:{id:checkoutId}});const res=await worker.fetch(req(),cfg);assert.equal(res.status,201);const value=await res.json();assert.equal(value.attempt.link,"https://sandbox.asaas.com/checkoutSession/show?id="+checkoutId);assert.equal(value.accessGranted,false);assert.equal(m.rows[0].state,"ready");assert.equal(m.provider().length,1);
});
test("uses the provider ID for the fixed Sandbox URL and rejects invalid IDs, references and statuses",()=>{
 const ref="bd-sandbox-"+other;const result=checkoutLinkFromResponse({id:checkoutId,link:"https://asaas.com/checkoutSession/show?id="+checkoutId},ref);assert(validSandboxLink(result.link,checkoutId));
 assert.equal(checkoutLinkFromResponse({id:checkoutId,link:"https://asaas.com/checkoutSession/show?id="+other},ref).link,"https://sandbox.asaas.com/checkoutSession/show?id="+checkoutId);
 assert(!checkoutLinkFromResponse({id:"opaque-custom-id"},ref).link);
 assert(!checkoutLinkFromResponse({id:checkoutId,externalReference:"wrong"},ref).link);
 assert(!checkoutLinkFromResponse({id:checkoutId,status:"PAID"},ref).link);
});

 test("unrecognized provider URLs are never forwarded or persisted; use only authenticated response ID",async t=>{
 const bad="https://sandbox.asaas.com.attacker.invalid/checkoutSession/show/"+checkoutId+"?secret=fixture";
 const m=mock(t,{url:bad});
 const response=await worker.fetch(req(),cfg);assert.equal(response.status,201);
 const result=await response.json();
 const expected="https://sandbox.asaas.com/checkoutSession/show?id="+checkoutId;
 assert.equal(result.attempt.link,expected);assert.equal(m.rows[0].checkout_link,expected);
 assert.equal(result.accessGranted,false);assert.equal(result.attempt.paymentConfirmed,false);
 assert(!JSON.stringify(result).includes("attacker.invalid"));assert(!JSON.stringify(result).includes("secret=fixture"));
 assert.equal((await worker.fetch(req(),cfg)).status,200);assert.equal(m.provider().length,1);
});

test("server ledger secret required before a new checkout; read-only history still available",async t=>{
 const m=mock(t);
 for(const secret of [undefined,"","test-secret","sb_publishable_fixture","Bearer sb_secret_fixture_only"]){
  const result=await worker.fetch(req(),{...cfg,BD_SANDBOX_LIFECYCLE_DB_SECRET:secret});
  assert.equal(result.status,503);assert.equal((await result.json()).status,"ledger_unavailable");
 }
 assert.equal(m.rows.length,0);assert.equal(m.provider().length,0);
 assert.equal((await worker.fetch(req(null,{method:"GET",scope:"legacy"}),{...cfg,BD_SANDBOX_LIFECYCLE_DB_SECRET:undefined})).status,200);
});
test("server key is confined to isolated ledger requests and never returned or forwarded",async t=>{
 const m=mock(t);
 const result=await worker.fetch(req(),cfg);
 assert.equal(result.status,201);
 assert(!JSON.stringify(await result.json()).includes(ledgerFixture));
 for(const c of m.calls){
   if(c.url.includes(LIFECYCLE_PROJECT_REF+".supabase.co/rest/v1/bd_commercial_sandbox_checkouts")){assert.equal(c.options.headers.apikey,ledgerFixture);assert.equal(c.options.headers.authorization,undefined);}
   else assert(!JSON.stringify(c.options.headers).includes(ledgerFixture));
 }
});

 test("checkout paused by default, no write or provider call; read-only history remains available",async t=>{
 const m=mock(t);const env={...cfg,BD_SANDBOX_ISOLATED_CHECKOUT_ENABLED:undefined};
 const response=await worker.fetch(req(),env);assert.equal(response.status,503);assert.equal((await response.json()).status,"checkout_paused");assert.equal(m.provider().length,0);assert.equal(m.rows.length,0);
 const history=await(await worker.fetch(req(null,{method:"GET"}),env)).json();assert.equal(history.checkoutEnabled,false);assert.equal(history.ledgerSecretConfigured,true);
 });

 test("read-only server credential diagnostic distinguishes missing, legacy, malformed, rejected and accepted without provider or mutations",async t=>{
 const m=mock(t,{ledgerProbeStatus:403});
 for(const [key,status] of [[undefined,"missing"],["eyJfixture","legacy_format"],["wrong_fixture","invalid_format"],[ledgerFixture,"rejected"]]){
   const r=await(await worker.fetch(req(null,{method:"GET"}),{...cfg,BD_SANDBOX_LIFECYCLE_DB_SECRET:key})).json();assert.equal(r.ledgerSecretStatus,status);assert.equal(r.checkoutEnabled,false);assert(!JSON.stringify(r).includes(ledgerFixture));
 }
 const result=await worker.fetch(req(),cfg);assert.equal(result.status,503);assert.equal(m.rows.length,0);assert.equal(m.provider().length,0);
 });

test("expired signed checkout can be reconciled without reopening or creating another checkout",async t=>{
 const payment={checkoutSession:checkoutId,subscription:"sub_fixture",value:199.9,status:"RECEIVED"};
 const m=mock(t,{payment});
 const created=await(await worker.fetch(req(),cfg)).json();
 const row=m.rows[0];row.state="expired";row.expires_at=new Date(Date.now()-1000).toISOString();
 const history=await(await worker.fetch(req(null,{method:"GET"}),cfg)).json();
 assert.equal(history.attempts[0].state,"expired");
 assert.equal(history.attempts[0].reconcileAvailable,true);
 assert.equal(history.attempts[0].link,undefined);
 const before=m.calls.length;
 const check=new Request(PREVIEW_ORIGIN+"/api/comercial/checkout?scope=isolated&reconcile="+created.attempt.id,{headers:{authorization:"Bearer fixture"}});
 const observed=await(await worker.fetch(check,cfg)).json();
 assert.equal(observed.paymentConfirmed,true);
 assert.equal(observed.accessGranted,false);
 assert.equal(row.state,"expired");
 assert.equal(m.provider().length,1);
 assert(m.calls.slice(before).every(c=>["GET","HEAD",undefined].includes(c.options.method)));
 row.proof="tampered";
 const changed=await worker.fetch(check,cfg);assert.equal(changed.status,409);
 const historyAfter=await(await worker.fetch(req(null,{method:"GET"}),cfg)).json();
 assert.equal(historyAfter.attempts[0].reconcileAvailable,false);
 assert.equal(m.calls.filter(c=>c.url.includes("/v3/payments?")).length,1);
});
test("historical payment observations fail closed when the provider list is incomplete or ambiguous",async t=>{
 const paid={checkoutSession:checkoutId,subscription:"sub_fixture",value:199.9,status:"RECEIVED"};
 const list={object:"list",data:[paid],hasMore:true};
 const m=mock(t,{paymentList:list});
 const created=await(await worker.fetch(req(),cfg)).json();
 const check=new Request(PREVIEW_ORIGIN+"/api/comercial/checkout?scope=isolated&reconcile="+created.attempt.id,{headers:{authorization:"Bearer fixture"}});
 const incomplete=await(await worker.fetch(check,cfg)).json();
 assert.equal(incomplete.paymentConfirmed,false);assert.equal(incomplete.accessGranted,false);
 list.hasMore=false;list.data.push({...paid,status:"REFUNDED"});
 const ambiguous=await(await worker.fetch(check,cfg)).json();
 assert.equal(ambiguous.paymentConfirmed,false);assert.equal(ambiguous.accessGranted,false);
 list.data=[];const absent=await(await worker.fetch(check,cfg)).json();
 assert.equal(absent.paymentConfirmed,false);assert.match(absent.message,/Nenhuma cobrança/);
 assert.equal(m.provider().length,1);
});

test("legacy scope and clients with stale URLs cannot write even with flags enabled",async t=>{
 const m=mock(t);for(const scope of [null,"legacy","foreign"]){
  const r=await worker.fetch(req(undefined,{scope}),cfg);assert([400,403].includes(r.status));
 }
 assert.equal(m.calls.length,0);assert.equal(m.provider().length,0);
 const legacy=await(await worker.fetch(req(null,{method:"GET",scope:"legacy"}),cfg)).json();
 assert.equal(legacy.scope,"legacy");assert.equal(legacy.checkoutEnabled,false);assert.equal(legacy.ledgerSecretStatus,"read_only");
 assert(m.calls.every(c=>!c.url.includes(LIFECYCLE_PROJECT_REF)&&c.options.method!=="POST"&&c.options.method!=="PATCH"));
});
test("isolated checkout requires pinned project, distinct fixture identity and authorized live administrator",async t=>{
 const m=mock(t);
 for(const env of [
  {...cfg,BD_SANDBOX_LIFECYCLE_PROJECT_REF:"biqsdwzdkxdyqkzvaalr"},
  {...cfg,BD_SANDBOX_LIFECYCLE_PROJECT_REF:"foreignprojectfixture"},
  {...cfg,BD_SANDBOX_CHECKOUT_OWNER_ID:actor},
  {...cfg,BD_SANDBOX_CHECKOUT_ACTOR_ID:other},
  {...cfg,BD_SANDBOX_LIFECYCLE_DB_SECRET:cfg.BD_SANDBOX_LEDGER_SECRET}
 ]){
  assert([403,503].includes((await worker.fetch(req(),env)).status));
  assert([403,503].includes((await worker.fetch(req(null,{method:"GET"}),env)).status));
 }
 assert.equal(m.provider().length,0);assert.equal(m.rows.length,0);
 assert(m.calls.every(c=>!c.url.includes("/bd_commercial_sandbox_checkouts")));
});
test("valid historical signature permits consultation only; the old checkout link is never exposed",async t=>{
 const row={id:other,owner_id:actor,plan_id:"profissional",period:"monthly",amount_cents:19990,state:"ready",checkout_id:checkoutId,checkout_link:link,created_at:new Date().toISOString(),expires_at:new Date(Date.now()+3900000).toISOString()};
 const derived=hkdfSync("sha256","test-secret","BLAST-DESIGN:ASAAS:SANDBOX","checkout-record-v1",32);
 row.proof=createHmac("sha256",derived).update(JSON.stringify([row.owner_id,row.id,row.plan_id,row.period,row.amount_cents,row.checkout_id,row.checkout_link])).digest("hex");
 const m=mock(t,{legacyRows:[row]});
 const h=await(await worker.fetch(req(null,{method:"GET",scope:"legacy"}),cfg)).json();
 assert.equal(h.attempts.length,1);assert.equal(h.attempts[0].reconcileAvailable,true);assert.equal(h.attempts[0].link,undefined);
 const check=new Request(PREVIEW_ORIGIN+"/api/comercial/checkout?scope=legacy&reconcile="+row.id,{headers:{authorization:"Bearer fixture"}});
 assert.equal((await worker.fetch(check,cfg)).status,200);assert.equal(m.provider().length,0);
 assert(m.calls.filter(x=>x.url.includes("bd_commercial_sandbox_checkouts")).every(x=>x.options.method==="GET"&&!x.url.includes(LIFECYCLE_PROJECT_REF)));
});
test("expired uncertain isolated attempt is held for review, not silently recreated",async t=>{
 const m=mock(t);assert.equal((await worker.fetch(req(),cfg)).status,201);
 m.rows[0].expires_at=new Date(Date.now()-1000).toISOString();
 const again=await worker.fetch(req(),cfg);assert.equal(again.status,409);
 assert.equal((await again.json()).status,"attempt_review_required");assert.equal(m.provider().length,1);assert.equal(m.rows.length,1);
 assert.equal(m.rows[0].state,"ready");
});

test("isolated signed checkout observes paid unique subscription only via exact provider external reference",async t=>{
 let reference,sub={id:"sub_test",status:"ACTIVE",deleted:false,billingType:"CREDIT_CARD",cycle:"MONTHLY",value:199.9};
 const payment={id:"pay_test",subscription:"sub_test",value:199.9,status:"CONFIRMED",deleted:false};
 const m=mock(t,{subscriptionList:u=>{reference=u.searchParams.get("externalReference");return {object:"list",hasMore:false,data:[{...sub,externalReference:reference}]};},subscriptionPayments:u=>{assert.equal(u.searchParams.get("subscription"),sub.id);return {object:"list",hasMore:false,data:[payment]};}});
 const created=await(await worker.fetch(req(),cfg)).json();
 const check=new Request(PREVIEW_ORIGIN+"/api/comercial/checkout?scope=isolated&reconcile="+created.attempt.id,{headers:{authorization:"Bearer fixture"}});
 const body=await(await worker.fetch(check,cfg)).json();
 assert.equal(reference,"bd-sandbox-"+created.attempt.id);assert.equal(body.paymentConfirmed,true);assert.equal(body.accessGranted,false);assert.equal(m.rows[0].state,"ready");
 payment.checkoutSession=other;assert.equal((await(await worker.fetch(check,cfg)).json()).paymentConfirmed,false);
 delete payment.checkoutSession;sub.cycle="YEARLY";assert.equal((await(await worker.fetch(check,cfg)).json()).paymentConfirmed,false);
});
test("fallback refuses mismatching external reference and ambiguous subscription list",async t=>{
 let list={object:"list",hasMore:false,data:[{id:"sub_test",externalReference:"other",status:"ACTIVE",deleted:false,billingType:"CREDIT_CARD",cycle:"MONTHLY",value:199.9}]};
 const m=mock(t,{subscriptionList:list});
 const created=await(await worker.fetch(req(),cfg)).json();
 const check=new Request(PREVIEW_ORIGIN+"/api/comercial/checkout?scope=isolated&reconcile="+created.attempt.id,{headers:{authorization:"Bearer fixture"}});
 assert.equal((await(await worker.fetch(check,cfg)).json()).paymentConfirmed,false);
 list.data[0].externalReference="bd-sandbox-"+created.attempt.id;list.data.push({...list.data[0],id:"sub_other"});
 assert.equal((await(await worker.fetch(check,cfg)).json()).paymentConfirmed,false);
 assert.equal(m.calls.filter(c=>c.url.includes("/v3/payments?subscription=")).length,0);
});
