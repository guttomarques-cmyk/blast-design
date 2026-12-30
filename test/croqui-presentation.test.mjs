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
 assert.match(css,/#vista-3d\.bd-3d-hide-labels svg \[data-label-layer-3d\]\{display:none\}/);
 assert.match(css,/#vista-3d \.bd-actions \.bd-btn\{min-height:40px;white-space:normal/);
 assert.match(css,/@media\(max-width:560px\)/);
});

test("a área gráfica é enquadrada pelos limites projetados e a ampliação não altera a projeção",()=>{
 assert.match(js,/svg\.setAttribute\("viewBox",`\$\{vx\} \$\{vy\} \$\{vw\} \$\{vh\}`\)/);
 assert.match(js,/svg\.style\.setProperty\("--bd-view-width"/);
 assert.match(js,/modelo3d\?\.style\.removeProperty\("--bd-view-width"\)/);
 assert.match(css,/width:var\(--bd-view-width,100%\)!important/);
});

test("identification is independent from the 3D geometry and zoom can reveal the complete numbering",()=>{
 assert.match(js,/id="buscar-furo-3d"/);
 assert.match(js,/id="todos-rotulos-3d"/);
 assert.match(js,/layoutCroquiLabels\(anchors,box,scale,focus\)/);
 assert.match(js,/data-label-layer-3d/);
 assert.match(js,/data-focused-3d/);
 assert.match(css,/#vista-3d:not\(\.bd-3d-expanded\) \.bd-3d-wrap\{max-height:65vh\}/);
});
