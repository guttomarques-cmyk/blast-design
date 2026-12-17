import test from "node:test";
import assert from "node:assert/strict";
import { assessImageForInference, normalizeSegmentationResponse, FragmentationAIUnavailableError, segmentRockFragments, checkFragmentationAI } from "../src/fragmentation-ai-provider.js";

test("normaliza polígonos e sinaliza baixa confiança para revisão", () => {
  const result = normalizeSegmentationResponse({
    modelName: "test-model", modelVersion: "0.0.1", imageWidth: 100, imageHeight: 80,
    instances: [
      { id: "a", polygon: [{x:1,y:1},{x:20,y:1},{x:20,y:20}], confidence: 0.95, areaPx2: 180 },
      { id: "b", polygon: [{x:30,y:30},{x:50,y:30},{x:50,y:50}], confidence: 0.4, areaPx2: 200 }
    ]
  }, { width: 100, height: 80 });
  assert.equal(result.summary.detectedCount, 2);
  assert.equal(result.summary.reviewCount, 1);
  assert.equal(result.instances[1].reviewRequired, true);
});

test("descarta polígonos inválidos ou fora da imagem", () => {
  const result = normalizeSegmentationResponse({
    imageWidth: 100, imageHeight: 80,
    instances: [
      { polygon: [{x:-1,y:0},{x:10,y:0},{x:10,y:10}], confidence: 0.9 },
      { polygon: [{x:1,y:1},{x:10,y:1}], confidence: 0.9 }
    ]
  }, { width: 100, height: 80 });
  assert.equal(result.instances.length, 0);
});

test("rejeita arquivo inadequado antes da inferência", () => {
  const result = assessImageForInference({ type: "text/plain", size: 10 });
  assert.equal(result.eligible, false);
  assert.ok(result.errors.length > 0);
});

test("health envia token de sessão e não consulta o servidor sem autenticação", async () => {
  let requestOptions;
  const health = await checkFragmentationAI({ accessToken: "session-token", fetchImpl: async (_url, options) => {
    requestOptions = options;
    return { ok: true, status: 200, json: async () => ({ available: true, modelReady: true, modelName: "SAM 3" }) };
  }});
  assert.equal(health.available, true);
  assert.equal(requestOptions.headers.Authorization, "Bearer session-token");
  const anonymous = await checkFragmentationAI({ fetchImpl: async () => { throw new Error("must not fetch"); } });
  assert.equal(anonymous.available, false);
});

test("inferência envia token de sessão ao endpoint", async () => {
  let requestOptions;
  const image = new Blob(["image-bytes"], { type: "image/jpeg" });
  Object.defineProperty(image, "name", { value: "pile.jpg" });
  const fakeFetch = async (_url, options) => {
    requestOptions = options;
    return { ok: true, status: 200, json: async () => ({ imageWidth: 640, imageHeight: 640, instances: [] }) };
  };
  await segmentRockFragments(image, { accessToken: "session-token", fetchImpl: fakeFetch });
  assert.equal(requestOptions.headers.Authorization, "Bearer session-token");
});

test("serviço ausente gera erro tipado, sem segmentação falsa", async () => {
  const fakeFetch = async () => ({ status: 503, ok: false });
  const image = new Blob(["image-bytes"], { type: "image/jpeg" });
  Object.defineProperty(image, "name", { value: "pile.jpg" });
  await assert.rejects(() => segmentRockFragments(image, { fetchImpl: fakeFetch }), FragmentationAIUnavailableError);
});
