import test from "node:test";
import assert from "node:assert/strict";
import {POST_MODULE,postRecord} from "../src/post-blast-inspection.js";
import {moduleRecordHtml,moduleReportHtml} from "../src/module-report.js";
test("PDF pós-detonação registra datas distintas, limitações, ocorrência, revisão e fotografia",()=>{
 const r=postRecord({id:"post-1",scope:"p",fields:{bancada:"B-01",data:"2026-12-01",dataInspecao:"2026-12-02",responsavel:"<inspetor>",abrangencia:"Trecho A"},observations:{piso:{state:"issue",value:"Irregular",detail:"Registro sintético"}},issues:[{id:"i1",categoria:"piso",descricao:"Ocorrência sintética",prioridade:"medium",state:"open"}],photos:[{nome:"<foto>",data:"data:image/png;base64,AAAA"}]});
 const html=moduleReportHtml({sections:[{name:POST_MODULE,records:[r]}]});
 for(const v of ["2026-12-01","2026-12-02","Não avaliado","Irregular","Ocorrência sintética","Histórico de revisões","&lt;inspetor&gt;","&lt;foto&gt;","não constituem liberação operacional"])assert.ok(html.includes(v),v);
 assert.equal(html.includes("<inspetor>"),false);assert.ok(html.includes('src="data:image/png;base64,AAAA"'));
 assert.match(moduleRecordHtml(POST_MODULE,{fragmentacao:"Não avaliada"}),/modelo anterior preservado/);
});
