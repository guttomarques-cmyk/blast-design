// Proposta de lançamento. Este catálogo não autoriza acesso nem gera cobranças.
export const PLANS = Object.freeze([
  Object.freeze({id:"profissional",name:"Profissional",description:"Para técnicos, engenheiros e profissionais independentes.",monthlyCents:19990,seats:1,projects:10,aiAnalyses:20,features:Object.freeze(["Engenharia Inteligente", "Relatórios técnicos em PDF", "Gestão de custos e sismografia"])}),
  Object.freeze({id:"empresarial",name:"Empresarial",description:"Para equipes, pedreiras e empresas de médio porte.",monthlyCents:79990,seats:10,projects:50,aiAnalyses:100,features:Object.freeze(["Todos os módulos técnicos", "Portal do Cliente", "Gestão de equipes e permissões", "Relatórios personalizados"])}),
  Object.freeze({id:"corporativo",name:"Corporativo",description:"Para grandes operações e prestadoras de serviços.",monthlyCents:249990,seats:50,projects:null,aiAnalyses:500,features:Object.freeze(["Todos os módulos técnicos", "Múltiplas unidades", "Controle avançado de permissões", "Suporte prioritário e treinamento de implantação"])})
]);
export const ANNUAL_DISCOUNT_PERCENT = 15;
export function quotePlan(id, period = "monthly"){
  const plan=PLANS.find(p=>p.id===id);
  if(!plan || !["monthly","annual"].includes(period)) throw new RangeError("Plano ou período inválido.");
  const annual=period==="annual";
  const totalCents=annual?Math.round(plan.monthlyCents*12*(100-ANNUAL_DISCOUNT_PERCENT)/100):plan.monthlyCents;
  return {planId:plan.id,period,totalCents,monthlyEquivalentCents:annual?Math.round(totalCents/12):totalCents,currency:"BRL"};
}
export function formatBRL(cents){
  return new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(cents/100);
}
