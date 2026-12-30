import "./commercial.css";
import "./admin-billing.css";
import {supabase} from "./supabase.js";
import {createAdminSessionGuard} from "./admin-session-guard.js";
const $=id=>document.getElementById(id);
const status=$("billing-status"),refresh=$("billing-refresh"),list=$("billing-list"),metrics=$("billing-metrics"),pages=$("billing-pages"),prev=$("billing-prev"),next=$("billing-next"),history=$("billing-history");
const official="https://blast-design-br.pages.dev", money=c=>Number.isSafeInteger(c)?(c/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"}):"Não informado",date=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v.split("-").reverse().join("/"):"—";
const subLabel={ACTIVE:"Ativa",INACTIVE:"Inativa",EXPIRED:"Expirada",DELETED:"Removida",UNKNOWN:"Não reconhecida"};
const payLabel={PENDING:"Pendente",RECEIVED:"Recebida",CONFIRMED:"Confirmada",OVERDUE:"Vencida",REFUNDED:"Estornada",RECEIVED_IN_CASH:"Recebida em dinheiro",REFUND_REQUESTED:"Estorno solicitado",REFUND_IN_PROGRESS:"Estorno em andamento",CHARGEBACK_REQUESTED:"Contestação solicitada",CHARGEBACK_DISPUTE:"Contestação em análise",AWAITING_CHARGEBACK_REVERSAL:"Aguardando reversão",DUNNING_REQUESTED:"Cobrança em negociação",DUNNING_RECEIVED:"Negociação recebida",AWAITING_RISK_ANALYSIS:"Análise de risco",UNKNOWN:"Não reconhecida"};
const cycleLabel={WEEKLY:"Semanal",BIWEEKLY:"Quinzenal",MONTHLY:"Mensal",BIMONTHLY:"Bimestral",QUARTERLY:"Trimestral",SEMIANNUALLY:"Semestral",YEARLY:"Anual",UNKNOWN:"Não informado"};
let offset=0,hasMore=false;
function node(tag,text,cls){const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;}
function empty(where,text){where.replaceChildren(node("div",text,"billing-empty"));}
function pair(label,value,cls){const e=node("div");e.append(node("small",label),node("strong",value,cls));return e;}
function tone(s){return "billing-state "+(["ACTIVE","RECEIVED","CONFIRMED","RECEIVED_IN_CASH"].includes(s)?"is-green":["OVERDUE","REFUNDED","EXPIRED","DELETED","INACTIVE"].includes(s)?"is-red":"");}
function clearHistory(){history.hidden=true;$("billing-history-list").replaceChildren();}
function clearData(){metrics.replaceChildren();metrics.hidden=true;pages.hidden=true;list.replaceChildren();clearHistory();offset=0;hasMore=false;}
function renderRows(body){
 offset=body.offset;hasMore=body.hasMore===true;
 list.replaceChildren();metrics.replaceChildren();
 const active=body.rows.filter(x=>x.status==="ACTIVE").length,others=body.rows.length-active;
 for(const [label,value] of [["Total do grupo",body.total??"—"],["Ativas nesta página",active],["Outras nesta página",others]]){
  const e=node("div",null,"billing-metric");e.append(node("span",label),node("strong",String(value)));metrics.append(e);
 }
 metrics.hidden=false;
 if(!body.rows.length)empty(list,"Nenhuma assinatura encontrada no grupo administrativo. Crie uma assinatura no Asaas para um cliente desse grupo.");
 for(const r of body.rows){
  const e=node("article",null,"billing-row");
  e.append(pair("Assinatura",r.id),pair("Valor / ciclo",money(r.valueCents)+" · "+(cycleLabel[r.cycle]||"Não informado")),pair("Situação",subLabel[r.status]||"Não reconhecida",tone(r.status)),pair("Próxima cobrança",date(r.nextDueDate)));
  const btn=node("button","Ver pagamentos","secondary");btn.type="button";btn.addEventListener("click",()=>load(offset,r.id));e.append(btn);list.append(e);
 }
 pages.hidden=body.rows.length===0&&offset===0&&!hasMore;prev.disabled=offset===0;next.disabled=!hasMore;
 $("billing-page-text").textContent="Página "+(Math.floor(offset/body.limit)+1);
}
function renderHistory(h){
 history.hidden=false;$("billing-history-label").textContent=h.subscription;
 const target=$("billing-history-list");target.replaceChildren();
 if(!h.rows.length)empty(target,"Nenhuma cobrança gerada para esta assinatura.");
 for(const p of h.rows){const row=node("article",null,"billing-row");row.append(pair("Cobrança",p.id),pair("Valor",money(p.valueCents)),pair("Situação",payLabel[p.status]||"Não reconhecida",tone(p.status)),pair("Vencimento",date(p.dueDate)));if(p.paymentDate)row.append(pair("Data de pagamento",date(p.paymentDate)));target.append(row);}
 if(h.hasMore)target.append(node("p","O Asaas retornou uma parte do histórico. Veja todas as cobranças pela plataforma de pagamento.","billing-note"));
 history.scrollIntoView({block:"nearest"});
}
const guard=createAdminSessionGuard(()=>{
 clearData();refresh.disabled=location.origin!==official;prev.disabled=next.disabled=true;
 status.textContent="Entre novamente ou atualize para consultar dados financeiros.";
});
async function load(page=0,subscription=null){
 if(location.origin!==official)return;
 const ticket=guard.begin();if(!ticket)return;
 refresh.disabled=prev.disabled=next.disabled=true;
 clearHistory();status.textContent="Consultando dados do grupo no Asaas…";
 try{
  const {data,error}=await supabase.auth.getSession(),session=data?.session;
  if(!guard.current(ticket))return;
  if(error||!guard.bind(ticket,session)){clearData();status.textContent="Entre com a conta responsável pelo faturamento.";return;}
  const p=new URLSearchParams({offset:String(page)});if(subscription)p.set("subscription",subscription);
  const response=await fetch("/api/comercial/faturamento-administrativo?"+p.toString(),{headers:{authorization:"Bearer "+session.access_token},cache:"no-store",redirect:"error",signal:ticket.controller.signal});
  const body=await response.json();if(!guard.current(ticket))return;
  if(!response.ok||!Array.isArray(body.rows)){clearData();status.textContent=typeof body.message==="string"?body.message:"Consulta indisponível.";return;}
  renderRows(body);status.textContent="Consulta concluída. Os dados abaixo vêm da conta Asaas de produção.";
  if(body.history)renderHistory(body.history);
 }catch{if(guard.current(ticket)){clearData();status.textContent="Falha de conexão. Nenhum registro foi alterado.";}}
 finally{if(guard.finish(ticket)){refresh.disabled=location.origin!==official;prev.disabled=offset===0;next.disabled=!hasMore;}}
}
refresh.addEventListener("click",()=>load(0));prev.addEventListener("click",()=>load(Math.max(0,offset-25)));next.addEventListener("click",()=>load(offset+25));$("billing-close-history").addEventListener("click",clearHistory);
if(location.origin!==official){refresh.disabled=true;status.textContent="Consulta disponível somente na versão oficial.";}
supabase.auth.onAuthStateChange((event,session)=>guard.authChange(event,session));
window.addEventListener("pagehide",guard.invalidate);
