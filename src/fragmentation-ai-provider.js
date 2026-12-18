/**
 * Provider de inferência para segmentação automática de fragmentos.
 * Não contém pesos treinados: integra a interface a um serviço same-origin.
 * Sem modelo configurado, retorna indisponibilidade explícita; nunca simula IA.
 */
export const FRAGMENTATION_AI_PROVIDER_VERSION = "0.1.0";
export const DEFAULT_FRAGMENTATION_AI_ENDPOINT = "/api/fragmentacao/segment";

export class FragmentationAIUnavailableError extends Error {
  constructor(message = "O serviço de inteligência artificial não está configurado.") {
    super(message);
    this.name = "FragmentationAIUnavailableError";
    this.code = "AI_PROVIDER_UNAVAILABLE";
  }
}

export function assessImageForInference(file, options = {}) {
  const minBytes = options.minBytes ?? 20_000;
  const maxBytes = options.maxBytes ?? 20 * 1024 * 1024;
  const minDimension = options.minDimension ?? 640;
  const errors = [];
  const warnings = [];
  if (!file || typeof file !== "object") return { eligible: false, errors: ["Selecione uma fotografia válida."], warnings };
  if (!String(file.type || "").startsWith("image/")) errors.push("O arquivo selecionado não é uma imagem.");
  if (!Number.isFinite(file.size) || file.size < minBytes) errors.push("A imagem parece pequena demais para análise.");
  if (Number.isFinite(file.size) && file.size > maxBytes) errors.push("A imagem excede o limite de 20 MB.");
  if (Number.isFinite(file.width) && Number.isFinite(file.height)) {
    if (file.width < minDimension || file.height < minDimension) errors.push(`A resolução mínima recomendada é ${minDimension} × ${minDimension} pixels.`);
    if (Math.max(file.width, file.height) / Math.min(file.width, file.height) > 3.5) warnings.push("Formato muito alongado; confira a representatividade da fotografia.");
  } else warnings.push("As dimensões da imagem ainda precisam ser verificadas.");
  return { eligible: errors.length === 0, errors, warnings };
}

export function normalizeSegmentationResponse(payload, imageSize) {
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.instances)) throw new Error("Resposta inválida: lista de instâncias ausente.");
  const width = Number(imageSize?.width), height = Number(imageSize?.height);
  if (!(width > 0 && height > 0)) throw new Error("Dimensões originais da imagem inválidas.");
  const instances = payload.instances.map((item, index) => {
    const polygon = Array.isArray(item.polygon) ? item.polygon : [];
    if (polygon.length < 3 || !polygon.every(p => Number.isFinite(p?.x) && Number.isFinite(p?.y) && p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height)) return null;
    const confidence = item.confidence == null ? NaN : Number(item.confidence);
    const validConfidence = Number.isFinite(confidence) && confidence >= 0 && confidence <= 1;
    return {
      id: String(item.id ?? `ai-fragment-${index + 1}`),
      polygon,
      confidence: validConfidence ? confidence : null,
      areaPx2: Number.isFinite(item.areaPx2) && item.areaPx2 > 0 ? item.areaPx2 : null,
      className: "rock_fragment",
      source: "ai_instance_segmentation",
      reviewRequired: item.reviewRequired === true || !validConfidence || confidence < 0.7
    };
  }).filter(Boolean);
  const rawQuality = payload.imageQuality && typeof payload.imageQuality === "object" ? payload.imageQuality : {};
  const score = Number(rawQuality.score);
  return {
    modelName: String(payload.modelName ?? "modelo-nao-identificado"),
    modelVersion: String(payload.modelVersion ?? "unknown"),
    inferenceId: payload.inferenceId ? String(payload.inferenceId) : null,
    instances,
    imageQuality: {
      score: Number.isFinite(score) ? Math.max(0, Math.min(1, score)) : null,
      flags: Array.isArray(rawQuality.flags) ? rawQuality.flags.map(String) : ["Qualidade da imagem não informada pelo modelo."]
    },
    summary: {
      detectedCount: instances.length,
      reviewCount: instances.filter(x => x.reviewRequired).length,
      lowConfidenceCount: instances.filter(x => x.confidence != null && x.confidence < 0.7).length
    },
    status: "ai_preliminary_requires_review"
  };
}

async function readApiResponse(response) {
  try { return await response.json(); } catch { return null; }
}

export async function checkFragmentationAI({ endpoint = DEFAULT_FRAGMENTATION_AI_ENDPOINT, fetchImpl = fetch, accessToken } = {}) {
  if (!accessToken) return { available: false, reason: "Entre no BLAST DESIGN para validar o acesso ao serviço de IA." };
  const healthUrl = endpoint.replace(/\/segment\/?$/, "/health");
  try {
    const response = await fetchImpl(healthUrl, { headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` } });
    const data = await readApiResponse(response);
    if (!response.ok) return { available: false, reason: data?.error || (response.status === 404 ? "Rota de IA não implantada neste endereço Cloudflare (HTTP 404)." : `Serviço indisponível (HTTP ${response.status}).`) };
    if (!data || typeof data.configured !== "boolean") return { available: false, reason: "O endpoint de IA não retornou JSON válido. Verifique o roteamento da implantação Cloudflare." };
    return {
      available: data?.available === true && data?.configured === true,
      modelName: data?.modelName ?? null,
      modelVersion: data?.modelVersion ?? null,
      inferenceVerified: data?.inferenceVerified === true,
      reason: data?.reason ?? (data?.configured ? "Chave configurada; inferência ainda não testada." : "Serviço de IA ainda não configurado.")
    };
  } catch {
    return { available: false, reason: "Nenhum serviço de IA foi conectado a este ambiente." };
  }
}

export async function segmentRockFragments(file, { endpoint = DEFAULT_FRAGMENTATION_AI_ENDPOINT, fetchImpl = fetch, signal, metadata = {}, accessToken } = {}) {
  if (!file) throw new Error("Selecione uma fotografia antes de iniciar a análise.");
  if (!accessToken) throw new FragmentationAIUnavailableError("Entre no BLAST DESIGN para validar o acesso ao serviço de IA.");
  const form = new FormData();
  form.append("image", file, file.name || "fragmentation-image");
  form.append("metadata", JSON.stringify(metadata));
  let response;
  try {
    response = await fetchImpl(endpoint, { method: "POST", body: form, headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` }, signal });
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new FragmentationAIUnavailableError();
  }
  const payload = await readApiResponse(response);
  if ([404, 501, 503].includes(response.status)) throw new FragmentationAIUnavailableError(payload?.error || "O modelo de IA ainda não está implantado neste ambiente.");
  if (!response.ok) throw new Error(payload?.error || `Falha na análise por IA (HTTP ${response.status}).`);
  if (!payload) throw new Error("O endpoint não retornou JSON de segmentação. Verifique a implantação Cloudflare.");
  return normalizeSegmentationResponse(payload, { width: Number(payload.imageWidth), height: Number(payload.imageHeight) });
}

