import test from "node:test";
import assert from "node:assert/strict";
import {
  assessDataQuality, getEngineeringModel, canExecuteEngineeringModel, compareScenarioBasis, createDocumentControl
} from "../src/engenharia-inteligente-engine.js";

test("bloqueia prontidão quando falta dado obrigatório", () => {
  const result = assessDataQuality([{id:"geologia",fields:[
    {key:"litologia",value:"Basalto",required:true,source:"mapeamento"},
    {key:"estrutura",value:"",required:true}
  ]}]);
  assert.equal(result.readiness,"insuficiente");
  assert.equal(result.blockingCount,1);
});

test("exige unidade quando campo declara que precisa dela", () => {
  const result = assessDataQuality([{fields:[
    {key:"altura",value:15,required:true,requiresUnit:true,source:"medição"}
  ]}]);
  assert.equal(result.items[0].status,"missing_unit");
  assert.equal(result.readiness,"insuficiente");
});

test("marca origem não documentada para revisão", () => {
  const result = assessDataQuality([{fields:[
    {key:"litologia",value:"Granito",required:true}
  ]}]);
  assert.equal(result.readiness,"revisao_necessaria");
  assert.equal(result.completeRequired,0);
});

test("modelos catalogados não podem ser executados sem validação", () => {
  assert.equal(getEngineeringModel("kuz-ram").status,"catalogado_nao_implementado");
  assert.equal(canExecuteEngineeringModel("kuz-ram"),false);
  assert.equal(canExecuteEngineeringModel("modelo-inexistente"),false);
});

test("compara somente cenários com bases econômicas iguais", () => {
  const basis = {currency:"BRL",massUnit:"t",period:"2026-01",scope:"mina-a",allocationMethod:"por-tonelada"};
  assert.equal(compareScenarioBasis(basis,{...basis}).comparable,true);
  assert.equal(compareScenarioBasis(basis,{...basis,period:"2026-02"}).comparable,false);
});

test("valida percentis granulométricos medidos em ordem crescente", async () => {
  const { validateFragmentationMeasurement } = await import("../src/engenharia-inteligente-engine.js");
  assert.equal(validateFragmentationMeasurement({
    metodoMedicaoFragmentacao:"Peneiramento",
    d10Observado:12,d50Observado:45,d80Observado:90,
    percentualFinosObservado:8,percentualMatacoesObservado:4
  }).valid,true);
});

test("rejeita percentis fora de ordem e percentuais impossíveis", async () => {
  const { validateFragmentationMeasurement } = await import("../src/engenharia-inteligente-engine.js");
  const result = validateFragmentationMeasurement({
    metodoMedicaoFragmentacao:"Análise de imagem",
    d10Observado:50,d50Observado:30,d80Observado:20,
    percentualFinosObservado:70,percentualMatacoesObservado:40
  });
  assert.equal(result.valid,false);
  assert.ok(result.errors.length>=2);
});

test("aceita percentuais medidos sem percentis quando esse é o dado disponível", async () => {
  const { validateFragmentationMeasurement } = await import("../src/engenharia-inteligente-engine.js");
  const result = validateFragmentationMeasurement({
    metodoMedicaoFragmentacao:"Peneiramento",
    percentualFinosObservado:12
  });
  assert.equal(result.valid,true);
});


test("valida limites dos dados geomecânicos observados", async () => {
  const { validateGeomechanicalCharacterization } = await import("../src/engenharia-inteligente-engine.js");
  const valid = validateGeomechanicalCharacterization({
    rqdObservado:72, ucsObservada:85, espacamentoDescontinuidades:0.35,
    persistenciaDescontinuidades:2.4, aberturaDescontinuidades:1.5,
    mergulhoDescontinuidades:62, direcaoMergulho:135,
    metodoCaracterizacao:"Mapeamento geológico e testemunho",
    fonteCaracterizacao:"Relatório geológico RG-014"
  });
  assert.equal(valid.valid,true);
  const invalid = validateGeomechanicalCharacterization({
    rqdObservado:120, mergulhoDescontinuidades:110,
    metodoCaracterizacao:"Mapeamento", fonteCaracterizacao:"Relatório"
  });
  assert.equal(invalid.valid,false);
});

