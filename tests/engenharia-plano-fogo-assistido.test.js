import test from "node:test";
import assert from "node:assert/strict";
import { assessBlastPlanReadiness } from "../src/engenharia-plano-fogo-assistido.js";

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
