import { requireFragmentationAdmin } from "../../_lib/fragmentation-auth.js";

export async function onRequestGet({ request, env }) {
  const authorization = await requireFragmentationAdmin(request);
  if (!authorization.ok) return authorization.response;
  const configured = Boolean(env.ROBOFLOW_API_KEY?.trim());
  return new Response(JSON.stringify({
    available: configured,
    configured,
    inferenceVerified: false,
    status: configured ? "configured_unverified" : "missing_secret",
    modelName: configured ? "Roboflow SAM 3" : null,
    modelVersion: configured ? "sam3/sam3_final" : null,
    reason: configured ? "Chave configurada. A conexão e a inferência serão confirmadas no primeiro teste com imagem." : "O segredo ROBOFLOW_API_KEY está ausente neste ambiente Cloudflare (produção ou prévia)."
  }), {
    status: 200,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

