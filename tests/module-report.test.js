import {test} from "node:test";
import assert from "node:assert/strict";
import {moduleReportHtml,reportTable} from "../src/module-report.js";
import {reportScopeRecords} from "../src/report-presentation.js";

test("PDF individual contains only selected saved records and project context",()=>{
 const projects=[{_id:"a",nome:"Projeto A"},{_id:"b",nome:"Projeto B"}];
 const records=[{_id:"r1",_projectId:"a",codigo:"A-001",frente:"Frente A"},{_id:"r2",_projectId:"b",codigo:"B-001",frente:"Frente B"}];
 const html=moduleReportHtml({title:"Relatório · Bancadas",project:projects[0],sections:[{name:"Bancadas",records:reportScopeRecords(records,projects[0],projects,"Bancadas"),fields:[["frente","Frente / setor"]]}]});
 assert.match(html,/Projeto A/);assert.match(html,/A-001/);assert.match(html,/Frente \/ setor/);
 assert.doesNotMatch(html,/B-001|Frente B|Projeto B|Gestão de Custos|Conclusão e parecer técnico/);
 assert.equal((html.match(/data-report-module=/g)||[]).length,1);
});
test("PDF includes safe image attachments; private keys and binary strings are not rendered as cells",()=>{
 const photo={nome:"foto-sintetica.png",data:"data:image/png;base64,AAAA"};
 const html=moduleReportHtml({title:"Relatório",sections:[{name:"Projetos",records:[{nome:"<script>alert(1)</script>",_private:"SEGREDO",fotos:[photo],imageData:photo.data,meta:{token:"NAO"} }]}]});
 assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>|SEGREDO|NAO/);
 assert.equal((html.match(/src="data:image\/png;base64,AAAA"/g)||[]).length,1);
 assert.equal((html.match(/foto-sintetica.png/g)||[]).length,1);
});
test("report table retains zero and saved calculated scalar fields",()=>{
 const html=reportTable({vazio:"",custoTotalApurado:0,custoApuracaoCompleta:"Parcial",observacoes:"Linha 1\nLinha 2"});
 assert.match(html,/Custo total apurado \(R\$\)/);assert.match(html,/>0<\/td>/);
 assert.match(html,/Linha 1<br>Linha 2/);assert.doesNotMatch(html,/Vazio/);
});
test("consolidated report can combine explicitly supplied sections with conclusion and no unrelated data",()=>{
 const html=moduleReportHtml({title:"RELATÓRIO TÉCNICO",scopeLabel:"Projeto A",sections:[{name:"Bancadas",records:[]},{name:"Sismografia",records:[{bancada:"Teste"}]}],conclusion:"Revisão pendente"});
 assert.match(html,/Nenhum registro salvo neste módulo/);assert.match(html,/Sismografia/);assert.match(html,/Conclusão e parecer técnico/);assert.match(html,/Revisão pendente/);assert.doesNotMatch(html,/Gestão de Custos/);
});
