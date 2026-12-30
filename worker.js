import { onRequest as productionCheckout } from "./functions/api/comercial/checkout-producao.js";
import { onRequest as productionReconcile } from "./functions/api/comercial/reconciliar-producao.js";
import { onRequest as productionWebhook } from "./functions/api/comercial/webhook-producao.js";
import { onRequest as financeDiagnostic } from "./functions/api/comercial/diagnostico-financeiro.js";
import { onRequest as financeBilling } from "./functions/api/comercial/faturamento-administrativo.js";
import { onRequestGet as engineeringReviewGet, onRequestPost as engineeringReviewPost } from "./functions/api/engenharia/revisao.js";
import { onRequestGet } from "./functions/api/fragmentacao/health.js";
import { onRequestPost } from "./functions/api/fragmentacao/segment.js";

function apiError(message, status, allow) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...(allow ? { Allow: allow } : {})
    }
  });
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname.replace(/\/$/, "");
    if (path === "/api/engenharia/revisao") {
      if (request.method === "GET") return engineeringReviewGet({request,env});
      if (request.method === "POST") return engineeringReviewPost({request,env});
      return apiError("Método não permitido.",405,"GET, POST");
    }
    if (path === "/api/engenharia" || path.startsWith("/api/engenharia/")) return apiError("Endpoint de revisão não encontrado.",404);
    if (path === "/api/fragmentacao/health") {
      return request.method === "GET" ? onRequestGet({ request, env }) : apiError("Método não permitido.", 405, "GET");
    }
    if (path === "/api/fragmentacao/segment") {
      return request.method === "POST" ? onRequestPost({ request, env }) : apiError("Método não permitido.", 405, "POST");
    }
    if (path === "/api/fragmentacao" || path.startsWith("/api/fragmentacao/")) {
      return apiError("Endpoint de fragmentação não encontrado.", 404);
    }
    if (path === "/api/comercial/diagnostico-financeiro") {
      return financeDiagnostic({request, env});
    }
    if (path === "/api/comercial/faturamento-administrativo") {
      return financeBilling({request, env});
    }
    // These three handlers retain their hard-disabled launch gates.
    if (path === "/api/comercial/checkout-producao") return productionCheckout({request,env});
    if (path === "/api/comercial/reconciliar-producao") return productionReconcile({request,env});
    if (path === "/api/comercial/webhook-producao") return productionWebhook({request,env});
    if (path === "/api/comercial" || path.startsWith("/api/comercial/")) {
      return apiError("Endpoint comercial não encontrado.", 404);
    }
    return env.ASSETS.fetch(request);
  }
};
