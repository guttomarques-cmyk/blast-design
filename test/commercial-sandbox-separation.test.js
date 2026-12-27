import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {isSandboxOrigin,PREVIEW_ORIGIN,LAB_PATH} from "../src/commercial-sandbox-origin.js";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("only the explicitly authorized preview can access the lab",()=>{
 assert(isSandboxOrigin(PREVIEW_ORIGIN));
 for(const host of ["https://blast-design-br.pages.dev","https://blast-design.pages.dev",PREVIEW_ORIGIN+".example.test","http://"+new URL(PREVIEW_ORIGIN).host,"https://other-preview.blast-design-br.pages.dev",null])assert(!isSandboxOrigin(host));
 assert.equal(LAB_PATH,"/homologacao-comercial");
});
test("public proposals remain independent; administrative lab is opt-in and lazily loaded",()=>{
 assert.doesNotMatch(read("planos.html"),/sandbox|checkout|homologacao-comercial/i);
 assert.doesNotMatch(read("src/commercial-ui.js"),/sandbox|supabase|checkout|fetch\s*\(/i);
 const entry=read("src/commercial-sandbox-entry.js");
 assert.match(entry,/if\(isSandboxOrigin\(location.origin\)\)\s*\{\s*import\("\.\/commercial-sandbox-ui.js"\)/);
 assert.match(read("homologacao-comercial.html"),/id="lab-content" hidden/);
 assert.match(read("vite.config.js"),/includeSandboxLab\s*\?\s*\{sandboxLab:/);
});
