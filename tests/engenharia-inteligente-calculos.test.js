import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateEconomics, calculateGeometricReference, validateNumericInputs,
  COST_FIELDS, ALTERNATIVE_COST_FIELDS
} from "../src/engenharia-inteligente-calculos.js";

test("soma custos e calcula custo por tonelada", () => {
  const result = calculateEconomics({
    custoPerfuracao: 30000, custoBits: 5000, custoInsumos: 15000,
    custoCarregamento: 10000, custoTransporte: 30000, custoBritagem: 20000,
    custoRetrabalho: 5000, outrosCustos: 5000, producaoCusto: 20000
  });
  assert.equal(result.currentTotal, 120000);
  assert.equal(result.currentPerTon, 6);
});

test("compara cenários somente com custos completos e bases declaradas idênticas", () => {
  const current = Object.fromEntries(COST_FIELDS.map(key => [key, 10]));
  const alternative = Object.fromEntries(ALTERNATIVE_COST_FIELDS.map(key => [key, 9]));
  const result = calculateEconomics({
    ...current, ...alternative, producaoCusto: 20000, altProducao: 24000,
    periodoCusto: "2026-11", altPeriodo: "2026-11",
    escopoCusto: "projeto-1", altEscopo: "projeto-1",
    criterioCusto: "Custo direto por bancada", altCriterioApuracao: "Custo direto por bancada"
  });
  assert.equal(result.comparable, true);
  assert.equal(result.currentPerTon, 80 / 20000);
  assert.equal(result.alternativePerTon, 72 / 24000);
  assert.ok(result.basisComparable);
  assert.equal(result.basisDifferences.length, 0);
});

test("não compara cenários sem massa ou custo positivo nos dois lados", () => {
  const result = calculateEconomics({ custoPerfuracao: 100, producaoCusto: 0 });
  assert.equal(result.comparable, false);
  assert.equal(result.deltaPerTon, null);
  assert.equal(result.percentageChange, null);
});

test("custos em branco geram subtotal parcial e não custo por tonelada", () => {
  const result = calculateEconomics({ custoPerfuracao: "", producaoCusto: 100 });
  assert.equal(result.currentTotal, null);
  assert.equal(result.currentCostComplete, false);
  assert.equal(result.currentPerTon, null);
  assert.equal(result.comparable, false);
});

test("não calcula custo por tonelada quando há categorias de custo pendentes", () => {
  const result = calculateEconomics({
    custoPerfuracao: 100, producaoCusto: 1000
  });
  assert.equal(result.currentTotal, 100);
  assert.equal(result.currentMissingCostFields.length, COST_FIELDS.length - 1);
  assert.equal(result.currentPerTon, null);
});

test("não compara cenários quando período, escopo ou critério diferem", () => {
  const current = Object.fromEntries(COST_FIELDS.map(key => [key, 10]));
  const alternative = Object.fromEntries(ALTERNATIVE_COST_FIELDS.map(key => [key, 10]));
  const result = calculateEconomics({
    ...current, ...alternative, producaoCusto: 1000, altProducao: 1000,
    periodoCusto: "2026-11", altPeriodo: "2026-12",
    escopoCusto: "projeto-1", altEscopo: "projeto-1",
    criterioCusto: "Custo direto", altCriterioApuracao: "Custo total"
  });
  assert.equal(result.comparable, false);
  assert.ok(result.basisDifferences.some(item => item.key === "period"));
  assert.ok(result.basisDifferences.some(item => item.key === "allocationMethod"));
});

test("aceita zero informado como categoria conhecida, mas não presume zero em campo vazio", () => {
  const current = Object.fromEntries(COST_FIELDS.map(key => [key, 0]));
  const result = calculateEconomics({...current, producaoCusto: 100});
  assert.equal(result.currentCostComplete, true);
  assert.equal(result.currentTotal, 0);
  assert.equal(result.currentPerTon, 0);
});

test("rejeita entradas numéricas negativas antes de emitir indicadores", () => {
  const errors = validateNumericInputs({ custoPerfuracao: -1, altura: 10 });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /não pode ser negativo/);
  const result = calculateEconomics({ custoPerfuracao: -1, producaoCusto: 100 });
  assert.equal(result.currentTotal, null);
  assert.equal(result.currentPerTon, null);
  assert.deepEqual(result.currentInvalidCostFields, ["custoPerfuracao"]);
});

test("rejeita valores não finitos", () => {
  assert.ok(validateNumericInputs({ producaoCusto: "Infinity" }).length > 0);
  assert.throws(() => calculateEconomics({ producaoCusto: "Infinity" }), /número válido/);
});

test("volume geométrico de referência usa somente as três dimensões espaciais", () => {
  assert.equal(calculateGeometricReference({ altura: 15, extensao: 60, largura: 30 }), 27000);
});

test("não calcula volume se alguma dimensão for ausente, zero ou inválida", () => {
  assert.equal(calculateGeometricReference({ altura: 15, extensao: "", largura: 30 }), null);
  assert.equal(calculateGeometricReference({ altura: 15, extensao: 0, largura: 30 }), null);
});
