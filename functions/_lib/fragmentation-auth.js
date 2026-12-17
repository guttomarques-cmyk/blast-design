const SUPABASE_URL = "https://biqsdwzdkxdyqkzvaalr.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_PrnCqnN55xOs7cu6JeMeTA_qryYhcln";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

/**
 * Require a current authenticated BLAST DESIGN administrator.
 * The publishable key is public by design; the user's access token and
 * active admin profile are verified with Supabase before billable inference.
 */
export async function requireFragmentationAdmin(request, fetchImpl = fetch) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) {
    return { ok: false, response: json({ error: "Entre no BLAST DESIGN para usar a análise por IA." }, 401) };
  }

  let user;
  try {
    const response = await fetchImpl(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, authorization: `Bearer ${token}`, accept: "application/json" }
    });
    if (!response.ok) {
      return { ok: false, response: json({ error: "Sessão inválida ou expirada. Entre novamente no BLAST DESIGN." }, 401) };
    }
    user = await response.json();
  } catch {
    return { ok: false, response: json({ error: "Não foi possível validar a sessão do BLAST DESIGN." }, 503) };
  }

  if (!user?.id) {
    return { ok: false, response: json({ error: "Sessão inválida. Entre novamente no BLAST DESIGN." }, 401) };
  }

  try {
    const query = new URLSearchParams({ select: "role,active", user_id: `eq.${user.id}`, limit: "1" });
    const response = await fetchImpl(`${SUPABASE_URL}/rest/v1/bd_profiles?${query}`, {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, authorization: `Bearer ${token}`, accept: "application/json" }
    });
    if (!response.ok) {
      return { ok: false, response: json({ error: "Não foi possível confirmar as permissões da conta." }, 503) };
    }
    const profiles = await response.json();
    const profile = Array.isArray(profiles) ? profiles[0] : null;
    if (!profile || profile.active !== true || profile.role !== "admin") {
      return { ok: false, response: json({ error: "A análise por IA está disponível somente para contas administrativas ativas." }, 403) };
    }
  } catch {
    return { ok: false, response: json({ error: "Não foi possível confirmar as permissões da conta." }, 503) };
  }

  return { ok: true, userId: user.id };
}
