import test from "node:test";
import assert from "node:assert/strict";
import { extractPolygons, normalizeSam3Response } from "../functions/_lib/roboflow-sam3.js";

test("extracts one polygon from a SAM3 mask", () => {
  const polygons = extractPolygons([[[10, 10], [80, 10], [80, 70], [10, 70]]]);
  assert.equal(polygons.length, 1);
  assert.deepEqual(polygons[0][0], { x: 10, y: 10 });
});

test("extracts multiple contours without inventing points", () => {
  const polygons = extractPolygons([
    [[[1, 1], [8, 1], [8, 8]]],
    [[[20, 20], [30, 20], [30, 30], [20, 30]]]
  ]);
  assert.equal(polygons.length, 2);
});

test("normalizes SAM3 predictions to the browser provider contract", () => {
  const result = normalizeSam3Response({
    inference_id: "sample-123",
    resolved_model: { model_id: "sam3/sam3_final" },
    prompt_results: [{ predictions: [{ confidence: 0.91, masks: [[[5, 5], [50, 5], [50, 40], [5, 40]]] }] }]
  }, 100, 80);
  assert.equal(result.instances.length, 1);
  assert.equal(result.instances[0].confidence, 0.91);
  assert.equal(result.imageWidth, 100);
  assert.equal(result.imageHeight, 80);
});

test("rejects missing dimensions and filters polygons outside image bounds", () => {
  assert.throws(() => normalizeSam3Response({ prompt_results: [] }, 0, 80));
  const result = normalizeSam3Response({
    prompt_results: [{ predictions: [{ confidence: 0.8, masks: [[[5, 5], [150, 5], [150, 40]]] }] }]
  }, 100, 80);
  assert.equal(result.instances.length, 0);
});
