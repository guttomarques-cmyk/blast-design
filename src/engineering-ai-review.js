import {supabase} from "./supabase.js";
import {makeReviewSnapshot,ENGINEERING_AI_MODEL} from "./engineering-ai-contract.js";
const el=(tag,text,className)=>{const node=document.createElement(tag);if(text)node.textContent=text;if(className)node.className=className;return node;};
export function mountEngineeringReview(out,report,history,commercial=null){
 const heading=out.querySelector(".app-section-heading");if(!heading)return;
 const panel=el("section","","ei-panel ei-no-print");panel.setAttribute("aria-label","Revisão assistida por IA");
 panel.append(el("h3","Revisão assistida por IA"),el("p","A IA interpreta e prioriza um resumo de completude, histórico documental, fontes e consistência contábil. Não envia nomes, notas, fotografias, valores monetários ou parâmetros operacionais. As evidências são verificadas pelo sistema; a conclusão exige revisão humana."));
 const button=el("button","Analisar registros com IA","ei-btn");button.type="button";
 const status=el("p","","ei-library-status");status.setAttribute("role","status");status.setAttribute("aria-live","polite");
 const results=el("div");results.hidden=true;panel.append(button,status,results);heading.after(panel);
 let pending=false;
 button.addEventListener("click",async()=>{
  if(pending)return;
  if(!commercial&&sessionStorage.getItem("bd-demo-active")==="1"){status.textContent="A revisão por IA requer uma conta administrativa ativa e não está disponível em demonstração.";return;}
  let snapshot;try{snapshot=makeReviewSnapshot(report,history);}catch{status.textContent="Resumo inconsistente. Revise os dados e gere a análise novamente.";return;}
  if(!window.confirm("Enviar somente o resumo agregado à Cloudflare Workers AI? A solicitação consome uma análise da cota disponível."))return;
  pending=true;button.disabled=true;button.textContent="Analisando...";status.textContent="Consultando o modelo real. Aguarde.";
  results.hidden=true;results.replaceChildren();
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),35000);
  try{
   commercial?.check();const {data,error}=await supabase.auth.getSession();commercial?.check();const token=data?.session?.access_token;
   if(error||!token)throw Error("Entre com sua conta administrativa para usar a IA.");
   const response=await fetch("/api/engenharia/revisao",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+token,...(commercial?{"x-bd-account":commercial.accountId,"x-bd-project":commercial.projectId}:{})},body:JSON.stringify(snapshot),signal:controller.signal,cache:"no-store"});
   let body;try{body=await response.json();}catch{throw Error("A integração de IA não está disponível neste ambiente.");}
   if(!response.ok)throw Error(typeof body?.error==="string"?body.error:"Não foi possível consultar a IA.");
   if(body?.model!==ENGINEERING_AI_MODEL||body?.provider!=="Cloudflare Workers AI"||!Array.isArray(body?.review?.findings)||!body.review.findings.length)throw Error("Resposta da IA não reconhecida.");
   if(!panel.isConnected)return;
   results.append(el("h4","Prioridades sugeridas pela IA"));
   const list=el("ol");for(const entry of body.review.findings){const item=el("li");item.append(el("strong",entry.title),el("p",entry.fact),el("p","Conferência: "+entry.action));list.append(item);}
   results.append(list,el("h4","Conclusão assistida"),el("p",body.review.conclusion),el("small","Modelo: "+body.model+" · "+new Date(body.createdAt).toLocaleString("pt-BR")+". O resultado exige revisão humana; não é salvo automaticamente."));results.hidden=false;
   const include=el("button","Incluir revisão no relatório","ei-btn secondary");include.type="button";
   const includeStatus=el("p","","ei-library-status");includeStatus.setAttribute("role","status");
   results.append(include,includeStatus);
   include.onclick=()=>{
    if(out.querySelector("#ei-save")?.disabled){includeStatus.textContent="Aguarde o salvamento ou gere uma nova análise para incluir a revisão.";return;}
    if(!window.confirm("Você conferiu as evidências? Incluir como sugestão de revisão documental, sem aprovar o projeto?"))return;
    const note=el("section","","ei-ai-reviewed-note");
    note.append(el("h3","Revisão assistida por IA — sugestão conferida pelo usuário"),el("p",body.review.conclusion),el("p","Modelo: "+body.model+" · "+new Date(body.createdAt).toLocaleString("pt-BR")+"."),el("p","Esta nota não equivale a validação técnica ou autorização operacional."));
    const reviewList=el("ul");
    for(const entry of body.review.findings)reviewList.append(el("li",entry.title+": "+entry.fact+" "+entry.action));
    note.append(reviewList);
    out.querySelector(".ei-ai-reviewed-note")?.remove();panel.after(note);
    report.revisaoAssistidaIA={provider:body.provider,model:body.model,createdAt:body.createdAt,reviewedAt:new Date().toISOString(),findings:body.review.findings,conclusion:body.review.conclusion,status:"sugestao_conferida"};
    includeStatus.textContent="Incluída no relatório atual. Utilize Salvar análise ou Imprimir / salvar PDF para registrar.";
    include.disabled=true;
   };
   status.textContent="Revisão recebida de um modelo real. Confira as evidências antes de utilizar a conclusão.";
  }catch(error){if(panel.isConnected)status.textContent=controller.signal.aborted?"A consulta excedeu o tempo limite. Nenhuma resposta foi simulada.":String(error?.message||"Não foi possível concluir a revisão.");}
  finally{clearTimeout(timer);pending=false;button.disabled=false;button.textContent="Analisar registros com IA";}
 });
}

