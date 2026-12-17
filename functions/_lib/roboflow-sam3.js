export function isPoint(value) {
  return Array.isArray(value)
    ? value.length === 2 && Number.isFinite(value[0]) && Number.isFinite(value[1])
    : Boolean(value && Number.isFinite(value.x) && Number.isFinite(value.y));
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
  visit(masks);
  return polygons;
}

function polygonArea(points) {
  return Math.abs(points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length];
    return sum + p.x * q.y - q.x * p.y;
  }, 0)) / 2;
}

export function normalizeSam3Response(payload, imageWidth, imageHeight) {
  const width = Number(imageWidth);
  const height = Number(imageHeight);
  if (!(width > 0 && height > 0)) throw new Error("Dimensões da imagem ausentes ou inválidas.");
  if (!Array.isArray(payload?.prompt_results) || payload.prompt_results.length === 0) throw new Error("Resposta SAM3 sem prompt_results.");

  const instances = [];
  let omitted = 0, multiContour = 0;
  for (const promptResult of payload.prompt_results) {
    if (!Array.isArray(promptResult?.predictions)) throw new Error("Resposta SAM3 sem predictions.");
    for (const prediction of promptResult.predictions) {
      const confidence = prediction?.confidence == null ? NaN : Number(prediction.confidence);
      if (prediction?.format && prediction.format !== "polygon") throw new Error("Formato de máscara incompatível.");
      const contours = extractPolygons(prediction?.masks);
      if (!contours.length) throw new Error("Predição sem contorno compatível.");
      const valid = contours.filter(polygon => polygon.every(point => point.x >= 0 && point.x <= width && point.y >= 0 && point.y <= height) && polygonArea(polygon) > 0);
      if (!valid.length) { omitted++; continue; }
      // One prediction = one fragment. Never count disconnected contours as separate rocks.
      // The current UI supports a single contour; retain the largest actual contour for review.
      valid.sort((a, b) => polygonArea(b) - polygonArea(a));
      const polygon = valid[0];
      if (contours.length > 1) multiContour++;
      instances.push({
        id: `sam3-fragment-${instances.length + 1}`,
        polygon,
        confidence: Number.isFinite(confidence) && confidence >= 0 && confidence <= 1 ? confidence : null,
        areaPx2: polygonArea(polygon),
        reviewRequired: true
      });
    }
  }

  return {
    imageWidth: width,
    imageHeight: height,
    modelName: payload?.resolved_model?.model_id || "Roboflow SAM 3",
    modelVersion: payload?.resolved_model?.model_package_id || payload?.resolved_model?.model_id || "sam3/sam3_final",
    inferenceId: payload?.inference_id || null,
    instances,
    imageQuality: { flags: [
      "Segmentação preliminar por SAM 3; revisar contornos, sobreposições e fragmentos ocultos.",
      ...(multiContour ? [`${multiContour} instância(s) com múltiplos contornos: apenas o maior foi mantido; revise a área.`] : []),
      ...(omitted ? [`${omitted} instância(s) descartada(s) por contornos inválidos.`] : [])
    ] }
  };
}

