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
  async fetch(request, env) {
    const path = new URL(request.url).pathname.replace(/\/$/, "");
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
