import test from "node:test";
import assert from "node:assert/strict";
import {reportScopeRecords, reportPhotos, hasCroquiEvidence, REPORT_PRINT_CSS} from "../src/report-presentation.js";

const esc = value => String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const project = {_id:"p1", nome:"Teste"};
const other = {_id:"p2", nome:"Outro"};
test("escopo vinculado não inclui registros de outro projeto nem sem vínculo", () => {
  const rows = [{_projectId:"p1"}, {_projectId:"p2"}, {}];
  assert.deepEqual(reportScopeRecords(rows,project,[project,other],"Equipe"), [rows[0]]);
  assert.deepEqual(reportScopeRecords(rows,null,[project,other],"Equipe"), rows);
});
test("vínculo histórico por nome é limitado a bancada sem vínculo e nome único", () => {
  const rows = [{projeto:"Teste"}, {_projectId:"p2",projeto:"Teste"}, {_projectId:"p1"}];
  assert.deepEqual(reportScopeRecords(rows,project,[project,other],"Bancadas"), [rows[0],rows[2]]);
  assert.deepEqual(reportScopeRecords(rows,project,[project,{...other,nome:"Teste"}],"Bancadas"), [rows[2]]);
});
test("galeria imprime imagens de dados e legenda escapada; sinaliza anexo indisponível", () => {
  const html=reportPhotos([{nome:'<foto>',data:"data:image/jpeg;base64,AAAA"},{data:'https://exemplo.invalid/img'},{data:'data:image/jpeg;base64,AAAA" onerror="x'}],"Projeto",esc);
  assert.match(html, /src="data:image\/jpeg;base64,AAAA"/);
  assert.match(html,/&lt;foto&gt;/);
  assert.match(html,/2 anexo/);
  assert.doesNotMatch(html,/onerror=|exemplo\.invalid/);
  assert.equal(reportPhotos([],"Projeto",esc),"");
});
test("croqui sem registros fica fora do documento; evidências existentes são preservadas", () => {
  assert.equal(hasCroquiEvidence({}),false);
  assert.equal(hasCroquiEvidence({campos:{x:""},furos:[]}),false);
  assert.equal(hasCroquiEvidence({fotosCarregamento:[{}]}),true);
  assert.equal(hasCroquiEvidence({campos:{observacao:"Registro"}}),true);
});
test("folha permite quebrar registros longos e preserva blocos de foto", () => {
  assert.match(REPORT_PRINT_CSS,/\.record\{[^}]*break-inside:auto/);
  assert.match(REPORT_PRINT_CSS,/\.photos figure\{[^}]*break-inside:avoid/);
  assert.doesNotMatch(REPORT_PRINT_CSS,/break-before:page/);
});
