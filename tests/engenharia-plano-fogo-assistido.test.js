import test from "node:test";
import assert from "node:assert/strict";
import { assessBlastPlanReadiness } from "../src/engenharia-plano-fogo-assistido.js";

const complete = {
  bancada: "B-01", litologia: "Basalto", "maciço": "Maciço",
  altura: "15", extensao: "60", largura: "30",
  diametro: "3", profundidade: "15", equipamento: "Perfuratriz A",
  responsavel: "Técnico responsável", metodoCaracterizacao: "Mapeamento",
  fonteCaracterizacao: "Relatório geológico", referencias: "Referência técnica cadastrada",
  numeroFogos: "4", fonteDados: "Registros vinculados"
};

test("embocamento exige dados-base e explicita ausência de histórico comparável", () => {
  const result = assessBlastPlanReadiness(complete, { mode: "embocamento", level: "simplificado" });
  assert.equal(result.ready, true);
  assert.equal(result.operationalModelsEnabled, false);
  assert.ok(result.warnings.some(item => item.includes("não há histórico comparável")));
});

test("modo avançado exige responsável, método, fonte e referências", () => {
  const data = { ...complete };
  delete data.responsavel;
  const result = assessBlastPlanReadiness(data, { mode: "embocamento", level: "avancado" });
  assert.equal(result.ready, false);
  assert.ok(result.blockers.includes("Responsável pela análise"));
});

test("bancada em operação exige histórico declarado", () => {
  const data = { ...complete };
  delete data.numeroFogos;
  const result = assessBlastPlanReadiness(data, { mode: "bancada", level: "simplificado" });
  assert.equal(result.ready, false);
  assert.ok(result.blockers.includes("Quantidade de desmontes anteriores"));
});

test("dimensões inválidas geram alerta e não habilitam modelos operacionais", () => {
  const result = assessBlastPlanReadiness({ ...complete, altura: "0" }, { mode: "embocamento" });
  assert.ok(result.warnings.some(item => item.includes("dimensões inválidas")));
  assert.equal(result.operationalModelsEnabled, false);
});
