/**
 * Núcleo independente de análise granulométrica por imagem.
 *
 * Importante: esta primeira versão trabalha com medições assistidas/manualizadas
 * de diâmetros aparentes. Não declara segmentação automática nem distribuição
 * mássica certificada. A área projetada é apenas uma aproximação 2D.
 */
export const FRAGMENTATION_ENGINE_VERSION = "0.1.0";

export function validateCalibration({ sphereDiameterCm, sphereDiameterPx }) {
  const diameterCm = Number(sphereDiameterCm);
  const diameterPx = Number(sphereDiameterPx);
  const errors = [];
  if (!Number.isFinite(diameterCm) || diameterCm <= 0) errors.push("Informe o diâmetro real da esfera em centímetros.");
  if (!Number.isFinite(diameterPx) || diameterPx <= 0) errors.push("Informe o diâmetro da esfera medido na imagem em pixels.");
  if (diameterPx > 0 && diameterPx < 8) errors.push("A esfera ocupa poucos pixels; a calibração tende a ser instável.");
  if (diameterPx > 0 && diameterPx < 30) errors.push("A esfera tem baixa resolução. Use esta calibração somente como referência preliminar.");
  return { valid: errors.length === 0, errors, pixelsPerCm: errors.length ? null : diameterPx / diameterCm };
}

export function equivalentDiameterCm(areaPx2, pixelsPerCm) {
  const area = Number(areaPx2);
  const scale = Number(pixelsPerCm);
  if (!Number.isFinite(area) || area <= 0 || !Number.isFinite(scale) || scale <= 0) return null;
  return (2 * Math.sqrt(area / Math.PI)) / scale;
}

export function circleDiameterCm(diameterPx, pixelsPerCm) {
  const diameter = Number(diameterPx);
  const scale = Number(pixelsPerCm);
  if (!Number.isFinite(diameter) || diameter <= 0 || !Number.isFinite(scale) || scale <= 0) return null;
  return diameter / scale;
}

export function classifyFragment(diameterCm, limits = {}) {
  const greenMax = Number(limits.greenMaxCm ?? 40);
  const yellowMax = Number(limits.yellowMaxCm ?? 80);
  if (!Number.isFinite(diameterCm) || diameterCm <= 0) return "invalid";
  if (diameterCm <= greenMax) return "target";
  if (diameterCm <= yellowMax) return "near_limit";
  return "oversize";
}

function weightedPercentile(items, percentile) {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  if (!total) return null;
  const target = total * percentile / 100;
  let accumulated = 0;
  for (const item of [...items].sort((a, b) => a.diameterCm - b.diameterCm)) {
    accumulated += item.weight;
    if (accumulated >= target) return item.diameterCm;
  }
  return null;
}

/**
 * Cada fragmento recebe peso pela área projetada aparente (diâmetro²).
 * Não equivale a massa: espessura, forma, sobreposição e faces ocultas não
 * são recuperadas de uma fotografia 2D.
 */
export function analyzeFragments(annotations = [], pixelsPerCm, limits = {}) {
  const fragments = annotations.map((item, index) => {
    const diameterCm = item.diameterPx != null
      ? circleDiameterCm(item.diameterPx, pixelsPerCm)
      : equivalentDiameterCm(item.areaPx2, pixelsPerCm);
    return {
      id: item.id ?? `fragment-${index + 1}`,
      diameterCm,
      weight: diameterCm ? diameterCm ** 2 : 0,
      category: classifyFragment(diameterCm, limits),
      source: item.source || "manual_assisted"
    };
  }).filter(item => item.diameterCm && Number.isFinite(item.diameterCm));

  const totalAreaProxy = fragments.reduce((sum, item) => sum + item.weight, 0);
  const count = fragments.length;
  const byClass = ["target", "near_limit", "oversize"].map(category => {
    const subset = fragments.filter(item => item.category === category);
    const areaProxy = subset.reduce((sum, item) => sum + item.weight, 0);
    return { category, count: subset.length, areaProxyPercent: totalAreaProxy ? areaProxy / totalAreaProxy * 100 : null };
  });
  const sorted = fragments.map(item => item.diameterCm).sort((a, b) => a - b);
  return {
    engineVersion: FRAGMENTATION_ENGINE_VERSION,
    count,
    fragments,
    totalAreaProxy,
    percentilesAreaProxy: {
      P20: weightedPercentile(fragments, 20),
      P50: weightedPercentile(fragments, 50),
      P80: weightedPercentile(fragments, 80),
      P90: weightedPercentile(fragments, 90)
    },
    xMaxObservedCm: sorted.length ? sorted[sorted.length - 1] : null,
    byClass,
    method: "Distribuição ponderada por área projetada aparente; não representa distribuição mássica.",
    limitations: [
      "Medições de fragmentos assistidas/manualizadas; não é segmentação automática validada.",
      "A fotografia representa uma projeção 2D e não revela espessura, faces ocultas ou fragmentos sobrepostos.",
      "A ponderação por área projetada não equivale a ponderação por massa.",
      "A representatividade depende da seleção de imagens, escala, foco, perspectiva e cobertura da pilha.",
      "Os limites de classificação devem ser definidos conforme o britador e o processo do cliente."
    ]
  };
}

export function buildFragmentationRecord(input) {
  const calibration = validateCalibration(input.calibration || {});
  if (!calibration.valid) throw new Error(calibration.errors.join(" "));
  const analysis = analyzeFragments(input.annotations || [], calibration.pixelsPerCm, input.limits || {});
  return {
    id: input.id || `frag-${Date.now()}`,
    createdAt: input.createdAt || new Date().toISOString(),
    projectId: input.projectId || null,
    metadata: { ...(input.metadata || {}) },
    calibration: { ...(input.calibration || {}), pixelsPerCm: calibration.pixelsPerCm },
    limits: { ...(input.limits || {}) },
    imageName: input.imageName || null,
    imageAttachmentStatus: input.imageAttachmentStatus || "original_photo_not_stored",
    annotations: (input.annotations || []).map(item => ({ ...item })),
    analysis,
    validationStatus: "preliminary_unvalidated"
  };
}
