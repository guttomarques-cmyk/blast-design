import './commercial.css';
import './commercial-contracting.css';
import {PLANS,quotePlan,formatBRL} from './commercial-plans.js';
import {contractingAvailability,purchaseIntent,requestHostedCheckout} from './commercial-contracting.js';
const $=id=>document.getElementById(id);
const status=$('contract-status'),details=$('contract-details'),login=$('contract-login'),submit=$('contract-submit'),select=$('contract-plan');
const tell=s=>status.textContent=s;
async function start(){
 const readiness=await contractingAvailability();
 if(!readiness){tell('Contratação ainda indisponível. Nenhuma cobrança ou assinatura foi gerada.');return;}
 const {supabase}=await import('./supabase.js');
 const params=new URLSearchParams(location.search),plan=PLANS.find(p=>p.id===params.get('plano'));
 for(const p of PLANS){const option=document.createElement('option');option.value=p.id;option.textContent=p.name;select.append(option);}
 if(plan)select.value=plan.id;
 if(params.get('periodo')==='annual')document.querySelector('[name="contract-period"][value="annual"]').checked=true;
 const period=()=>document.querySelector('[name="contract-period"]:checked').value;
 const refreshPrice=()=>{$('contract-price').textContent=formatBRL(quotePlan(select.value,period()).totalCents)+(period()==='annual'?' por ano':' por mês');};
 select.onchange=refreshPrice;document.querySelectorAll('[name="contract-period"]').forEach(e=>e.onchange=refreshPrice);refreshPrice();
 $('contract-terms').href=readiness.termsUrl;details.hidden=false;
 const returned=['retorno','cancelado','expirado'].includes(params.get('retorno'));
 tell(returned?'Retorno do checkout recebido. O acesso depende da confirmação financeira do Asaas.':'Escolha seu plano e confirme a identidade antes de contratar.');
 let user=null,session=null,busy=false;
 async function refreshIdentity(){
  const {data:{session:s}}=await supabase.auth.getSession();session=s;
  const {data:{user:u},error}=s?await supabase.auth.getUser():{data:{user:null}};
  user=!error&&u?.email_confirmed_at?u:null;
  login.hidden=!!user;submit.hidden=!user;$('contract-identity').textContent=user?'Conta autenticada: '+(user.email||''):' ';
 }
 await refreshIdentity();
 const auth=async create=>{
  if(busy||!login.reportValidity())return;busy=true;for(const b of login.querySelectorAll('button'))b.disabled=true;
  try{const f=new FormData(login),values={email:f.get('email'),password:f.get('password')};const r=create?await supabase.auth.signUp({...values,options:{emailRedirectTo:location.origin+'/contratacao'}}):await supabase.auth.signInWithPassword(values);
   login.querySelector('[type=password]').value='';if(r.error){tell('Não foi possível confirmar a identificação. Verifique os dados e tente novamente.');return;}await refreshIdentity();tell(user?'Conta confirmada. Revise o valor e os termos.':'Confira seu e-mail para confirmar a conta antes da contratação.');
  }catch{tell('Não foi possível autenticar. Tente novamente.');}finally{busy=false;for(const b of login.querySelectorAll('button'))b.disabled=false;}
 };
 login.onsubmit=e=>{e.preventDefault();void auth(false);};$('contract-create').onclick=()=>{void auth(true);};
 submit.onsubmit=async e=>{
  e.preventDefault();if(busy||!submit.reportValidity()||!submit.elements.accept.checked)return;busy=true;submit.querySelector('button').disabled=true;select.disabled=true;document.querySelectorAll('[name="contract-period"]').forEach(x=>x.disabled=true);
  try{await refreshIdentity();if(!user||!session?.access_token)throw Error('unavailable');const intent=purchaseIntent({planId:select.value,period:period(),owner:user.id,termsVersion:readiness.termsVersion,storage:sessionStorage});
   tell('Solicitando a contratação. Não feche a página.');const url=await requestHostedCheckout({intent,token:session.access_token});location.assign(url);
  }catch(e){tell(e.message==='open_order'?'Há uma contratação anterior em análise. Não faça um novo pagamento.':'Não foi possível confirmar a contratação. Nenhum acesso foi liberado.');}
  finally{busy=false;submit.querySelector('button').disabled=false;select.disabled=false;document.querySelectorAll('[name="contract-period"]').forEach(x=>x.disabled=false);}
 };
}
start().catch(()=>tell('Contratação indisponível. Nenhum pagamento foi solicitado.'));
