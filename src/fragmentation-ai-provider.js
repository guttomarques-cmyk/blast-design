/**
 * Provider de inferência para segmentação automática de fragmentos.
 * Não contém pesos treinados: integra a interface a um serviço same-origin.
 * Sem modelo configurado, retorna indisponibilidade explícita; nunca simula IA.
 */
export const FRAGMENTATION_AI_PROVIDER_VERSION = "0.1.0";
export const DEFAULT_FRAGMENTATION_AI_ENDPOINT = "/api/fragmentacao/segment";
const SUPPORTED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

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
  if (!SUPPORTED_IMAGE_TYPES.has(String(file.type || "").toLowerCase())) errors.push("Formato não suportado pela IA. Use JPG, PNG ou WebP; a medição assistida continua disponível para imagens que o navegador consiga abrir.");
  if (!Number.isFinite(file.size) || file.size < minBytes) errors.push("A imagem parece pequena demais para análise.");
  if (Number.isFinite(file.size) && file.size > maxBytes) errors.push("A imagem excede o limite de 20 MB.");
  if (Number.isFinite(file.width) && Number.isFinite(file.height)) {
    if (file.width < minDimension || file.height < minDimension) errors.push(`A resolução mínima para a IA é ${minDimension} × ${minDimension} pixels.`);
    if (file.width > 30000 || file.height > 30000) errors.push("A imagem excede as dimensões aceitas pelo servidor de IA.");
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
  const score = rawQuality.score == null ? NaN : Number(rawQuality.score);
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

// Prazo no navegador, inclusive para uma resposta cujo corpo nunca termina.
// Não repetir automaticamente requisições de inferência potencialmente cobradas.
async function withRequestDeadline(task, timeoutMs, externalSignal) {
  if (externalSignal?.aborted) throw externalSignal.reason || new DOMException("Solicitação cancelada.","AbortError");
  const controller = new AbortController();
  let timer, rejectCancelled;
  const cancellation = new Promise((_,reject)=>{rejectCancelled=reject;});
  const cancel = reason => { controller.abort(reason); rejectCancelled(reason); };
  const externalAbort = () => cancel(externalSignal.reason || new DOMException("Solicitação cancelada.","AbortError"));
  externalSignal?.addEventListener("abort",externalAbort,{once:true});
  timer = setTimeout(()=>cancel(new DOMException("Tempo de espera excedido.","TimeoutError")),timeoutMs);
  try {
    return await Promise.race([cancellation,Promise.resolve().then(()=>task(controller.signal))]);
  } finally {
    clearTimeout(timer);externalSignal?.removeEventListener("abort",externalAbort);
  }
}

export async function checkFragmentationAI({ endpoint = DEFAULT_FRAGMENTATION_AI_ENDPOINT, fetchImpl = fetch, accessToken, commercialScope, timeoutMs = 15000 } = {}) {
  if (!accessToken) return { available: false, reason: "Entre no BLAST DESIGN para validar o acesso ao serviço de IA." };
  const healthUrl = endpoint.replace(/\/segment\/?$/, "/health");
  try {
    const {response,data}=await withRequestDeadline(async signal=>{
      const response=await fetchImpl(healthUrl,{headers:{Accept:"application/json",Authorization:`Bearer ${accessToken}`,...(commercialScope?{"x-bd-account":commercialScope.accountId,"x-bd-project":commercialScope.projectId}:{})},signal});
      return {response,data:await readApiResponse(response)};
    },timeoutMs);
    if (!response.ok) return { available: false, reason: data?.error || (response.status === 404 ? "Rota de IA não implantada neste endereço Cloudflare (HTTP 404)." : `Serviço indisponível (HTTP ${response.status}).`) };
    if (!data || typeof data.configured !== "boolean") return { available: false, reason: "O endpoint de IA não retornou JSON válido. Verifique o roteamento da implantação Cloudflare." };
    return {
      available: data?.available === true && data?.configured === true,
      modelName: data?.modelName ?? null,
      modelVersion: data?.modelVersion ?? null,
      inferenceVerified: data?.inferenceVerified === true,
      reason: data?.reason ?? (data?.configured ? "Chave configurada; inferência ainda não testada." : "Serviço de IA ainda não configurado.")
    };
  } catch (error) {
    return { available: false, reason: error?.name==="TimeoutError" ? "O serviço de IA não respondeu dentro do prazo. Tente novamente quando a conexão estiver estável." : "Não foi possível consultar o serviço de IA neste ambiente." };
  }
}

export async function segmentRockFragments(file, { endpoint = DEFAULT_FRAGMENTATION_AI_ENDPOINT, fetchImpl = fetch, signal, metadata = {}, accessToken, commercialScope, timeoutMs=110000 } = {}) {
  if (!file) throw new Error("Selecione uma fotografia antes de iniciar a análise.");
  if (!accessToken) throw new FragmentationAIUnavailableError("Entre no BLAST DESIGN para validar o acesso ao serviço de IA.");
  const form = new FormData();
  form.append("image", file, file.name || "fragmentation-image");
  form.append("metadata", JSON.stringify(metadata));
  let response,payload;
  try {
    ({response,payload}=await withRequestDeadline(async requestSignal=>{
      const response=await fetchImpl(endpoint,{method:"POST",body:form,headers:{Accept:"application/json",Authorization:`Bearer ${accessToken}`,...(commercialScope?{"x-bd-account":commercialScope.accountId,"x-bd-project":commercialScope.projectId}:{})},signal:requestSignal});
      return {response,payload:await readApiResponse(response)};
    },timeoutMs,signal));
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    if (error?.name === "TimeoutError") throw new FragmentationAIUnavailableError("O serviço de IA excedeu o tempo de espera. Não houve nova tentativa automática; preserve suas medições e tente novamente se necessário.");
    throw new FragmentationAIUnavailableError();
  }
  if ([404, 501, 503].includes(response.status)) throw new FragmentationAIUnavailableError(payload?.error || "O modelo de IA ainda não está implantado neste ambiente.");
  if (!response.ok) throw new Error(payload?.error || `Falha na análise por IA (HTTP ${response.status}).`);
  if (!payload) throw new Error("O endpoint não retornou JSON de segmentação. Verifique a implantação Cloudflare.");
  const expectedWidth=Number(metadata.imageWidth), expectedHeight=Number(metadata.imageHeight);
  if (expectedWidth>0 && expectedHeight>0 && (Number(payload.imageWidth)!==expectedWidth || Number(payload.imageHeight)!==expectedHeight)) {
    throw new Error("As dimensões retornadas pela IA não correspondem à fotografia original. As medições existentes foram preservadas.");
  }
  return normalizeSegmentationResponse(payload, { width: Number(payload.imageWidth), height: Number(payload.imageHeight) });
}