test("exige método e fonte quando há dados geomecânicos", async () => {
  const { validateGeomechanicalCharacterization } = await import("../src/engenharia-inteligente-engine.js");
  const result = validateGeomechanicalCharacterization({rqdObservado:65});
  assert.equal(result.valid,false);
  assert.equal(result.errors.length,2);
});


test("valida registros de perfuração sem misturar planejado e executado", async () => {
  const { validateDrillingRecord } = await import("../src/engenharia-inteligente-engine.js");
  const result = validateDrillingRecord({
    equipamento:"Perfuratriz A",diametro:3,quantidade:18,
    profundidadePlanejada:12,profundidadeExecutada:11.8,
    quantidadePlanejada:18,quantidadeExecutada:18
  });
  assert.equal(result.hasData,true);
  assert.equal(result.valid,true);
  const invalid = validateDrillingRecord({quantidadeExecutada:2.5,profundidadeExecutada:-4});
  assert.equal(invalid.valid,false);
});

test("valida medição sismográfica e sinaliza rastreabilidade incompleta", async () => {
  const { validateVibrationMeasurement } = await import("../src/engenharia-inteligente-engine.js");
  const result = validateVibrationMeasurement({ppv:4.2,frequencia:38,distancia:420});
  assert.equal(result.hasMeasurement,true);
  assert.equal(result.valid,true);
  assert.ok(result.warnings.length>=4);
  const invalid = validateVibrationMeasurement({ppv:-1,frequencia:0,distancia:100});
  assert.equal(invalid.valid,false);
});

test("não classifica como medição um registro sismográfico sem valores", async () => {
  const { validateVibrationMeasurement } = await import("../src/engenharia-inteligente-engine.js");
  assert.equal(validateVibrationMeasurement({sismografo:"Equipamento"}).hasMeasurement,false);
});


test('resume histórico sismográfico e alerta sobre condições não equivalentes', async () => {
  const { summarizeVibrationHistory } = await import('../src/engenharia-inteligente-engine.js');
  const summary = summarizeVibrationHistory([
    {ppv:2,frequencia:30,distancia:100,pontoMonitoramento:'P1',sismografo:'Modelo A'},
    {ppv:4,frequencia:40,distancia:150,pontoMonitoramento:'P2',sismografo:'Modelo B'},
    {ppv:0,frequencia:35}
  ]);
  assert.equal(summary.totalRecords,3);
  assert.equal(summary.measuredRecords,2);
  assert.equal(summary.excludedRecords,1);
  assert.equal(summary.ppv.min,2);
  assert.equal(summary.ppv.average,3);
  assert.equal(summary.ppv.median,3);
  assert.equal(summary.ppv.max,4);
  assert.equal(summary.frequency.min,30);
  assert.equal(summary.frequency.max,40);
  assert.equal(summary.descriptiveOnly,true);
  assert.ok(summary.warnings.some(item=>item.includes('distâncias')));
  assert.ok(summary.warnings.some(item=>item.includes('pontos')));
});

test('histórico sismográfico vazio não inventa indicadores', async () => {
  const { summarizeVibrationHistory } = await import('../src/engenharia-inteligente-engine.js');
  const summary = summarizeVibrationHistory([]);
  assert.equal(summary.measuredRecords,0);
  assert.equal(summary.ppv.average,null);
  assert.equal(summary.ppv.max,null);
});


test("controle documental cria versão inicial e trilha de auditoria", async () => {
  const { createDocumentControl } = await import("../src/engenharia-inteligente-engine.js");
  const control = createDocumentControl({ responsavel:"Técnico responsável", revisorTecnico:"Revisor", statusRevisao:"Pendente de revisão", referenciaRevisao:"RT-001" }, "2026-12-16T18:00:00.000Z");
  assert.equal(control.documentVersion, "1.1");
  assert.equal(control.revision, 1);
  assert.equal(control.responsible, "Técnico responsável");
  assert.equal(control.reviewer, "Revisor");
  assert.equal(control.reviewStatus, "Pendente de revisão");
  assert.equal(control.auditTrail.length, 2);
  assert.equal(control.auditTrail[0].timestamp, "2026-12-16T18:00:00.000Z");
  assert.equal(control.auditTrail[1].event, "Situação documental registrada: Pendente de revisão");
});

