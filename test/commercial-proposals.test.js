import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {PLANS,quotePlan} from "../src/commercial-plans.js";
test("proposed monthly and annual prices remain exact integer cents",()=>{
 assert.deepEqual(PLANS.map(p=>p.monthlyCents),[19990,79990,249990]);
 assert.deepEqual(PLANS.map(p=>quotePlan(p.id,"annual").totalCents),[203898,815898,2549898]);
 assert.throws(()=>quotePlan("unknown"));assert.throws(()=>quotePlan("profissional","weekly"));
});
test("informational release has no provider endpoint, session, payment or checkout controls",()=>{
 const ui=readFileSync(new URL("../src/commercial-ui.js",import.meta.url),"utf8");
 const html=readFileSync(new URL("../planos.html",import.meta.url),"utf8");
 assert.doesNotMatch(ui,/\bfetch\s*\(|supabase|asaas|checkout|\/api\//i);
 assert.doesNotMatch(html,/checkout|asaas|<form/i);
 assert.match(html,/Nenhum pagamento ou assinatura/);
});

test("menu and login use direct navigation to canonical public plans",()=>{
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 const main=readFileSync(new URL("../src/main.js",import.meta.url),"utf8");
 assert.match(html,/<a id="open-commercial-plans" href="\/planos" hidden>/);
 assert.match(main,/href="\/planos"[^>]*>Conheça as propostas de planos/);
 assert.doesNotMatch(main,/commercialLink\.onclick/);
});
