import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

const url = "https://example.test/api/fragmentacao";
const json = (data, status=200) => new Response(JSON.stringify(data), {status,headers:{"content-type":"application/json"}});
const request = path => new Request(url + path, {headers:{authorization:"Bearer test-session"}});
function mockFetch(t, handler) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url:String(url), options });
    if (String(url).includes("/auth/v1/user")) return json({id:"test-user"});
    if (String(url).includes("/rest/v1/bd_profiles")) return json([{role:"admin",active:true}]);
    return handler(url, options);
  });
  return calls;
}
function photoRequest() {
  const form = new FormData();
  // Fixture only. No physical image or real AI result is implied by this unit test.
  form.append("image", new Blob([new Uint8Array(22000)], {type:"image/jpeg"}), "fixture.jpg");
  form.append("metadata", JSON.stringify({imageWidth:640,imageHeight:640}));
  return new Request(url+"/segment", {method:"POST",headers:{authorization:"Bearer test-session"},body:form});
}

test("Worker routes API and forwards only non-API requests to static assets", async () => {
  const env = {ASSETS:{fetch:async()=>new Response("asset")}};
  assert.equal((await worker.fetch(new Request(url+"/health"),env)).status,401);
  assert.equal((await worker.fetch(new Request(url+"/unknown"),env)).status,404);
  assert.equal((await worker.fetch(new Request(url+"/segment"),env)).status,405);
  assert.equal(await (await worker.fetch(new Request("https://example.test/"),env)).text(),"asset");
});

test("health identifies missing and present secret without claiming real inference", async t => {
  const calls = mockFetch(t,()=>{throw new Error("health should not call Roboflow");});
  const absent = await (await worker.fetch(request("/health"),{})).json();
  assert.equal(absent.configured,false);
  assert.equal(absent.status,"missing_secret");
  const configured = await (await worker.fetch(request("/health"),{ROBOFLOW_API_KEY:"fixture-key"})).json();
  assert.equal(configured.configured,true);
  assert.equal(configured.inferenceVerified,false);
  assert.equal(configured.status,"configured_unverified");
  assert.equal(JSON.stringify(configured).includes("fixture-key"),false);
  assert.equal(calls.length,4);
});

test("segment sends private key only to fixed SAM3 endpoint and parses real API contract", async t => {
  const calls = mockFetch(t,()=>json({inference_id:"fixture-id",resolved_model:{model_id:"sam3/sam3_final"},prompt_results:[{predictions:[{format:"polygon",confidence:.9,masks:[[[2,2],[20,2],[20,20]]]}]}]}));
  const response = await worker.fetch(photoRequest(),{ROBOFLOW_API_KEY:"fixture-key"});
  assert.equal(response.status,200);
  const data=await response.json();
  assert.equal(data.instances.length,1);
  assert.equal(data.inferenceId,"fixture-id");
  assert.equal(data.instances[0].reviewRequired,true);
  assert.equal(JSON.stringify(data).includes("fixture-key"),false);
  const upstream=calls[2];
  assert.equal(upstream.url,"https://serverless.roboflow.com/sam3/concept_segment");
  assert.equal(upstream.options.headers.Authorization,"Bearer fixture-key");
  assert.equal(upstream.options.redirect,"manual");
  const body=JSON.parse(upstream.options.body);
  assert.equal(body.model_id,"sam3/sam3_final");
  assert.equal(body.format,"polygon");
});

test("missing secret blocks inference; rejected key does not leak upstream body", async t => {
  const calls = mockFetch(t,()=>json({error:"fixture-key"},401));
  assert.equal((await worker.fetch(photoRequest(),{})).status,503);
  assert.equal(calls.length,2);
  const response = await worker.fetch(photoRequest(),{ROBOFLOW_API_KEY:"fixture-key"});
  assert.equal(response.status,502);
  const data=await response.json();
  assert.match(data.error,/401/);
  assert.equal(JSON.stringify(data).includes("fixture-key"),false);
});


test("Roboflow redirects are rejected without forwarding credentials or exposing location", async t => {
  const calls = mockFetch(t,()=>new Response(null,{status:307,headers:{location:"https://unexpected.example/fixture-key"}}));
  const response=await worker.fetch(photoRequest(),{ROBOFLOW_API_KEY:"fixture-key"});
  assert.equal(response.status,502);
  const data=await response.json();
  assert.equal(data.code,"UPSTREAM_REDIRECT");
  assert.equal(calls.length,3);
  assert.equal(calls[2].options.redirect,"manual");
  assert.equal(JSON.stringify(data).includes("fixture-key"),false);
  assert.equal(JSON.stringify(data).includes("unexpected.example"),false);
});

test("Roboflow network failure is sanitized", async t => {
  mockFetch(t,()=>{throw new TypeError("fixture-key");});
  const response=await worker.fetch(photoRequest(),{ROBOFLOW_API_KEY:"fixture-key"});
  assert.equal(response.status,502);
  const data=await response.json();
  assert.equal(data.code,"UPSTREAM_CONNECTION");
  assert.equal(JSON.stringify(data).includes("fixture-key"),false);
});

test("Roboflow timeout is reported separately", async t => {
  mockFetch(t,()=>{throw new DOMException("fixture-key","TimeoutError");});
  const response=await worker.fetch(photoRequest(),{ROBOFLOW_API_KEY:"fixture-key"});
  assert.equal(response.status,504);
  const data=await response.json();
  assert.equal(data.code,"UPSTREAM_TIMEOUT");
  assert.equal(JSON.stringify(data).includes("fixture-key"),false);
});