test("controle documental não aceita status de aprovação operacional", async () => {
  const { createDocumentControl } = await import("../src/engenharia-inteligente-engine.js");
  const control = createDocumentControl({statusRevisao:"Aprovado para detonação"});
  assert.equal(control.reviewStatus, "Rascunho");
});


test("agrupa resultados pós-detonação por mesma bancada e litologia sem inferir superioridade", async () => {
  const { summarizeBlastOutcomeHistory } = await import("../src/engenharia-inteligente-engine.js");
  const summary = summarizeBlastOutcomeHistory([
    {bancada:"B-01",litologia:"Basalto",data:"2026-01-10",fragmentacao:"Adequada ao objetivo",piso:"Regular"},
    {bancada:"B-01",litologia:"Basalto",data:"2026-02-10",fragmentacao:"Heterogênea",piso:"Irregular"},
    {bancada:"B-02",litologia:"Granito",fragmentacao:"Fina"},
    {bancada:"",litologia:"Arenito",backbreak:"Leve"},
    {bancada:"B-03",litologia:"Basalto"}
  ]);
  assert.equal(summary.totalRecords,5);
  assert.equal(summary.recordsWithOutcomes,4);
  assert.equal(summary.groups.length,2);
  assert.equal(summary.groups.find(group=>group.bancada==="B-01").records.length,2);
  assert.equal(summary.ungrouped.length,1);
  assert.equal(summary.descriptiveOnly,true);
  assert.ok(summary.warnings.some(item=>item.includes("não comprovam equivalência")));
});

test("histórico pós-detonação vazio não cria comparações", async () => {
  const { summarizeBlastOutcomeHistory } = await import("../src/engenharia-inteligente-engine.js");
  const summary = summarizeBlastOutcomeHistory([]);
  assert.equal(summary.recordsWithOutcomes,0);
  assert.equal(summary.groups.length,0);
  assert.equal(summary.descriptiveOnly,true);
});


test("resumo econômico histórico exige custos completos, massa e base equivalente", async () => {
  const { summarizeEconomicHistory } = await import("../src/engenharia-inteligente-engine.js");
  const base = {
    bancada: "B-01", periodo: "2026-11", criterioApuracao: "Custo direto por bancada", _projectId:"projeto-1",
    custoPerfuracao: 100, custoExplosivos: 200, custoAcessorios: 30,
    custoCarregamento: 40, custoEquipamentos: 50, custoTransporte: 60,
    outrosCustos: 20, producaoToneladas: 1000
  };
  const result = summarizeEconomicHistory([
    {...base, _id:"a", bancada:"B-01"},
    {...base, _id:"b", bancada:"B-02", producaoToneladas:2000},
    {...base, _id:"c", periodo:"2026-12"},
    {...base, _id:"d", custoTransporte:"", producaoToneladas:500}
  ]);
  assert.equal(result.totalRecords, 4);
  assert.equal(result.usableRecords, 3);
  assert.equal(result.excludedRecords, 1);
  assert.equal(result.records[0].costPerTon, 0.5);
  assert.equal(result.comparableGroups.length, 1);
  assert.deepEqual(result.comparableGroups[0].records.map(item=>item.id), ["a","b"]);
  assert.equal(result.descriptiveOnly, true);
  assert.ok(result.warnings.some(item=>item.includes("correção monetária")));
});

test("não agrupa custos sem período ou critério de apuração", async () => {
  const { summarizeEconomicHistory } = await import("../src/engenharia-inteligente-engine.js");
  const complete = {
    _projectId:"projeto-1",
    custoPerfuracao: 1, custoExplosivos: 1, custoAcessorios: 1,
    custoCarregamento: 1, custoEquipamentos: 1, custoTransporte: 1,
    outrosCustos: 1, producaoToneladas: 10
  };
  const result = summarizeEconomicHistory([complete, complete]);
  assert.equal(result.usableRecords, 2);
  assert.equal(result.comparableGroups.length, 0);
});


