import test from "node:test";
import assert from "node:assert/strict";
import { validateCalibration, circleDiameterCm, equivalentDiameterCm, classifyFragment, analyzeFragments, buildFragmentationRecord } from "../src/engenharia-fragmentacao-engine.js";

test("calibração converte esfera de referência em pixels por centímetro", () => {
  const result = validateCalibration({ sphereDiameterCm: 20, sphereDiameterPx: 200 });
  assert.equal(result.valid, true);
  assert.equal(result.pixelsPerCm, 10);
});

test("calibração rejeita escala ausente ou inválida", () => {
  assert.equal(validateCalibration({ sphereDiameterCm: 0, sphereDiameterPx: 100 }).valid, false);
  assert.equal(validateCalibration({ sphereDiameterCm: 20, sphereDiameterPx: 0 }).valid, false);
});

test("diâmetro de círculo e diâmetro equivalente por área respeitam escala", () => {
  assert.equal(circleDiameterCm(100, 10), 10);
  assert.ok(Math.abs(equivalentDiameterCm(Math.PI * 50 ** 2, 10) - 10) < 1e-9);
});

test("classificação usa limites configuráveis e não limites universais", () => {
  assert.equal(classifyFragment(25, { greenMaxCm: 30, yellowMaxCm: 60 }), "target");
  assert.equal(classifyFragment(45, { greenMaxCm: 30, yellowMaxCm: 60 }), "near_limit");
  assert.equal(classifyFragment(75, { greenMaxCm: 30, yellowMaxCm: 60 }), "oversize");
});

test("análise retorna percentis ponderados por área aparente e explicita limitações", () => {
  const result = analyzeFragments([{ diameterPx: 100 }, { diameterPx: 200 }, { diameterPx: 300 }], 10, { greenMaxCm: 15, yellowMaxCm: 25 });
  assert.equal(result.count, 3);
  assert.ok(result.percentilesAreaProxy.P50 > 0);
  assert.equal(result.byClass.length, 3);
  assert.match(result.method, /área projetada/);
  assert.ok(result.limitations.length >= 4);
});

test("registro não pode ser construído sem calibração válida", () => {
  assert.throws(() => buildFragmentationRecord({ calibration: { sphereDiameterCm: 20, sphereDiameterPx: 0 } }));
});
