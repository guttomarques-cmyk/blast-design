import {registerPwaUpdate} from "./pwa-update.js";
import {DOCUMENTS,GROUPS,searchDocuments} from "./legal-catalog.js";
import {readFavorites,writeFavorites,savedPdfIds,savePdf,readPdf,deletePdf} from "./legal-pdf-store.js";
registerPwaUpdate();
const $=id=>document.getElementById(id);
const el=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e;};
const button=(txt,fn,cls="action")=>{const b=el("button",txt,cls);b.type="button";b.onclick=fn;return b;};
const link=(txt,url,primary=false)=>{const a=el("a",txt,"action"+(primary?" primary":""));a.href=url;a.target="_blank";a.rel="noopener noreferrer";return a;};
let favorites=new Set(),saved=new Set(),group="all",storageAvailable=true,busy=false;
try{favorites=readFavorites(window.localStorage);}catch{}
function feedback(msg){$("feedback").textContent=msg;}
async function updateSaved(){
 try{saved=await savedPdfIds();}catch{storageAvailable=false;feedback("Armazenamento de PDFs indisponível. Você ainda pode consultar o catálogo e as fontes oficiais.");}
 $("saved-count").textContent=String(saved.size);
}
function updateConnection(){$("connection").textContent=navigator.onLine?"● Conectado":"● Sem internet · acervo local";}
window.addEventListener("online",updateConnection);window.addEventListener("offline",updateConnection);updateConnection();
function folders(){
 const nav=$("folders");nav.replaceChildren();
 for(const [id,label] of [["all","Todos os documentos"],...Object.entries(GROUPS)]){
  const b=button(label,()=>{group=id;folders();render();nav.querySelector('[aria-pressed="true"]')?.focus();},"folder");
  b.dataset.group=id;b.setAttribute("aria-pressed",String(group===id));
  b.append(el("small",String(id==="all"?DOCUMENTS.length:DOCUMENTS.filter(d=>d.group===id).length)));
  nav.append(b);
 }
}
function toggleFavorite(d){
 const next=new Set(favorites);next.has(d.id)?next.delete(d.id):next.add(d.id);
 try{writeFavorites(window.localStorage,next);favorites=next;feedback(next.has(d.id)?"Favorito adicionado.":"Favorito removido.");}
 catch{feedback("Não foi possível salvar o favorito neste navegador.");}
 render();document.querySelector('[data-favorite="'+d.id+'"]')?.focus();
}
async function perform(fn){
 if(busy)return;
 busy=true;
 try{await fn();}catch(e){feedback(e?.name==="QuotaExceededError"?"Espaço insuficiente no aparelho. Remova PDFs antigos e tente novamente.":e?.message||"Não foi possível concluir.");}
 finally{busy=false;render();}
}
function docCard(d){
 const card=el("article",undefined,"doc");card.dataset.document=d.id;
 const top=el("div",undefined,"doc-head"),title=el("div");
 title.append(el("div",d.code,"doc-code"),el("h2",d.title),el("div",d.authority+" · "+d.status,"doc-status"));
 const fav=button(favorites.has(d.id)?"★":"☆",()=>toggleFavorite(d),"fav");fav.dataset.favorite=d.id;fav.setAttribute("aria-label","Favoritar "+d.code);fav.setAttribute("aria-pressed",String(favorites.has(d.id)));
 top.append(title,fav);card.append(top,el("p",d.note));
 const actions=el("div",undefined,"actions");
 actions.append(link(d.group==="ABNT"?"Catálogo oficial":d.group==="NRM"?"Índice oficial ANM":"Fonte oficial",d.url,true));
 if(d.secondaryUrl)actions.append(link(d.secondaryLabel,d.secondaryUrl));
 if(d.relatedUrl)actions.append(link(d.relatedLabel,d.relatedUrl));
 if(d.publicPdf&&storageAvailable){
  const input=el("input");input.type="file";input.accept=".pdf,application/pdf";input.hidden=true;
  input.onchange=()=>{const file=input.files?.[0];if(!file)return;void perform(async()=>{await savePdf(d.id,file);await updateSaved();feedback("PDF salvo neste aparelho. Confirme a edição na fonte oficial antes de utilizá-lo.");});};
  card.append(input);
  const attach=button(saved.has(d.id)?"Substituir PDF salvo":"Salvar PDF no aparelho",()=>{if(!busy)input.click();});attach.disabled=busy;actions.append(attach);
  if(saved.has(d.id)){
   const open=button("Baixar PDF salvo",()=>void perform(async()=>{
    const item=await readPdf(d.id);if(!item?.blob)throw Error("PDF não encontrado. Importe novamente.");
    const url=URL.createObjectURL(item.blob);const a=el("a");a.href=url;a.download=d.id+".pdf";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    feedback("PDF local disponibilizado.");
   }));
   const remove=button("Remover PDF",()=>void perform(async()=>{if(!window.confirm("Remover a cópia local de "+d.code+"?"))return;await deletePdf(d.id);await updateSaved();feedback("Cópia local removida.");}));
   open.disabled=remove.disabled=busy;actions.append(open,remove);
   card.append(el("div","✓ PDF importado disponível offline · edição não verificada","saved"));
  }
 }
 card.append(actions);return card;
}
function render(){
 const docs=searchDocuments({query:$("search").value,group,favoritesOnly:$("favorite-filter").checked,offlineOnly:$("offline-filter").checked,favorites,saved});
 $("count").textContent=docs.length+" "+(docs.length===1?"documento encontrado":"documentos encontrados");
 const list=$("documents");list.replaceChildren(...docs.map(docCard));
 if(!docs.length)list.append(el("p","Nenhum documento corresponde aos filtros.","empty"));
}
$("search").addEventListener("input",render);
$("favorite-filter").addEventListener("change",render);
$("offline-filter").addEventListener("change",render);
folders();void updateSaved().then(render);