test("não agrupa registros econômicos sem identificação de projeto", async () => {
  const { summarizeEconomicHistory } = await import("../src/engenharia-inteligente-engine.js");
  const complete = {
    periodo:"2026-11", criterioApuracao:"Apuração direta",
    custoPerfuracao:1,custoExplosivos:1,custoAcessorios:1,custoCarregamento:1,
    custoEquipamentos:1,custoTransporte:1,outrosCustos:1,producaoToneladas:10
  };
  const result=summarizeEconomicHistory([complete,complete]);
  assert.equal(result.usableRecords,2);
  assert.equal(result.comparableGroups.length,0);
});


test("vincula histórico operacional somente por bancada e data exatas", async () => {
  const { summarizeOperationalEventHistory } = await import("../src/engenharia-inteligente-engine.js");
  const result = summarizeOperationalEventHistory({
    postDetonation: [{_id:"p1",bancada:"B-01",data:"2026-12-01"}],
    drilling: [{_id:"d1",bancada:"b-01",data:"2026-12-01"}],
    drillingQuality: [{_id:"q1",bancada:"B-01",data:"2026-12-02"}],
    vibration: [{_id:"s1",bancada:"B-01"}],
    costs: [{_id:"c1",bancada:"B-01",data:"2026-12-01"}]
  });
  assert.equal(result.totalRecords, 5);
  assert.equal(result.multiModuleGroups.length, 1);
  assert.deepEqual(result.multiModuleGroups[0].modules, ["Pós-Detonação", "Perfuração", "Gestão de Custos"]);
  assert.deepEqual(result.multiModuleGroups[0].records.map(record => record.id), ["p1", "d1", "c1"]);
  assert.equal(result.unlinkedRecords, 1);
  assert.equal(result.eventGroups.length, 2);
  assert.equal(result.descriptiveOnly, true);
});


test("sinaliza múltiplos registros do mesmo módulo sem deduplicar automaticamente", async () => {
  const { summarizeOperationalEventHistory } = await import("../src/engenharia-inteligente-engine.js");
  const result = summarizeOperationalEventHistory({
    postDetonation: [
      {_id:"p1",bancada:"B-02",data:"2026-12-03"},
      {_id:"p2",bancada:"B-02",data:"2026-12-03"}
    ],
    vibration: [{_id:"s1",bancada:"B-02",data:"2026-12-03"}]
  });
  assert.equal(result.multiModuleGroups.length, 1);
  assert.equal(result.repeatedModuleGroups.length, 1);
  assert.deepEqual(result.repeatedModuleGroups[0].repeatedModules, ["Pós-Detonação"]);
  assert.equal(result.multiModuleGroups[0].records.length, 3);
});


test("apresenta cobertura de módulos por evento sem tratar ausência como falha", async () => {
  const { summarizeOperationalEventHistory } = await import("../src/engenharia-inteligente-engine.js");
  const result = summarizeOperationalEventHistory({
    postDetonation: [{_id:"p1",bancada:"B-03",data:"2026-12-04"}],
    vibration: [{_id:"s1",bancada:"B-03",data:"2026-12-04"}],
    costs: [{_id:"c1",bancada:"B-03",data:"2026-12-04"}]
  });
  const event = result.eventGroups[0];
  assert.equal(event.moduleCounts["Pós-Detonação"], 1);
  assert.equal(event.moduleCounts["Sismografia"], 1);
  assert.equal(event.moduleCounts["Gestão de Custos"], 1);
  assert.deepEqual(event.modulesWithoutRecord, ["Perfuração", "Controle de Qualidade da Perfuração"]);
  assert.equal(result.descriptiveOnly, true);
  assert.ok(result.warnings.some(warning => warning.includes("não indica ausência obrigatória")));
});


