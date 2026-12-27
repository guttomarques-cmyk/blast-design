// Read-only commercial account entry. Does not elevate a role, unlock a workspace,
// authorize any operational action, or read operational records.
import {isSandboxOrigin} from "./commercial-sandbox-origin.js";
import {PLANS as PLAN_CATALOG} from "./commercial-plans.js";
import {renderCommercialProjectWorkspace} from "./commercial-project-workspace.js";
const PLANS=Object.freeze({profissional:"Profissional",empresarial:"Empresarial",corporativo:"Corporativo"});
const ROLES=Object.freeze({owner:"Titular",manager:"Gestor",member:"Membro",viewer:"Leitor"});
const STATES=Object.freeze({pending:"Aguardando pagamento",verified:"Pagamento verificado",past_due:"Pagamento em atraso",canceled:"Cancelado",refunded:"Estornado",suspended:"Suspenso",review_required:"Validação necessária"});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const own=(map,v)=>typeof v==="string"&&Object.hasOwn(map,v);
export function commercialEntryEnabled({flag,origin,online,hasProfile}){
 return flag==="1"&&isSandboxOrigin(origin)&&online===true&&hasProfile===false;
}
export function parseCommercialAccount(value){
 if(!value||value.status!=="account_only"||value.operationalAccessGranted!==false||
  !Array.isArray(value.memberships)||!value.memberships.length||value.memberships.length>50)return null;
 const seen=new Set(),accounts=[];
 for(const m of value.memberships){
  if(!m||typeof m.accountId!=="string"||!uuid.test(m.accountId)||
    seen.has(m.accountId.toLowerCase())||!own(PLANS,m.planId)||!own(ROLES,m.role)||!own(STATES,m.billingState))return null;
  const plan=PLAN_CATALOG.find(p=>p.id===m.planId),limits=m.limits,usage=m.usage;
  if(!plan||!limits||limits.seats!==plan.seats||limits.projects!==plan.projects||limits.analyses!==plan.aiAnalyses||!usage||
     !["seats","projects","analyses"].every(k=>Number.isSafeInteger(usage[k])&&usage[k]>=0))return null;
  seen.add(m.accountId.toLowerCase());
  accounts.push({accountId:m.accountId,plan:PLANS[m.planId],role:ROLES[m.role],billingState:STATES[m.billingState],
   limits:{seats:limits.seats,projects:limits.projects,analyses:limits.analyses},
   usage:{seats:usage.seats,projects:usage.projects,analyses:usage.analyses}});
 }
 return accounts;
}
export async function fetchCommercialAccount(supabase){
 const {data,error}=await supabase.rpc("bd_commercial_my_account_status");
 if(error)throw Error("Não foi possível consultar a assinatura.");
 return parseCommercialAccount(data);
}
export function clearCommercialAccount(doc=document){for(const node of doc.querySelectorAll("#bd-commercial-account"))node.remove();}
export function renderCommercialAccount(accounts,{onSignOut,client,sessionCurrent=()=>false,doc=document}={}){
 clearCommercialAccount(doc);
 const section=doc.createElement("section");
 section.id="bd-commercial-account";section.className="bd-auth-card";
 section.setAttribute("aria-label","Minha assinatura");
 const heading=doc.createElement("h1");heading.textContent="Minha assinatura";
 const intro=doc.createElement("p");intro.className="bd-auth-copy";
 intro.textContent="Consulta comercial em homologação. O estado da assinatura não libera acesso aos módulos.";
 section.append(heading,intro);
 for(const membership of accounts){
  const card=doc.createElement("div");card.className="app-panel";
  const title=doc.createElement("strong");title.textContent=membership.plan;
  const desc=doc.createElement("p");desc.textContent=membership.role+" • "+membership.billingState;
  card.append(title,desc);
  const quota=doc.createElement("ul");quota.setAttribute("aria-label","Limites comerciais");
  for(const [label,key] of [["Usuários ativos","seats"],["Projetos reservados","projects"],["Análises reservadas no mês","analyses"]]){
   const row=doc.createElement("li");
   row.textContent=label+": "+membership.usage[key]+" / "+(membership.limits[key]===null?"Ilimitado":membership.limits[key]);
   quota.append(row);
  }
  const note=doc.createElement("small");note.textContent="Reservas de capacidade em homologação; não são registros nem análises dos módulos.";
  card.append(quota,note);
  if(client){
   const open=doc.createElement("button");open.type="button";open.className="app-btn secondary";open.textContent="Gerenciar projetos comerciais";
   open.addEventListener("click",()=>{
    if(!section.isConnected||!sessionCurrent())return;
    open.disabled=true;
    renderCommercialProjectWorkspace(card,{client,accountId:membership.accountId,sessionCurrent,doc});
   },{once:true});
   card.append(open);
  }
  section.append(card);
 }
 const plans=doc.createElement("a");plans.href="/planos.html";plans.textContent="Consultar planos";
 const logout=doc.createElement("button");logout.type="button";logout.className="app-btn secondary";logout.textContent="Sair";
 logout.addEventListener("click",onSignOut);section.append(plans,logout);
 doc.body.prepend(section);
 return section;
}
