import "./commercial-sandbox.css";
import {isSandboxOrigin} from "./commercial-sandbox-origin.js";
import { PLANS, quotePlan, formatBRL } from "./commercial-plans.js";
import { supabase } from "./supabase.js";

const list=document.querySelector("#plan-list");
const proposal=document.querySelector("#proposal");
const admin=document.querySelector("#admin-panel");
const authStatus=document.querySelector("#lab-auth-status");
const check=document.querySelector("#test-connection");
const status=document.querySelector("#connection-status");
let period="monthly";
let selected=null;
let sessionEpoch=0;
let sessionUser=null;
const checkoutControls=document.querySelector("#checkout-controls");
const createCheckout=document.querySelector("#create-checkout");
const checkoutStatus=document.querySelector("#checkout-status");
const checkoutHistory=document.querySelector("#checkout-history");
const checkoutList=document.querySelector("#checkout-history-list");
const historyStatus=document.querySelector("#checkout-history-status");
const legacyList=document.querySelector("#legacy-history-list");
const legacyStatus=document.querySelector("#legacy-history-status");

let checkoutBusy=false;
let checkoutEnabled=false;
createCheckout.disabled=true;
const eligible=()=>Boolean(sessionUser)&&isSandboxOrigin(location.origin);
function safeCheckoutLink(raw){
  try{
    const u=new URL(raw);
    return u.origin==="https://sandbox.asaas.com"&&!u.username&&!u.password&&!u.hash&&(/^\/checkoutSession\/show(?:\/[0-9a-f-]{36})?$/i).test(u.pathname);
  }catch{return false;}
}
async function checkoutRequest(method,body,epoch,query=""){
  const {data:{session},error}=await supabase.auth.getSession();
  if(error||!session?.access_token||session.user.id!==sessionUser||epoch!==sessionEpoch||!eligible())throw Error("session");
  const response=await fetch("/api/comercial/checkout"+query,{method,headers:{authorization:"Bearer "+session.access_token,...(body?{"content-type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:"no-store",signal:AbortSignal.timeout(35000)});
  return {response,result:await response.json()};
}
function renderAttempts(attempts,scope,target){
  target.replaceChildren();
  const states={creating:"Preparando",ready:"Checkout criado · pagamento não confirmado",unknown:"Resultado não confirmado",rejected:"Solicitação recusada",expired:"Prazo do checkout encerrado"};
  if(!attempts.length){target.textContent="Nenhuma tentativa registrada.";return;}
  for(const item of attempts){
    const card=document.createElement("article");card.className="checkout-attempt";
    const name=document.createElement("strong");
    name.textContent=(PLANS.find(p=>p.id===item.planId)?.name||"Plano")+" · "+formatBRL(item.amountCents)+" / "+(item.period==="annual"?"ano":"mês");
    const detail=document.createElement("p");detail.textContent=states[item.state]||"Estado não confirmado";
    card.append(name,detail);
    if(scope==="isolated"&&item.link&&safeCheckoutLink(item.link)){
      const a=document.createElement("a");a.className="secondary";a.href=item.link;a.target="_blank";a.rel="noopener noreferrer";a.textContent="Abrir checkout Sandbox";card.append(a);
    }
    if(item.reconcileAvailable===true){
      const verify=document.createElement("button");verify.type="button";verify.className="secondary";verify.textContent="Consultar pagamento de teste";
      verify.onclick=async()=>{
        const epoch=sessionEpoch;verify.disabled=true;detail.textContent="Consultando cobrança no Asaas…";
        try{
          const {result}=await checkoutRequest("GET",null,epoch,"?scope="+scope+"&reconcile="+encodeURIComponent(item.id));
          if(epoch===sessionEpoch)detail.textContent=result.message||"Pagamento não confirmado.";
        }catch{if(epoch===sessionEpoch)detail.textContent="Pagamento não confirmado. Tente mais tarde.";}
        finally{verify.disabled=false;}
      };card.append(verify);
    }
    target.append(card);
  }
}
async function refreshHistory(){
  if(!eligible())return;
  const epoch=sessionEpoch;
  checkoutEnabled=false;createCheckout.disabled=true;
  historyStatus.textContent="Consultando banco de teste isolado…";
  legacyStatus.textContent="Consultando histórico anterior…";
  const refresh=async(scope,target,info)=>{
    try{
      const {response,result}=await checkoutRequest("GET",null,epoch,"?scope="+scope);
      if(epoch!==sessionEpoch)return;
      if(!response.ok||result.environment!=="sandbox"||result.scope!==scope||!Array.isArray(result.attempts)){
        target.replaceChildren();
        info.textContent=result.message||"Não foi possível consultar o histórico. Tente atualizar.";
        return;
      }
      renderAttempts(result.attempts,scope,target);
      if(scope==="legacy"){info.textContent="Somente consulta; novas tentativas não são gravadas aqui.";return;}
      checkoutEnabled=result.checkoutEnabled===true;
      createCheckout.disabled=!checkoutEnabled||checkoutBusy;
      info.textContent=checkoutEnabled?"Banco isolado autenticado e pronto para testes.":"Criação de checkout de teste suspensa.";
    }catch{if(epoch===sessionEpoch){target.replaceChildren();info.textContent="Não foi possível consultar o histórico. Tente atualizar.";}}
  };
  await Promise.all([refresh("isolated",checkoutList,historyStatus),refresh("legacy",legacyList,legacyStatus)]);
}
document.querySelector("#refresh-checkouts").onclick=refreshHistory;
createCheckout.onclick=async()=>{
  if(!eligible()||!selected||checkoutBusy||!checkoutEnabled)return;
  const epoch=sessionEpoch;
  const planId=selected,requestedPeriod=period;
  checkoutBusy=true;createCheckout.disabled=true;
  checkoutStatus.textContent="Criando checkout no Asaas Sandbox…";
  try{
    const {response,result}=await checkoutRequest("POST",{planId,period:requestedPeriod},epoch,"?scope=isolated");
    if(epoch!==sessionEpoch)return;
    if(result.environment!=="sandbox")throw Error("environment");
    checkoutStatus.textContent=result.message||"Resultado não confirmado. Atualize o histórico.";
    if(response.ok&&result.attempt?.link&&safeCheckoutLink(result.attempt.link)){
      // Never navigate automatically. The administrator deliberately opens the hosted test checkout.
      const link=document.createElement("a");link.href=result.attempt.link;link.target="_blank";link.rel="noopener noreferrer";link.className="secondary checkout-direct";link.textContent="Abrir checkout Sandbox";checkoutStatus.append(" ",link);
    }
    await refreshHistory();
  }catch{if(epoch===sessionEpoch)checkoutStatus.textContent="Resultado não confirmado. Consulte o histórico antes de repetir.";}
  finally{checkoutBusy=false;createCheckout.disabled=!checkoutEnabled;}
};

function showProposal(){
  if(!selected){proposal.hidden=true;return;}
  const plan=PLANS.find(p=>p.id===selected);
  const quote=quotePlan(selected,period);
  document.querySelector("#proposal-amount").textContent=`${plan.name} · ${formatBRL(quote.totalCents)} ${period==="annual"?"por ano":"por mês"}`;
  proposal.hidden=false;
  checkoutControls.hidden=!eligible();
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
const returned=new URLSearchParams(location.search).get("checkout");
if(["returned","canceled","expired"].includes(returned)){
  const notice=document.createElement("p");notice.className="proposal";
  notice.setAttribute("role","status");notice.textContent="Retorno do checkout de testes. O retorno não confirma pagamento nem libera acesso. Consulte seu histórico.";
  list.before(notice);
}

async function showAdmin(session){
  const epoch=++sessionEpoch;
  sessionUser=null;
  checkoutEnabled=false;createCheckout.disabled=true;
  admin.hidden=true;authStatus.hidden=false;
  checkoutControls.hidden=true;checkoutHistory.hidden=true;checkoutList.replaceChildren();legacyList.replaceChildren();checkoutStatus.textContent="";historyStatus.textContent="";legacyStatus.textContent="";
  status.textContent="";
  if(!session?.user?.id||!session.access_token)return;
  // Presentation only. The API independently checks the live session and admin role.
  if(!isSandboxOrigin(location.origin))return;
  const {data,error}=await supabase.from("bd_profiles").select("role,active").eq("user_id",session.user.id).maybeSingle();
  if(epoch!==sessionEpoch||error||data?.role!=="admin"||data.active!==true)return;
  sessionUser=session.user.id;
  admin.hidden=false;authStatus.hidden=true;
  checkoutControls.hidden=!eligible();checkoutHistory.hidden=!eligible();
  if(eligible())void refreshHistory();
}
supabase.auth.onAuthStateChange((_event,session)=>{setTimeout(()=>{void showAdmin(session).catch(()=>{});},0);});
check.onclick=async()=>{
  const epoch=sessionEpoch;
  check.disabled=true;
  status.textContent="Consultando o ambiente de testes…";
  try{
    const {data:{session},error}=await supabase.auth.getSession();
    if(!eligible()||error||!session?.access_token||session.user.id!==sessionUser||epoch!==sessionEpoch)throw new Error("session");
    const response=await fetch("/api/comercial/health",{headers:{authorization:`Bearer ${session.access_token}`},cache:"no-store",signal:AbortSignal.timeout(15000)});
    const result=await response.json();
    if(epoch!==sessionEpoch)return;
    if(response.ok&&result.connected===true&&result.environment==="sandbox"&&result.checkoutEnabled===false){
      const database={verified:" Banco isolado de assinaturas autenticado.",not_configured:" Banco isolado ainda não configurado.",unavailable:" Banco isolado ainda não confirmado."};
      status.textContent="Conexão autenticada confirmada. Nenhuma cobrança criada."+(database[result.isolatedDatabaseStatus]||"");
      return;
    }
    const messages={missing_secret:"Segredo ASAAS_API_KEY ausente nesta implantação. Configure a chave de testes como Segredo no ambiente de Prévia do projeto Cloudflare correto e gere uma nova implantação.",sandbox_required:"Configure ASAAS_API_URL como texto no mesmo ambiente de Prévia: https://api-sandbox.asaas.com/v3.",credential_rejected:"A chave ou a permissão de consulta foi recusada.",rate_limited:"Limite de consultas atingido. Tente mais tarde.",unauthorized:"A conta não tem autorização para este diagnóstico.",timeout:"A consulta excedeu o tempo limite."};
    status.textContent=messages[result.status]||"Não foi possível confirmar a conexão. Confira a implantação e tente novamente.";
  }catch{
    if(epoch===sessionEpoch)status.textContent="Não foi possível confirmar a conexão. Confira sua sessão e a rede.";
  }finally{check.disabled=false;}
};
