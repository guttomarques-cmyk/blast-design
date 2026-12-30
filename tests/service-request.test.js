import {test} from "node:test";
import assert from "node:assert/strict";
import {createServiceRequest,requestRows,serviceRequestHtml,REQUEST_RESOURCES,normalizeRequestDocuments,DOCUMENT_LIMIT_BYTES} from "../src/service-request.js";
const opts={id:"abc123456789000",projectId:"p1",projectName:"Projeto A",fields:{data:"2026-12-30",responsavel:"Operador",prestador:"",referenciaTecnica:"",situacao:"Rascunho"},now:"2026-12-30T12:00:00Z"};
const esc=v=>String(v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
test("catalogue is administrative only, empty and zero quantities omitted, arbitrary rows rejected",()=>{
 const r=createServiceRequest({...opts,resources:{epi:"2",agua:"0",apoio:"",unrecognized:"99"}});
 assert.deepEqual(r.recursos,{epi:2});assert.equal(requestRows(r).length,1);
 assert.ok(REQUEST_RESOURCES.length>=10);assert.equal(r._projectId,"p1");assert.match(r.codigo,/^PED-/);
 for(const q of ["-1","2.5","NaN","100001"])assert.throws(()=>createServiceRequest({...opts,resources:{epi:q}}),/Quantidade inválida/);
});
test("historical identity and valid date; forwarded status requires provider",()=>{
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

test("standalone request before any project, date or technical documentation",()=>{
 const fields={cliente:"Cliente teste",unidade:"Unidade A",responsavel:"Solicitante",situacao:"Rascunho"};
 const r=createServiceRequest({id:"standalone1",fields,resources:{epi:"2"}});
 assert.equal(r._projectId,null);assert.ok(!r.projeto);assert.equal(r.data,"");assert.equal(r.cliente,"Cliente teste");
 assert.throws(()=>createServiceRequest({id:"standalone2",fields:{...fields,cliente:""}}),/cliente/i);
 const forwarded=createServiceRequest({id:"standalone1",previous:r,fields:{...fields,prestador:"Empresa",situacao:"Encaminhado"}});
 assert.equal(forwarded._projectId,null);assert.equal(forwarded.referenciaTecnica,"");
 const html=serviceRequestHtml(r,esc);
 assert.match(html,/Cliente teste/);assert.match(html,/Unidade A/);assert.match(html,/A definir/);assert.doesNotMatch(html,/Projeto vinculado/);
});

const documentFields={cliente:"Cliente teste",responsavel:"Solicitante",situacao:"Rascunho",referenciaTecnica:"SOL-012",dataPedidoOriginal:"2026-12-20",referenciaRecebimento:"REC-034",dataRecebimento:"2026-12-21"};
const original=(nome,text="%PDF-1.4\n%%EOF")=>({nome,data:Buffer.from(text).toString("base64")});
test("internal records preserve original document references and attachment bytes separately",()=>{
 const documents={solicitacao:original("original.pdf"),recebimento:original("recebimento.pdf")};
 const r=createServiceRequest({id:"docs1",fields:documentFields,documents,now:"2026-12-30T12:00:00Z"});
 assert.equal(r._projectId,null);assert.equal(r.referenciaRecebimento,"REC-034");assert.equal(r.dataPedidoOriginal,"2026-12-20");
 assert.equal(r.documentosInternos.solicitacao.data,documents.solicitacao.data);
 const updated=createServiceRequest({id:"docs1",previous:r,fields:documentFields,now:"2026-12-30T12:00:00Z"});
 assert.deepEqual(updated.documentosInternos,r.documentosInternos);
 const html=serviceRequestHtml(r,esc);
 for(const label of ["SOL-012","REC-034","original.pdf","recebimento.pdf","Registro interno de documentos"])assert.ok(html.includes(label));
 assert.ok(!html.includes(documents.solicitacao.data));assert.doesNotMatch(html,/iframe|data:application/);
 const removed=createServiceRequest({id:"docs1",previous:r,fields:documentFields,documents:{recebimento:documents.recebimento},now:"2026-12-30T12:00:00Z"});
 assert.deepEqual(Object.keys(removed.documentosInternos),["recebimento"]);
});
test("no document required; invalid and future dates and excessive or disguised attachments rejected",()=>{
 const make=(fields={},documents)=>createServiceRequest({id:"d1",fields:{cliente:"Cliente",responsavel:"Solicitante",situacao:"Rascunho",...fields},documents,now:"2026-12-30T12:00:00Z"});
 assert.deepEqual(make().documentosInternos,{});
 assert.throws(()=>make({dataRecebimento:"2026-12-31"}),/data já ocorrida/);
 assert.throws(()=>make({dataPedidoOriginal:"2026-02-31"}),/data já ocorrida/);
 assert.throws(()=>normalizeRequestDocuments({solicitacao:original("invalid.pdf","not a PDF")}),/PDF inválido/);
 assert.throws(()=>normalizeRequestDocuments({solicitacao:original("wrong.html")}),/PDF inválido/);
 const half="%PDF-"+("a".repeat(Math.ceil(DOCUMENT_LIMIT_BYTES/2)));
 assert.throws(()=>normalizeRequestDocuments({solicitacao:original("a.pdf",half),recebimento:original("b.pdf",half)}),/Limite de 36 KB/);
 assert.deepEqual(normalizeRequestDocuments({other:original("ignored.pdf")}),{});
});
