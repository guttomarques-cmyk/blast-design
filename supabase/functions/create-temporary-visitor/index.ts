import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};
const respond = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: cors });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return respond(405, { error: "Método não permitido." });

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return respond(500, { error: "Configure os segredos do Supabase na função." });

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return respond(401, { error: "Sessão administrativa necessária." });

  const caller = createClient(url, anonKey, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const { data: userData, error: userError } = await caller.auth.getUser();
  if (userError || !userData.user) return respond(401, { error: "Sessão inválida. Entre novamente como administrador." });
  const { data: isAdmin, error: adminError } = await caller.rpc("bd_is_admin");
  if (adminError || isAdmin !== true) return respond(403, { error: "Somente administradores podem criar acessos provisórios." });

  let input: { full_name?: string; duration_minutes?: number };
  try { input = await req.json(); } catch { return respond(400, { error: "Dados inválidos." }); }
  const fullName = String(input.full_name || "").trim().slice(0, 100);
  const duration = Number(input.duration_minutes);
  const allowed = [15, 30, 60, 240, 1440, 4320];
  if (!fullName) return respond(400, { error: "Informe o nome do cliente." });
  if (!allowed.includes(duration)) return respond(400, { error: "Duração inválida." });

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const stamp = Date.now().toString(36);
  const slug = fullName.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "").slice(0, 24) || "visitante";
  const email = `${slug}.${stamp}@visitante.blastdesign.app`;
  const password = crypto.randomUUID().replace(/-/g, "") + "aA1!";
  const expiresAt = new Date(Date.now() + duration * 60_000).toISOString();

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { full_name: fullName, account_type: "temporary_visitor" }
  });
  if (createError || !created.user) return respond(400, { error: createError?.message || "Não foi possível criar a conta." });

  const { error: profileError } = await admin.from("bd_profiles").insert({
    user_id: created.user.id, full_name: fullName, role: "visitor", company_id: null, active: true, expires_at: expiresAt
  });
  if (profileError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return respond(500, { error: "A conta foi revertida porque não foi possível criar o perfil: " + profileError.message });
  }
  return respond(200, { email, password, full_name: fullName, expires_at: expiresAt, duration_minutes: duration });
});
