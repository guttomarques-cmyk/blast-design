import test from "node:test";
import assert from "node:assert/strict";
import {POST_MODULE,POST_VERSION,POST_CHECKS,postRecord,postMetrics,postSources,postSourceCheck,postHistorySummary,observationValue,postObservationSummary} from "../src/post-blast-inspection.js";
import {summarizeBlastOutcomeHistory} from "../src/engenharia-inteligente-engine.js";
const fields={bancada:"B-01",data:"2026-12-01",dataInspecao:"2026-12-02",responsavel:"Inspetor teste",litologia:"Rocha teste",abrangencia:"Trecho documentado",referenciaEvento:"Evento 1"};
const base={id:"test-1",scope:"p1",fields,observations:{fragmentacao:{state:"observed",value:"Intermediária"}},issues:[],links:[],photos:[],now:"2026-12-02T12:00:00Z"};
const make=(change={})=>postRecord({...base,...change});
const issue={id:"i1",categoria:"piso",descricao:"Registro sintético",prioridade:"medium",state:"open"};
const bench=postSources({Bancadas:[{_id:"b1",_projectId:"p1",codigo:"B-01",data:"2026-11-30",material:"Rocha teste",fotos:[{data:"placeholder"}]},{_id:"b2",_projectId:"p2",codigo:"B-01",data:"2026-11-30"}]},"p1")[0];
test("datas e identidade da avaliação são obrigatórias e coerentes",()=>{
 for(const args of [{data:"2026-02-30"},{dataInspecao:"2026-11-30"},{bancada:""},{responsavel:""},{abrangencia:""},{hora:"12:30extra"}])assert.throws(()=>make({fields:{...fields,...args}}));
 assert.equal(make().versaoPosDetonacao,POST_VERSION);
});
test("ausência de observação não é convertida em resultado; cobertura distingue situações",()=>{
 const r=make({observations:{...base.observations,piso:{state:"unknown",value:"Irregular"},finos:{state:"inconclusive",value:"Observados",detail:"Visibilidade parcial"},acesso:{state:"na",detail:"Fora da abrangência"}}});
 const m=postMetrics(r);assert.equal(m.assessed,1);assert.equal(m.unknown,5);assert.equal(m.inconclusive,1);assert.equal(m.na,1);assert.ok(Math.abs(m.coverage-100/7)<1e-9);assert.equal(r.piso,"");assert.equal(r.finos,"");assert.equal(r.fragmentacao,"Intermediária");
 assert.throws(()=>make({observations:{}}));assert.throws(()=>make({observations:{finos:{state:"inconclusive"}}}));
});
test("ocorrências precisam de descrição e encerramento verificável",()=>{
 const observations={piso:{state:"issue",value:"Irregular",detail:"Trecho observado"}};
 assert.throws(()=>make({observations}));assert.throws(()=>make({observations,issues:[{...issue,state:"closed"}]}));
 const r=make({observations,issues:[issue]});assert.equal(postMetrics(r).open,1);
 assert.throws(()=>make({observations,previous:r,issues:[]}));
 const closed=make({observations,previous:r,issues:[{...issue,state:"closed",responsavel:"Resp",acao:"Registro de tratamento",verificacao:"Documento verificado",revisor:"Revisor",dataVerificacao:"2026-12-03"}]});
 assert.equal(postMetrics(closed).closed,1);assert.equal(closed.revisaoPos,2);assert.equal(closed.historicoPos[0].alteracoes[0].novo,"open");assert.equal(closed.historicoPos[1].alteracoes[0].novo,"closed");
});
test("vínculos requerem projeto, bancada, data e snapshot da origem; registros anteriores ficam intactos",()=>{
 const context={projectId:"p1",bench:"b-01",eventDate:fields.data,inspectionDate:fields.dataInspecao};
 assert.equal(postSourceCheck(bench,context).valid,true);assert.equal(postSourceCheck(bench,{...context,projectId:"p2"}).valid,false);
 assert.equal(postSourceCheck(bench,{...context,bench:"outra"}).valid,false);assert.equal(postSourceCheck({...bench,date:"2026-12-03"},context).valid,false);
 assert.equal(postSourceCheck({...bench,module:"Sismografia"},context).valid,false);
 assert.equal(postSourceCheck({...bench,module:"Engenharia de Fragmentação",date:"2026-12-02"},context).valid,true);
 assert.equal(postSourceCheck({...bench,module:"Engenharia de Fragmentação",date:"2026-12-03"},context).valid,false);
 assert.equal(JSON.stringify(bench).includes("placeholder"),false);
 assert.throws(()=>make({links:[bench]}));assert.throws(()=>make({links:[{...bench,detail:"alterado"}],availableSources:[bench]}));
 const r=make({links:[bench],availableSources:[bench]});assert.equal(r.fontesPos.length,1);
 assert.throws(()=>make({previous:r,links:[]}));
 const revised=make({previous:r,links:r.fontesPos});assert.deepEqual(revised.fontesPos,r.fontesPos);
 assert.throws(()=>make({previous:r,links:r.fontesPos,scope:"p2"}));
});
test("histórico exclui respostas sem observação e conserva os registros originais",()=>{
 const inconclusive=make({observations:{fragmentacao:{state:"inconclusive",detail:"Não foi possível observar"}}});
 const observed=make(),legacy={bancada:"B-01",litologia:"Rocha teste",fragmentacao:"Não avaliada",ocorrencia:"Registro inconclusivo"};
 assert.equal(observationValue(inconclusive,"fragmentacao"),"");
 assert.equal(postObservationSummary(inconclusive),"");
 const history=summarizeBlastOutcomeHistory([inconclusive,observed,legacy]);
 assert.equal(history.recordsWithOutcomes,1);
 assert.deepEqual(postHistorySummary([inconclusive,observed,legacy]),{inspections:2,legacy:1,pending:0,incomplete:2});
});
