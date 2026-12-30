import {test} from "node:test";
import assert from "node:assert/strict";
import {createServiceRequest,requestRows,serviceRequestHtml,REQUEST_RESOURCES} from "../src/service-request.js";
const opts={id:"abc123456789000",projectId:"p1",projectName:"Projeto A",fields:{data:"2026-12-30",responsavel:"Operador",prestador:"",referenciaTecnica:"",situacao:"Rascunho"},now:"2026-12-30T12:00:00Z"};
const esc=v=>String(v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
test("catalogue is administrative only, empty and zero quantities omitted, arbitrary rows rejected",()=>{
 const r=createServiceRequest({...opts,resources:{epi:"2",agua:"0",apoio:"",unrecognized:"99"}});
 assert.deepEqual(r.recursos,{epi:2});assert.equal(requestRows(r).length,1);
 assert.ok(REQUEST_RESOURCES.length>=10);assert.equal(r._projectId,"p1");assert.match(r.codigo,/^PED-/);
 for(const q of ["-1","2.5","NaN","100001"])assert.throws(()=>createServiceRequest({...opts,resources:{epi:q}}),/Quantidade inválida/);
});
test("per-project identity and valid date; forwarded status requires documentary reference",()=>{
 assert.throws(()=>createServiceRequest({...opts,fields:{...opts.fields,data:"2026-02-31"}}));
 assert.throws(()=>createServiceRequest({...opts,fields:{...opts.fields,situacao:"Encaminhado"}}));
 const saved=createServiceRequest(opts);
 assert.throws(()=>createServiceRequest({...opts,projectId:"p2",previous:saved}));
 const edited=createServiceRequest({...opts,previous:saved,fields:{...opts.fields,situacao:"Encaminhado",prestador:"Empresa",referenciaTecnica:"REF-001"},now:"2026-12-31T12:00:00Z"});
 assert.equal(edited.codigo,saved.codigo);assert.equal(edited.criadoEm,saved.criadoEm);assert.notEqual(edited.atualizadoEm,saved.atualizadoEm);
});
test("PDF includes only nonzero saved resources, no empty or fabricated rows and escapes text",()=>{
 const r=createServiceRequest({...opts,fields:{...opts.fields,observacoes:"<texto>"},resources:{epi:"2",agua:"0"}});
 const html=serviceRequestHtml(r,esc,"Projeto A");
 assert.match(html,/Projeto A/);assert.match(html,/Kit de EPI/);assert.match(html,/&lt;texto&gt;/);assert.doesNotMatch(html,/Água potável|<texto>/);assert.match(html,/Não constitui pedido de aquisição/);
});
