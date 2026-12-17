import { requireFragmentationAdmin } from "../../_lib/fragmentation-auth.js";

export async function onRequestGet({ request, env }) {
  const authorization = await requireFragmentationAdmin(request);
  if (!authorization.ok) return authorization.response;
  const configured = Boolean(env.ROBOFLOW_API_KEY);
  return new Response(JSON.stringify({
    available: configured,
    modelReady: configured,
    modelName: configured ? "Roboflow SAM 3" : null,
    modelVersion: configured ? "sam3/sam3_final" : null,
    reason: configured ? null : "A chave privada do Roboflow ainda não foi configurada no servidor."
  }), {
    status: 200,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}
