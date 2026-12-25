import "./commercial.css";
import { PLANS, quotePlan, formatBRL } from "./commercial-plans.js";

const list=document.querySelector("#plan-list");
const proposal=document.querySelector("#proposal");
let period="monthly";
let selected=null;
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
      <p class="billing">${period==="annual"?formatBRL(q.totalCents)+" por ano (proposta)":"Cobrança mensal proposta"}</p>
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
