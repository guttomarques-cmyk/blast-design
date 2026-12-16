import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateEconomics, calculateGeometricReference, validateNumericInputs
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

test("compara cenários com bases de produção informadas", () => {
  const result = calculateEconomics({
    custoPerfuracao: 120000, producaoCusto: 20000,
    altCustoPerfuracao: 112000, altProducao: 24000
  });
  assert.equal(result.comparable, true);
  assert.equal(result.currentPerTon, 6);
  assert.equal(result.alternativePerTon, 112000 / 24000);
  assert.ok(Math.abs(result.percentageChange - (-22.2222222222)) < 1e-8);
});

test("não compara cenários sem massa ou custo positivo nos dois lados", () => {
  const result = calculateEconomics({ custoPerfuracao: 100, producaoCusto: 0 });
  assert.equal(result.comparable, false);
  assert.equal(result.deltaPerTon, null);
  assert.equal(result.percentageChange, null);
});

test("custos em branco são tratados como zero, não como NaN", () => {
  const result = calculateEconomics({ custoPerfuracao: "", producaoCusto: 100 });
  assert.equal(result.currentTotal, 0);
  assert.equal(result.currentPerTon, 0);
  assert.equal(result.comparable, false);
});

test("rejeita entradas numéricas negativas", () => {
  const errors = validateNumericInputs({ custoPerfuracao: -1, altura: 10 });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /não pode ser negativo/);
  assert.throws(() => calculateEconomics({ custoPerfuracao: -1 }), /não pode ser negativo/);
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
