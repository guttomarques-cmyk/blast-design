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


// Commercial access always uses explicit account AND project scope. A caller
// cannot substitute a legacy profile, customer portal membership, or sandbox.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function requireAnalysisAccess(request,fetchImpl=fetch){
 const account=request.headers.get("x-bd-account"),project=request.headers.get("x-bd-project");
 if(!account&&!project)return requireFragmentationAdmin(request,fetchImpl);
 const token=(request.headers.get("authorization")||"").match(/^Bearer\s+(.+)$/i)?.[1];
 if(!token||!UUID.test(account||"")||!UUID.test(project||""))return {ok:false,response:json({error:"Escopo comercial inválido."},403)};
 const headers={apikey:SUPABASE_PUBLISHABLE_KEY,authorization:"Bearer "+token,"content-type":"application/json"};
 const check=async reserve=>{
  try{
   const r=await fetchImpl(SUPABASE_URL+"/rest/v1/rpc/bd_commercial_analysis_request",{method:"POST",headers,body:JSON.stringify({p_account:account,p_project:project,p_reserve:reserve})});
   if(!r.ok)return {ok:false,response:json({error:"Não foi possível confirmar a autorização comercial."},403)};
   const answer=await r.json();
   if(answer.status===(reserve?"reserved":"ok"))return {ok:true};
   return {ok:false,response:json({error:answer.status==="limit"?"Cota mensal de IA atingida.":"Projeto, plano ou permissão indisponível."},answer.status==="limit"?429:403)};
  }catch{return {ok:false,response:json({error:"Não foi possível conferir a cota de IA."},503)};}
 };
 const access=await check(false);if(!access.ok)return access;
 // The provider handler calls reserve only after validating the request.
 return {ok:true,userId:"commercial:"+account,reserve:()=>check(true)};
}
