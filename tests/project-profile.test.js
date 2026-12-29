import test from "node:test";
import assert from "node:assert/strict";
import {projectRecord,projectCompleteness,archiveProject,projectArchived,projectStatus,filterProjects,portfolioStats,projectDeletionDependencies} from "../src/project-profile.js";
import {scopedRecords} from "../src/workspace-navigation.js";
import {moduleRecordHtml} from "../src/module-report.js";
const base={id:"p-000000000001",fields:{nome:"Projeto Árvore"},photos:[],now:"2026-12-29T00:00:00Z"};
const make=changes=>projectRecord({...base,...changes});
test("cadastro rápido exige somente identidade; não presume situação ou progresso",()=>{
 const r=make({});assert.equal(r.nome,"Projeto Árvore");assert.equal(r.cliente,"");assert.equal(projectStatus(r),"Não informado");assert.equal(projectCompleteness(r).filled,1);assert.equal(r.revisaoProjeto,1);assert.match(r.codigoProjeto,/^PRJ-/);
 assert.throws(()=>make({fields:{nome:" "}}));
 assert.throws(()=>make({fields:{nome:"Projeto",data:"2026-02-30"}}));
 assert.throws(()=>make({fields:{nome:"Projeto",inicioPrevisto:"2026-12-30",fimPrevisto:"2026-12-01"}}));
});
test("edição preserva ID, código, anexos, perfil, campos legados e registros associados",()=>{
 const photo={nome:"evidência",data:"data:image/jpeg;base64,AAAA"};
 const initial={...make({photos:[photo],profile:{id:"profile1",name:"Perfil"}}),extraLegacy:"preservar"};
 const edited=make({previous:initial,fields:{nome:"Projeto B",cliente:"Cliente",unidade:"Unidade"},photos:initial.fotos});
 assert.equal(edited._id,initial._id);assert.equal(edited.codigoProjeto,initial.codigoProjeto);assert.equal(edited.revisaoProjeto,2);assert.equal(edited.extraLegacy,"preservar");assert.equal(edited._engineeringProfile.id,"profile1");assert.deepEqual(edited.fotos,[photo]);
 assert.equal(scopedRecords([{_id:"x",_projectId:initial._id},{_id:"y",_projectId:"other"}],edited._id,[edited],"Bancadas").length,1);
});
test("evita duplicidade inclusive acentos e impede perda de associação de registros legados",()=>{
 const first=make({});
 assert.throws(()=>make({id:"other",fields:{nome:"projeto arvore"},all:[first]}),/Já existe/);
 assert.throws(()=>make({previous:first,fields:{nome:"Projeto novo"},all:[first],legacyBenches:[{projeto:first.nome}]}),/bancadas antigas/);
 assert.throws(()=>make({previous:first,fields:{nome:"Projeto Arvore"},all:[first],legacyBenches:[{projeto:first.nome}]}),/bancadas antigas/);
 assert.doesNotThrow(()=>make({previous:first,fields:{nome:first.nome},all:[first],legacyBenches:[{projeto:first.nome}]}));
});
test("arquivamento e reativação não removem os dados nem mudam o ID",()=>{
 const r=make({fields:{nome:"Projeto Árvore",cliente:"Cliente Norte",situacaoProjeto:"andamento"}});
 const archived=archiveProject(r,true);assert.equal(projectArchived(archived),true);assert.equal(archived._id,r._id);assert.equal(archived.cliente,r.cliente);assert.equal(archived.situacaoProjeto,r.situacaoProjeto);
 assert.equal(projectArchived(archiveProject(archived,false)),false);
 assert.equal(filterProjects([archived],{query:"arvore norte",filter:"archived"}).length,1);
 assert.equal(filterProjects([archived],{filter:"active"}).length,0);assert.deepEqual(portfolioStats([archived]),{total:1,active:0,archived:1,incomplete:0});
});
test("ficha comercial respeita título oficial e relatório traduz status sem presumir execução",()=>{
 const commercial=make({officialTitle:"Título autorizado",fields:{nome:"Nome alterado",situacaoProjeto:"pausado",descricao:"<anotação>"}});
 assert.equal(commercial.nome,"Título autorizado");const html=moduleRecordHtml("Ficha do Projeto",commercial);
 assert.match(html,/Título autorizado/);assert.match(html,/Pausado/);assert.match(html,/&lt;anotação&gt;/);assert.match(html,/não representa avanço físico/);assert.doesNotMatch(html,/Nome alterado/);
});


test("exclusão só permite ficha sem vínculos; protege registros legados, arquivos e rascunhos",()=>{
 const p=make({});
 assert.deepEqual(projectDeletionDependencies(p,{Bancadas:[{_projectId:"other",projeto:p.nome}],Equipe:[{_projectId:"other"}]}),[]);
 assert.deepEqual(projectDeletionDependencies(p,{Bancadas:[{projeto:"PROJETO ARVORE"}],Documentos:[{_projectId:p._id}],"Biblioteca Engenharia":[{project_id:p._id,is_active:false}]},{croqui:true,draft:true}),["Bancadas (1)","Documentos (1)","Biblioteca Engenharia (1)","Croqui de Perfuração","Rascunho de engenharia"]);
 assert.throws(()=>projectDeletionDependencies(null,{}),/Projeto não encontrado/);
});
