import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {bulkFinalReportKeys,selectFinalReportChoices} from "../src/final-report-selection.js";
import {geotechnicalGlossary,GEO_FIELDS} from "../src/geotechnical-characterization.js";
import {searchDocuments} from "../src/legal-catalog.js";
import {qualityRecord} from "../src/quality-inspection.js";
const source=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("bulk final-report selection excludes draft and all archived drawings",()=>{
 const choices=[{kind:"record",key:"saved-1"},{kind:"archive",key:"archived-1"},{kind:"draft",key:"current"},{kind:"record",key:"saved-2"}];
 assert.deepEqual(bulkFinalReportKeys(choices),["saved-1","saved-2"]);
 assert.equal(selectFinalReportChoices(choices,["archived-1"])[0].kind,"archive");
 assert.match(source("src/main.js"),/bulkFinalReportKeys\(choices\)/);
 assert.match(source("src/main.js"),/Croquis disponíveis — seleção individual/);
});
test("geotechnical glossary is alphabetic, includes every field and does not invent units",()=>{
 const glossary=geotechnicalGlossary();
 assert.equal(glossary.length,Object.keys(GEO_FIELDS).length);
 assert.deepEqual(glossary.map(x=>x.label),glossary.map(x=>x.label).sort((a,b)=>a.localeCompare(b,"pt-BR")));
 assert.equal(glossary.find(x=>x.key==="rqdObservado").unit,"%");
 assert.equal(glossary.find(x=>x.key==="ucsObservada").unit,"MPa");
 assert(glossary.every(x=>x.help===GEO_FIELDS[x.key].help));
});
test("favorites and offline folders filter across groups without mixing documents",()=>{
 const favorites=new Set(["nr-22","colog-147"]),saved=new Set(["nr-22","nr-19"]);
 assert.deepEqual(searchDocuments({group:"favorites",favorites}).map(x=>x.id).sort(),["colog-147","nr-22"]);
 assert.deepEqual(searchDocuments({group:"offline",saved}).map(x=>x.id).sort(),["nr-19","nr-22"]);
 assert.deepEqual(searchDocuments({group:"favorites",favorites,offlineOnly:true,saved}).map(x=>x.id),["nr-22"]);
});
test("quality inspection rejects non-calendar dates instead of storing invalid values",()=>{
 const make=data=>qualityRecord({id:"example",scope:"project-test",fields:{bancada:"Área de teste",responsavel:"Responsável",data,observacoes:"Observação"},checks:{},units:[],issues:[],photos:[]});
 assert.throws(()=>make("2026-02-30"),/data/);
 assert.throws(()=>make("2026-13-01"),/data/);
 assert.equal(make("2024-02-29").data,"2024-02-29");
});
test("croqui 3D offers a persistent exit without altering geometry",()=>{
 const js=source("src/croqui.js"),css=source("src/workspace-polish.css");
 assert.match(js,/id="sair-tela-cheia-3d"/);assert.match(js,/\("sair-tela-cheia-3d"\)\.onclick=\(\)=>\{sairTelaCheia3d\(\)/);
 assert.match(css,/\.bd-3d-expanded \.bd-3d-closebar\{[^}]*position:sticky/);
});
test("croqui color and category labels are bounded and escaped before rendering",()=>{
 const js=source("src/croqui.js");
 assert.match(js,/\^#\[0-9a-f\]\{6\}\$/);
 assert.match(js,/carregarCategorias\(d\.categorias\)/);
 assert.match(js,/\$\{esc\(v\.nome\)\}: \$\{furos\.filter/);
 assert.doesNotMatch(js,/Object\.assign\(CATEGORIAS,d\.categorias\)/);
});
test("fragmentation overlays use a contrasting stroke and readable numeric labels",()=>{
 const js=source("src/engenharia-fragmentacao-ui.js");
 assert.match(js,/strokeStyle="#101518"; ctx\.lineWidth=6/);
 assert.match(js,/ctx\.strokeText\(label/);
 assert.match(js,/ctx\.fillText\(label/);
});
test("attendance count includes operation date and distinguishes unsaved selection",()=>{
 const js=source("src/team-attendance.js");
 assert.match(js,/Registro salvo":" · Seleção atual/);
 assert.match(js,/date\.value\.split\("-"\)\.reverse\(\)/);
});
