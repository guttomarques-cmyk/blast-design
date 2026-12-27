import { normalizeSam3Response } from "../../_lib/roboflow-sam3.js";
import { requireAnalysisAccess } from "../../_lib/fragmentation-auth.js";

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

function toBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

export async function onRequestPost({ request, env }) {
  const authorization = await requireAnalysisAccess(request);
  if (!authorization.ok) return authorization.response;

  if (!env.ROBOFLOW_API_KEY?.trim()) {
    return json({ error: "O serviço de IA ainda não foi configurado no servidor." }, 503);
  }

  const contentType = request.headers.get("content-type") || "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
    return json({ error: "Envie a imagem usando multipart/form-data." }, 415);
  }

  let form;
  try { form = await request.formData(); }
  catch { return json({ error: "Não foi possível ler o arquivo enviado." }, 400); }

  const image = form.get("image");
  if (!(image instanceof File)) return json({ error: "Arquivo de imagem não encontrado." }, 400);
  if (!ALLOWED_TYPES.has(image.type)) return json({ error: "Formato não suportado. Use JPG, PNG ou WebP." }, 415);
  if (image.size < 20_000) return json({ error: "A imagem é pequena demais para análise." }, 400);
  if (image.size > MAX_IMAGE_BYTES) return json({ error: "A imagem excede o limite de 20 MB do serviço." }, 413);

  let metadata = {};
  try {
    metadata = JSON.parse(String(form.get("metadata") || "{}"));
  } catch {
    return json({ error: "Metadados da imagem inválidos." }, 400);
  }
  const width = Number(metadata.imageWidth);
  const height = Number(metadata.imageHeight);
  if (!(width >= 640 && height >= 640 && width <= 30000 && height <= 30000)) {
    return json({ error: "Dimensões da imagem ausentes ou fora dos limites aceitos." }, 400);
  }

  if(authorization.reserve){const allowance=await authorization.reserve();if(!allowance.ok)return allowance.response;}
  let upstream;
  try {
    const bytes = new Uint8Array(await image.arrayBuffer());
    upstream = await fetch("https://serverless.roboflow.com/sam3/concept_segment", {
      method: "POST",
      // Cloudflare compatibility dates before 2026-12-22 may reject redirect:"error".
      // Manual mode never follows redirects or forwards the secret to another host.
      redirect: "manual",
      signal: AbortSignal.timeout(90_000),
      headers: {
        "Authorization": `Bearer ${env.ROBOFLOW_API_KEY.trim()}`,
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify({
        id: crypto.randomUUID(),
        model_id: "sam3/sam3_final",
        image: { type: "base64", value: toBase64(bytes) },
        prompts: [{ type: "text", text: env.ROBOFLOW_SAM3_PROMPT || "individual rock fragments" }],
        format: "polygon",
        output_prob_thresh: 0.35
      })
    });
  } catch (error) {
    const timeout = error?.name === "TimeoutError" || error?.name === "AbortError";
    return json({ error: timeout ? "O Roboflow excedeu o tempo de espera da inferência." : "Falha de comunicação do servidor com o Roboflow (sem resposta HTTP).", code: timeout ? "UPSTREAM_TIMEOUT" : "UPSTREAM_CONNECTION" }, timeout ? 504 : 502);
  }

  if (upstream.status >= 300 && upstream.status < 400) {
    // Fail closed without reading or exposing the redirect location.
    return json({ error: `O Roboflow retornou um redirecionamento inesperado (HTTP ${upstream.status}); requisição interrompida por segurança.`, code: "UPSTREAM_REDIRECT" }, 502);
  }

  if (!upstream.ok) {
    // Do not forward upstream response bodies: they may contain operational details.
    const messages = {
      401: "O Roboflow recusou a chave de API (HTTP 401). Verifique o segredo do Worker.",
      403: "O Roboflow negou acesso ao modelo (HTTP 403). Confira as permissões da chave.",
      429: "O Roboflow atingiu o limite de requisições ou créditos (HTTP 429)."
    };
    return json({ error: messages[upstream.status] || `O Roboflow recusou a inferência (HTTP ${upstream.status}).` }, 502);
  }

  let payload;
  try { payload = await upstream.json(); }
  catch { return json({ error: "O serviço retornou uma resposta inválida." }, 502); }

  try {
    return json(normalizeSam3Response(payload, width, height));
  } catch {
    return json({ error: "O formato de segmentação retornado pelo SAM 3 ainda não é compatível." }, 502);
  }
}