test("sinaliza divergência de litologia no mesmo evento para conferência", async () => {
  const { summarizeOperationalEventHistory } = await import("../src/engenharia-inteligente-engine.js");
  const result = summarizeOperationalEventHistory({
    postDetonation: [
      {_id:"p1",bancada:"B-04",data:"2026-12-05",litologia:"Basalto"},
      {_id:"p2",bancada:"B-04",data:"2026-12-05",litologia:"Arenito"}
    ],
    drilling: [{_id:"d1",bancada:"B-04",data:"2026-12-05"}]
  });
  assert.equal(result.identityReviewGroups.length, 1);
  assert.deepEqual(result.identityReviewGroups[0].lithologyVariants, ["Basalto", "Arenito"]);
  assert.equal(result.multiModuleGroups.length, 1);
  assert.equal(result.descriptiveOnly, true);
});

test("sinaliza variações de grafia da bancada sem corrigir o identificador original", async () => {
  const { summarizeOperationalEventHistory } = await import("../src/engenharia-inteligente-engine.js");
  const result = summarizeOperationalEventHistory({
    postDetonation: [{_id:"p1",bancada:"B-05",data:"2026-12-06"}],
    drilling: [{_id:"d1",bancada:"b-05",data:"2026-12-06"}]
  });
  assert.equal(result.eventGroups.length, 1);
  assert.equal(result.benchIdentityReviewGroups.length, 1);
  assert.deepEqual(result.benchIdentityReviewGroups[0].benchLabelVariants, ["B-05", "b-05"]);
  assert.equal(result.eventGroups[0].records[0].bancadaOriginal, "B-05");
  assert.equal(result.eventGroups[0].records[1].bancadaOriginal, "b-05");
  assert.equal(result.descriptiveOnly, true);
});

test("organiza caracterizações geológicas por bancada e preserva datas e divergências", async () => {
  const { summarizeGeologicalHistory } = await import("../src/engenharia-inteligente-engine.js");
  const summary = summarizeGeologicalHistory([
    {_id:"g1",codigo:"B-01",data:"2026-01-10",material:"Basalto",fraturas:"Poucas",agua:"Seca"},
    {_id:"g2",codigo:"b-01",data:"2026-02-10",material:"Basalto",fraturas:"Intensas",agua:"Úmida"},
    {_id:"g3",codigo:"B-02",data:"2026-02-12",material:"Granito"},
    {_id:"g4",data:"2026-02-13",material:"Arenito"},
    {_id:"g5",codigo:"B-03",material:"Calcário"}
  ]);
  assert.equal(summary.totalRecords,5);
  assert.equal(summary.recordsWithCharacterization,5);
  assert.equal(summary.groups.length,3);
  const bench=summary.groups.find(group=>group.bancada==="B-01");
  assert.equal(bench.records.length,2);
  assert.equal(bench.divergences.length,1);
  assert.deepEqual(bench.divergences[0].differences.map(item=>item.key),["fraturas","agua"]);
  assert.equal(bench.records[0].id,"g1");
  assert.equal(summary.ungrouped.length,1);
  assert.equal(summary.descriptiveOnly,true);
  assert.ok(summary.warnings.some(item=>item.includes("proximidade de datas")));
});

test("não infere divergências geológicas quando falta data ou há fichas na mesma data", async () => {
  const { summarizeGeologicalHistory } = await import("../src/engenharia-inteligente-engine.js");
  const summary=summarizeGeologicalHistory([
    {codigo:"B-10",data:"2026-03-01",material:"Basalto"},
    {codigo:"B-10",data:"2026-03-01",material:"Granito"},
    {codigo:"B-10",material:"Arenito"}
  ]);
  assert.equal(summary.groups[0].divergences.length,0);
  assert.deepEqual(summary.groups[0].repeatedDates,["2026-03-01"]);
  assert.equal(summary.groups[0].undatedRecords,1);
});

test("histórico geológico vazio não cria classificação nem comparações", async () => {
  const { summarizeGeologicalHistory } = await import("../src/engenharia-inteligente-engine.js");
  const summary=summarizeGeologicalHistory([]);
  assert.equal(summary.totalRecords,0);
  assert.equal(summary.groups.length,0);
  assert.equal(summary.descriptiveOnly,true);
});


