import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const js=readFileSync(new URL("../src/croqui.js",import.meta.url),"utf8");
const css=readFileSync(new URL("../src/style.css",import.meta.url),"utf8");
test("controles de apresentação têm rótulos consistentes e estado acessível",()=>{
 assert.match(js,/id="zoom3d-menos">− Afastar/);
 assert.match(js,/id="zoom3d-mais">＋ Aproximar/);
 assert.match(js,/id="alternar-rotulos-3d" aria-pressed="false"/);
 assert.match(js,/id="tela-cheia-3d" aria-pressed="false"/);
 assert.match(js,/e.key==="Escape"/);
});
test("tela cheia e visibilidade são limitadas à apresentação 3D",()=>{
 assert.match(css,/#vista-3d\.bd-3d-expanded\{position:fixed;inset:0/);
 assert.match(css,/#vista-3d\.bd-3d-hide-labels svg \[data-hole-3d\] text\{display:none\}/);
 assert.match(css,/#vista-3d \.bd-actions \.bd-btn\{min-height:40px;white-space:normal/);
 assert.match(css,/@media\(max-width:560px\)/);
});

test("a área gráfica é enquadrada pelos limites projetados e a ampliação não altera a projeção",()=>{
 assert.match(js,/svg\.setAttribute\("viewBox",`\$\{vx\} \$\{vy\} \$\{vw\} \$\{vh\}`\)/);
 assert.match(js,/svg\.style\.setProperty\("--bd-view-width"/);
 assert.match(js,/modelo3d\?\.style\.removeProperty\("--bd-view-width"\)/);
 assert.match(css,/width:var\(--bd-view-width,100%\)!important/);
});
