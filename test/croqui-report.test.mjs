import test from "node:test";
import assert from "node:assert/strict";
import {croquiReportHtml,CROQUI_REPORT_CSS} from "../src/croqui-report.js";
const furos=Array.from({length:415},(_,i)=>({id:i+1,linha:"L",posicao:i+1,prevista:"",executada:"",categoria:"normal",status:"Pendente",observacao:i===414?"Registro completo "+("observação longa ".repeat(12)):""}));
const fixture={campos:{unidade:"Unidade de teste",bancada:"<Bancada>",data:"2026-12-30",codigo:"DOC-01",observacoes:"Linha 1\nLinha 2"},furos,categorias:{normal:{nome:"Normal",cor:"#cccccc"}},produtos:[{nome:"Produto A",quantidade:4,unidade:"Pç"},{nome:"Produto B",quantidade:8.5,unidade:"kg"}],metricas:{},svg2d:'<svg viewBox="0 0 100 100"></svg>',title:"Relatório de teste"};
test("report maintains each one of 415 IDs exactly once in the individual grid",()=>{
 const html=croquiReportHtml(fixture);
 assert.equal((html.match(/data-report-hole="/g)||[]).length,415);
 const ids=[...html.matchAll(/data-report-hole="(\d+)"/g)].map(m=>Number(m[1]));
 assert.deepEqual(ids,Array.from({length:415},(_,i)=>i+1));
 assert.equal((html.match(/data-individual-table/g)||[]).length,1);
 assert.match(html,/thead\{display:table-header-group\}/);
 assert.match(html,/data-observation-hole="415"/);
 assert.match(html,/Consultar observação do furo 415/);
 assert.match(html,/Registro completo observação longa/);
});
test("report uses labeled cards and separate product name, quantity and unit cells",()=>{
 const html=croquiReportHtml(fixture);
 assert.match(html,/data-report-page="overview"/);
 assert.match(html,/data-report-page="technical"/);
 assert.match(html,/card-label">Total de furos<\/span><strong class="card-value">415/);
 assert.match(html,/data-product-row="0"><td>Produto A<\/td><td class="numeric">4<\/td><td class="numeric">Pç<\/td>/);
 assert.match(html,/data-product-row="1"><td>Produto B<\/td><td class="numeric">8,5<\/td><td class="numeric">kg<\/td>/);
 assert.match(html,/30\/12\/2026/);
 assert.match(html,/&lt;Bancada&gt;/);
 assert(!html.includes("BLAST DESIGN"));
 assert(!html.includes('class="summary"'));
 assert.match(CROQUI_REPORT_CSS,/grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
});
test("empty fields remain distinguishable from recorded zero and print preserves long observations",()=>{
 const html=croquiReportHtml({campos:{},furos:[{id:1,prevista:0,executada:"",observacao:"<script>alert(1)</script>"}]});
 assert.match(html,/data-report-hole="1".*?class="numeric">0,00<\/td><td class="numeric">—<\/td>/);
 assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
 assert(!html.includes("<script>"));
 assert.match(html,/Nenhum produto registrado/);
});