test("matriz de qualidade preserva valor, unidade e metadados de origem sem inventar dados", async () => {
  const { assessDataQuality } = await import("../src/engenharia-inteligente-engine.js");
  const result = assessDataQuality([{id:"campo",fields:[
    {key:"altura",label:"Altura",value:14,required:true,requiresUnit:true,unit:"m",source:"Levantamento topográfico",sourceType:"documento",method:"Estação total",capturedAt:"2026-12-16",responsible:"Equipe de topografia"},
    {key:"litologia",label:"Litologia",value:"Basalto",required:true}
  ]}]);
  assert.equal(result.items[0].value,14);
  assert.equal(result.items[0].unit,"m");
  assert.equal(result.items[0].source,"Levantamento topográfico");
  assert.equal(result.items[0].sourceType,"documento");
  assert.equal(result.items[0].method,"Estação total");
  assert.equal(result.items[0].capturedAt,"2026-12-16");
  assert.equal(result.items[0].responsible,"Equipe de topografia");
  assert.equal(result.items[1].source,null);
  assert.equal(result.items[1].unit,null);
  assert.equal(result.items[1].status,"source_unverified");
});

 
test("consolida alertas de qualidade, vínculo e identidade sem alterar os registros", async () => {
  const { summarizeEngineeringAudit } = await import("../src/engenharia-inteligente-engine.js");
  const audit = summarizeEngineeringAudit({
    quality: { items: [
      { key: "altura", label: "Altura", section: "Geometria", status: "missing_unit" },
      { key: "litologia", label: "Litologia", section: "Geologia", status: "source_unverified" },
      { key: "agua", label: "Água", section: "Geologia", status: "complete" }
    ] },
    operationalEvents: {
      unlinked: [{ module: "Perfuração", reason: "Data ausente", id: "d-1" }],
      identityReviewGroups: [{ bancada: "B-01", date: "2026-12-01", lithologyVariants: ["Basalto", "Arenito"] }],
      benchIdentityReviewGroups: [],
      repeatedModuleGroups: [{ bancada: "B-02", date: "2026-12-02", repeatedModules: ["Pós-Detonação"] }]
    },
    geologicalHistory: {
      groups: [{ bancada: "B-03", divergences: [{ fromDate: "2026-01-01", toDate: "2026-02-01", differences: [{ label: "Fraturas" }] }], repeatedDates: ["2026-02-01"], undatedRecords: 1 }],
      ungrouped: [{ index: 4, id: "g-5" }]
    },
    vibrationHistory: { warnings: ["Distâncias variáveis."] },
    blastOutcomeHistory: { warnings: [] },
    economicHistory: { warnings: [] }
  });
  assert.equal(audit.totalFindings, 10);
  assert.equal(audit.attentionCount, 1);
  assert.equal(audit.reviewCount, 9);
  assert.equal(audit.status, "pendencias_de_dados");
  assert.ok(audit.findings.some(item => item.code === "lithology_variation"));
  assert.ok(audit.findings.some(item => item.code === "geological_divergence"));
  assert.match(audit.note, /não corrige/i);
});

test("auditoria sem alertas retorna estado informativo sem inventar ocorrências", async () => {
  const { summarizeEngineeringAudit } = await import("../src/engenharia-inteligente-engine.js");
  const audit = summarizeEngineeringAudit({});
  assert.equal(audit.totalFindings, 0);
  assert.equal(audit.attentionCount, 0);
  assert.equal(audit.reviewCount, 0);
  assert.equal(audit.status, "sem_alertas_identificados");
});


test("mantém relatório em rascunho por padrão e registra evento inicial", () => {
  const result = createDocumentControl({responsavel:"Técnico A"}, "2026-12-17T10:00:00.000Z");
  assert.equal(result.reviewStatus, "Rascunho");
  assert.equal(result.documentVersion, "1.1");
  assert.equal(result.auditTrail.length, 1);
  assert.equal(result.auditTrail[0].actor, "Técnico A");
});

