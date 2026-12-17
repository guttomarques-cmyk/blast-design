import test from "node:test";
import assert from "node:assert/strict";
import { assessBlastPlanReadiness, mergeLinkedSourceData } from "../src/engenharia-plano-fogo-assistido.js";

const complete = {
  bancada: "B-01", litologia: "Basalto", "maciço": "Maciço",
  altura: "15", extensao: "60", largura: "30",
  diametro: "3", profundidade: "15", equipamento: "Perfuratriz A",
  responsavel: "Técnico responsável", metodoCaracterizacao: "Mapeamento",
  fonteCaracterizacao: "Relatório geológico", referencias: "Referência técnica cadastrada",
  fragmentacao: "Resultado medido", historico: "Registros comparáveis",
  numeroFogos: "4", fonteDados: "Medições de campo"
};

test("embocamento simplificado exige os sete campos obrigatórios exibidos no diagnóstico", () => {
  const data = { ...complete };
  delete data.diametro;
  delete data.profundidade;
  delete data.equipamento;
  const result = assessBlastPlanReadiness(data, { mode: "embocamento", level: "simplificado" });
  assert.equal(result.ready, true);
  assert.equal(result.required, 7);
  assert.equal(result.completed, 7);
  assert.equal(result.operationalModelsEnabled, false);
  assert.ok(result.warnings.some(item => item.includes("não há histórico comparável")));
});

test("campos obrigatórios ausentes bloqueiam a triagem simplificada", () => {
  const data = { ...complete };
  delete data.responsavel;
  const result = assessBlastPlanReadiness(data, { mode: "embocamento", level: "simplificado" });
  assert.equal(result.ready, false);
  assert.ok(result.blockers.includes("Responsável pela análise"));
});

test("modo avançado exige método, fonte de caracterização e referências", () => {
  const data = { ...complete };
  delete data.metodoCaracterizacao;
  const result = assessBlastPlanReadiness(data, { mode: "embocamento", level: "avancado" });
  assert.equal(result.ready, false);
  assert.ok(result.blockers.includes("Método de caracterização"));
});

test("bancada em operação exige dados de perfuração, resultado e histórico", () => {
  const data = { ...complete };
  delete data.numeroFogos;
  delete data.fragmentacao;
  const result = assessBlastPlanReadiness(data, { mode: "bancada", level: "simplificado" });
  assert.equal(result.ready, false);
  assert.ok(result.blockers.includes("Quantidade de desmontes anteriores comparáveis"));
  assert.ok(result.blockers.includes("Resultado pós-detonação"));
});

test("dimensões inválidas geram alerta e não habilitam modelos operacionais", () => {
  const result = assessBlastPlanReadiness({ ...complete, altura: "0" }, { mode: "embocamento" });
  assert.ok(result.warnings.some(item => item.includes("altura informada é inválida")));
  assert.equal(result.operationalModelsEnabled, false);
});

test("origem dos dados ausente gera alerta de rastreabilidade", () => {
  const data = { ...complete };
  delete data.fonteDados;
  const result = assessBlastPlanReadiness(data, { mode: "embocamento" });
  assert.ok(result.warnings.some(item => item.includes("origem predominante")));
});


test("fontes vinculadas são combinadas e divergências ficam explícitas", () => {
  const maps = {
    bancada: { bancada: "codigo", litologia: "material", maciço: "resistencia" },
    perfuracao: { bancada: "bancada", diametro: "diametro", profundidade: "profundidade" },
    qualidade: { bancada: "bancada", diametro: "diametro", profundidade: item => item.profundidadeExecutada }
  };
  const merged = mergeLinkedSourceData({
    bancada: { codigo: "B-01", material: "Basalto", resistencia: "Competente" },
    perfuracao: { bancada: "B-01", diametro: "3", profundidade: "12" },
    qualidade: { bancada: "B-01", diametro: "3", profundidadeExecutada: "11.8" }
  }, maps);

  assert.equal(merged.values.bancada, "B-01");
  assert.equal(merged.values.litologia, "Basalto");
  assert.equal(merged.values.diametro, "3");
  assert.equal(merged.values.profundidade, "12");
  assert.ok(merged.conflicts.some(item => item.field === "profundidade"));
});

