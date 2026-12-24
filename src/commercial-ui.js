import "./commercial.css";
import { PLANS, quotePlan, formatBRL } from "./commercial-plans.js";
import { supabase } from "./supabase.js";

const list=document.querySelector("#plan-list");
const proposal=document.querySelector("#proposal");
const admin=document.querySelector("#admin-panel");
const check=document.querySelector("#test-connection");
const status=document.querySelector("#connection-status");
let period="monthly";
let selected=null;
let sessionEpoch=0;
let sessionUser=null;

function showProposal(){
  if(!selected){proposal.hidden=true;return;}
  const plan=PLANS.find(p=>p.id===selected);
  const quote=quotePlan(selected,period);
  document.querySelector("#proposal-amount").textContent=`${plan.name} · ${formatBRL(quote.totalCents)} ${period==="annual"?"por ano":"por mês"}`;
  proposal.hidden=false;
}
function render(){
  // All card content is authored catalog data, never taken from network or user input.
  list.innerHTML=PLANS.map(p=>{
    const q=quotePlan(p.id,period);
    return `<article class="plan ${p.id==="empresarial"?"featured":""}">
      <h2>${p.name}</h2><p class="description">${p.description}</p>
      <div class="price">${formatBRL(q.monthlyEquivalentCents)} <small>/mês</small></div>
      <p class="billing">${period==="annual"?formatBRL(q.totalCents)+" cobrados por ano":"Cobrança mensal proposta"}</p>
      <ul class="usage">
        <li><strong>${p.seats}</strong> ${p.seats===1?"usuário":"usuários"}</li>
        <li><strong>${p.projects??"Ilimitados"}</strong> projetos ativos</li>
        <li><strong>${p.aiAnalyses}</strong> análises de fragmentação por IA/mês</li>
      </ul>
      <ul class="features">${p.features.map(f=>`<li>${f}</li>`).join("")}</ul>
      <button type="button" class="primary" data-plan="${p.id}">Simular escolha</button>
    </article>`;
  }).join("");
  list.querySelectorAll("[data-plan]").forEach(button=>button.onclick=()=>{
    selected=button.dataset.plan;
    showProposal();
    proposal.scrollIntoView({block:"nearest",behavior:"smooth"});
  });
  showProposal();
}
document.querySelectorAll('[name="period"]').forEach(input=>input.onchange=()=>{period=input.value;render();});
document.querySelector("#reset-proposal").onclick=()=>{selected=null;showProposal();list.querySelector("button")?.focus();};
render();

async function showAdmin(session){
  const epoch=++sessionEpoch;
  sessionUser=null;
  admin.hidden=true;
  status.textContent="";
  if(!session?.user?.id||!session.access_token)return;
  // Presentation only. The API independently checks the live session and admin role.
  const {data,error}=await supabase.from("bd_profiles").select("role,active").eq("user_id",session.user.id).maybeSingle();
  if(epoch!==sessionEpoch||error||data?.role!=="admin"||data.active!==true)return;
  sessionUser=session.user.id;
  admin.hidden=false;
}
supabase.auth.onAuthStateChange((_event,session)=>{setTimeout(()=>{void showAdmin(session).catch(()=>{});},0);});
check.onclick=async()=>{
  const epoch=sessionEpoch;
  check.disabled=true;
  status.textContent="Consultando o ambiente de testes…";
  try{
    const {data:{session},error}=await supabase.auth.getSession();
    if(error||!session?.access_token||session.user.id!==sessionUser||epoch!==sessionEpoch)throw new Error("session");
    const response=await fetch("/api/comercial/health",{headers:{authorization:`Bearer ${session.access_token}`},cache:"no-store",signal:AbortSignal.timeout(15000)});
    const result=await response.json();
    if(epoch!==sessionEpoch)return;
    if(response.ok&&result.connected===true&&result.environment==="sandbox"&&result.checkoutEnabled===false){
      status.textContent="Conexão autenticada confirmada. Nenhuma cobrança criada.";
      return;
    }
    const messages={missing_secret:"Segredo ASAAS_API_KEY ausente nesta implantação. Configure a chave de testes como Segredo no ambiente de Prévia do projeto Cloudflare correto e gere uma nova implantação.",sandbox_required:"Configure ASAAS_API_URL como texto no mesmo ambiente de Prévia: https://api-sandbox.asaas.com/v3.",credential_rejected:"A chave ou a permissão de consulta foi recusada.",rate_limited:"Limite de consultas atingido. Tente mais tarde.",unauthorized:"A conta não tem autorização para este diagnóstico.",timeout:"A consulta excedeu o tempo limite."};
    status.textContent=messages[result.status]||"Não foi possível confirmar a conexão. Confira a implantação e tente novamente.";
  }catch{
    if(epoch===sessionEpoch)status.textContent="Não foi possível confirmar a conexão. Confira sua sessão e a rede.";
  }finally{check.disabled=false;}
};