test("não registra revisão sem revisor e referência documental", () => {
  const result = createDocumentControl({
    responsavel:"Técnico A",
    statusRevisao:"Revisado"
  }, "2026-12-17T10:00:00.000Z");
  assert.equal(result.reviewStatus, "Pendente de revisão");
  assert.match(result.reviewStatusWarning, /revisor técnico/);
  assert.equal(result.auditTrail.length, 2);
  assert.equal(result.auditTrail[1].event, "Situação documental registrada: Pendente de revisão");
});

test("registra revisão identificada com referência e ator", () => {
  const result = createDocumentControl({
    responsavel:"Técnico A",
    revisorTecnico:"Engenheira B",
    referenciaRevisao:"REV-001",
    statusRevisao:"Revisado"
  }, "2026-12-17T10:00:00.000Z");
  assert.equal(result.reviewStatus, "Revisado");
  assert.equal(result.auditTrail[1].actor, "Engenheira B");
  assert.equal(result.auditTrail[1].reference, "REV-001");
});

test("não registra aprovação sem responsável e referência", () => {
  const result = createDocumentControl({
    statusRevisao:"Aprovado pelo responsável técnico"
  }, "2026-12-17T10:00:00.000Z");
  assert.equal(result.reviewStatus, "Pendente de revisão");
  assert.match(result.reviewStatusWarning, /responsável técnico/);
});

test("registra aprovação documental com responsável e referência, sem autorização operacional", () => {
  const result = createDocumentControl({
    responsavel:"Responsável Técnico",
    referenciaRevisao:"APROVACAO-001",
    statusRevisao:"Aprovado pelo responsável técnico"
  }, "2026-12-17T10:00:00.000Z");
  assert.equal(result.reviewStatus, "Aprovado pelo responsável técnico");
  assert.equal(result.auditTrail[1].actor, "Responsável Técnico");
  assert.equal(result.auditTrail[1].reference, "APROVACAO-001");
});


test("dicionário de dados identifica categoria, unidade padrão e natureza declarada", async () => {
  const { ENGINEERING_DATA_DICTIONARY } = await import("../src/engenharia-inteligente-engine.js");
  const height = ENGINEERING_DATA_DICTIONARY.find(item => item.key === "altura");
  const lithology = ENGINEERING_DATA_DICTIONARY.find(item => item.key === "litologia");
  assert.equal(height.category, "Geometria");
  assert.equal(height.defaultUnit, "m");
  assert.equal(height.nature, "medido_ou_informado");
  assert.equal(lithology.category, "Geologia");
});

test("rastreabilidade incompleta é sinalizada sem descartar o valor informado", async () => {
  const { assessDataQuality } = await import("../src/engenharia-inteligente-engine.js");
  const result = assessDataQuality([{id:"campo",fields:[
    {key:"altura",label:"Altura",value:14,required:true,requiresUnit:true,unit:"m",source:"Caderneta de campo",sourceType:"documento"}
  ]}]);
  const item = result.items[0];
  assert.equal(item.value, 14);
  assert.equal(item.status, "provenance_incomplete");
  assert.deepEqual(item.metadataGaps, ["method", "capturedAt", "responsible"]);
  assert.equal(result.provenancePendingCount, 1);
  assert.equal(result.provenanceCompleteCount, 0);
  assert.equal(result.readiness, "revisao_necessaria");
});

test("rastreabilidade completa exige origem, tipo, método, data e responsável", async () => {
  const { assessDataQuality } = await import("../src/engenharia-inteligente-engine.js");
  const result = assessDataQuality([{fields:[
    {key:"altura",value:14,required:true,requiresUnit:true,unit:"m",source:"Levantamento",sourceType:"documento",method:"Estação total",capturedAt:"2026-12-17",responsible:"Topografia"}
  ]}]);
  assert.equal(result.items[0].status, "complete");
  assert.equal(result.items[0].provenanceComplete, true);
  assert.equal(result.provenancePendingCount, 0);
  assert.equal(result.provenanceCompleteCount, 1);
  assert.equal(result.readiness, "pronto_para_revisao");
});
