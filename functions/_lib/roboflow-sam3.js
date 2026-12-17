export function isPoint(value) {
  return Array.isArray(value)
    ? value.length >= 2 && Number.isFinite(Number(value[0])) && Number.isFinite(Number(value[1]))
    : Boolean(value && Number.isFinite(Number(value.x)) && Number.isFinite(Number(value.y)));
}

function toPoint(value) {
  return Array.isArray(value)
    ? { x: Number(value[0]), y: Number(value[1]) }
    : { x: Number(value.x), y: Number(value.y) };
}

function isPolygon(value) {
  return Array.isArray(value) && value.length >= 3 && value.every(isPoint);
}

/**
 * Roboflow SAM3 polygon masks may contain one or more contours per instance.
 * Keep only real pixel-coordinate polygons; never synthesize geometry.
 */
export function extractPolygons(masks) {
  if (!Array.isArray(masks)) return [];
  const polygons = [];
  const visit = (value) => {
    if (isPolygon(value)) {
      polygons.push(value.map(toPoint));
      return;
    }
    if (Array.isArray(value)) value.forEach(visit);
  };
  masks.forEach(visit);
  return polygons;
}

export function normalizeSam3Response(payload, imageWidth, imageHeight) {
  const width = Number(imageWidth);
  const height = Number(imageHeight);
  if (!(width > 0 && height > 0)) throw new Error("Dimensões da imagem ausentes ou inválidas.");
  if (!Array.isArray(payload?.prompt_results)) throw new Error("Resposta SAM3 sem prompt_results.");

  const instances = [];
  for (const promptResult of payload.prompt_results) {
    if (!Array.isArray(promptResult?.predictions)) throw new Error("Resposta SAM3 sem predictions.");
    for (const prediction of promptResult.predictions) {
      const confidence = prediction?.confidence == null ? NaN : Number(prediction.confidence);
      for (const polygon of extractPolygons(prediction?.masks)) {
        const valid = polygon.every(point => point.x >= 0 && point.x <= width && point.y >= 0 && point.y <= height);
        if (!valid) continue;
        instances.push({
          id: `sam3-fragment-${instances.length + 1}`,
          polygon,
          confidence: Number.isFinite(confidence) && confidence >= 0 && confidence <= 1 ? confidence : null,
          areaPx2: null
        });
      }
    }
  }

  return {
    imageWidth: width,
    imageHeight: height,
    modelName: payload?.resolved_model?.model_id || "Roboflow SAM 3",
    modelVersion: "sam3/sam3_final",
    inferenceId: payload?.inference_id || null,
    instances,
    imageQuality: { flags: ["Segmentação preliminar por SAM 3; revisar contornos, sobreposições e fragmentos ocultos."] }
  };
}