test("evidências históricas de módulos diferentes são reunidas", () => {
  const merged = mergeLinkedSourceData({
    qualidade: { observacao: "Profundidade medida" },
    posDetonacao: { observacao: "Fragmentação heterogênea" }
  }, {
    qualidade: { historico: "observacao" },
    posDetonacao: { historico: "observacao" }
  });

  assert.match(merged.values.historico, /qualidade: Profundidade medida/);
  assert.match(merged.values.historico, /posDetonacao: Fragmentação heterogênea/);
  assert.equal(merged.conflicts.length, 0);
});


test("remover uma fonte recompõe os dados sem conservar campos exclusivos dela", () => {
  const maps = {
    bancada: { bancada: "codigo" },
    perfuracao: { diametro: "diametro", profundidade: "profundidade" }
  };
  const withDrilling = mergeLinkedSourceData({
    bancada: { codigo: "B-01" },
    perfuracao: { diametro: "3", profundidade: "12" }
  }, maps);
  const afterUnlink = mergeLinkedSourceData({
    bancada: { codigo: "B-01" }
  }, maps);

  assert.equal(withDrilling.values.diametro, "3");
  assert.equal(afterUnlink.values.diametro, undefined);
  assert.equal(afterUnlink.values.profundidade, undefined);
});


test("os quatro cenários de nível e modo aceitam dados completos para revisão", () => {
  const scenarios = [
    { mode: "embocamento", level: "simplificado", required: 7 },
    { mode: "embocamento", level: "avancado", required: 10 },
    { mode: "bancada", level: "simplificado", required: 12 },
    { mode: "bancada", level: "avancado", required: 15 }
  ];

  for (const scenario of scenarios) {
    const result = assessBlastPlanReadiness(complete, scenario);
    assert.equal(result.ready, true, scenario.mode + " / " + scenario.level);
    assert.equal(result.required, scenario.required);
    assert.equal(result.operationalModelsEnabled, false);
  }
});


test("proveniência por campo preserva módulo, registro, campo original e unidade explícita", () => {
  const merged = mergeLinkedSourceData({
    bancada: {
      _id: "bench-17",
      codigo: "B-17",
      data: "2026-12-15",
      responsavel: "Técnico de campo",
      altura: 16,
      unidades: { altura: "m" }
    },
    perfuracao: {
      id: "drill-9",
      bancada: "B-17",
      diametro: "3 pol. (76,2 mm)",
      diametroUnidade: "pol / mm"
    }
  }, {
    bancada: { altura: "altura" },
    perfuracao: { diametro: "diametro" }
  });

  assert.equal(merged.provenance.altura[0].sourceModule, "bancada");
  assert.equal(merged.provenance.altura[0].sourceRecordId, "bench-17");
  assert.equal(merged.provenance.altura[0].sourceField, "altura");
  assert.equal(merged.provenance.altura[0].unitOriginal, "m");
  assert.equal(merged.provenance.diametro[0].sourceRecordId, "drill-9");
  assert.equal(merged.provenance.diametro[0].unitOriginal, "pol / mm");
  assert.equal(merged.provenance.diametro[0].value, "3 pol. (76,2 mm)");
});

test("proveniência de campo derivado identifica a função e mantém o registro de origem", () => {
  const merged = mergeLinkedSourceData({
    qualidade: { _id: "qc-22", bancada: "B-17", profundidadeExecutada: 11.8 }
  }, {
    qualidade: { profundidade: item => item.profundidadeExecutada }
  });

  assert.equal(merged.provenance.profundidade[0].sourceModule, "qualidade");
  assert.equal(merged.provenance.profundidade[0].sourceRecordId, "qc-22");
  assert.equal(merged.provenance.profundidade[0].sourceField, null);
  assert.equal(merged.provenance.profundidade[0].derivation, "função de mapeamento");
});
