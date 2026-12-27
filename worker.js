import { onRequestGet as commercialCheckoutGet, onRequestPost as commercialCheckoutPost } from "./functions/api/comercial/checkout.js";
import { onRequestGet as commercialAccountGet, onRequestPost as commercialAccountPost } from "./functions/api/comercial/conta.js";
import { onRequestPost as commercialWebhookPost } from "./functions/api/comercial/webhook.js";
import { onRequestGet as commercialHealthGet } from "./functions/api/comercial/health.js";
import { onRequestGet as engineeringReviewGet, onRequestPost as engineeringReviewPost } from "./functions/api/engenharia/revisao.js";
import { onRequestGet } from "./functions/api/fragmentacao/health.js";
import { onRequestPost } from "./functions/api/fragmentacao/segment.js";

function apiError(message, status, allow) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...(allow ? { Allow: allow } : {})
    }
  });
}

export default {
  async fetch(request, env, context) {
    const path = new URL(request.url).pathname.replace(/\/$/, "");
    if (path === "/api/comercial/conta") {
      if (request.method === "GET") return commercialAccountGet({request,env});
      if (request.method === "POST") return commercialAccountPost({request,env});
      return apiError("Método não permitido.",405,"GET, POST");
    }
    if (path === "/api/comercial/webhook") {
      return request.method === "POST" ? commercialWebhookPost({request,env,waitUntil:context?.waitUntil?.bind(context)}) : apiError("Método não permitido.",405,"POST");
    }
    if (path === "/api/comercial/health") {
      return request.method === "GET" ? commercialHealthGet({request,env}) : apiError("Método não permitido.",405,"GET");
    }
    if (path === "/api/comercial/checkout") {
      if (request.method === "GET") return commercialCheckoutGet({request,env});
      if (request.method === "POST") return commercialCheckoutPost({request,env});
      return apiError("Método não permitido.",405,"GET, POST");
    }
    if (path === "/api/comercial" || path.startsWith("/api/comercial/")) return apiError("Endpoint comercial não encontrado.",404);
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
    return env.ASSETS.fetch(request);
  }
};

