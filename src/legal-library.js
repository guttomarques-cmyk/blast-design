const styles = ":host{display:block;min-width:0;color-scheme:dark;--bg:#111518;--surface:#1a2024;--surface2:#20282d;--line:#354047;--text:#edf1f3;--muted:#a5b1b8;--accent:#f2c400}*{box-sizing:border-box}.library-shell{margin:0;background:var(--bg);color:var(--text);font:14px/1.5 Inter,system-ui,Arial,sans-serif}a{color:inherit}button,input{font:inherit}button,a,input,summary{outline-offset:4px}button:focus-visible,a:focus-visible,input:focus-visible,summary:focus-visible{outline:2px solid var(--accent)}.top{display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:64px;background:#171d21;padding:14px max(18px,calc((100% - 1180px)/2));border-bottom:1px solid var(--line)}.back{color:var(--accent);font-weight:800;text-decoration:none;letter-spacing:1px}.top span{color:var(--muted);font-size:12px;text-align:right}main{max-width:1220px;margin:auto;padding:30px 20px 50px}.heading{display:flex;justify-content:space-between;align-items:end;gap:16px;margin-bottom:24px}.heading h1{font-size:clamp(26px,4vw,36px);line-height:1.13;margin:5px 0 8px}.heading p{color:var(--muted);margin:0}.heading .overline{font-size:11px;letter-spacing:1.8px;color:var(--accent);font-weight:800}.date{color:var(--muted);white-space:nowrap;font-size:12px}.date strong{color:var(--text)}.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}.stats>div{border:1px solid var(--line);border-radius:10px;padding:16px;background:var(--surface)}.stats strong{display:block;font-size:28px;line-height:1.2;color:var(--accent)}.stats span{font-size:12px;color:var(--muted)}.notice{margin:18px 0;padding:14px 16px;background:#262719;border-left:3px solid var(--accent);border-radius:8px;color:#e4dba8}.notice p{margin:4px 0 0;font-size:13px}.library-layout{display:grid;grid-template-columns:230px minmax(0,1fr);gap:20px;align-items:start}.folders{display:grid;gap:6px;background:var(--surface);padding:9px;border:1px solid var(--line);border-radius:10px}.folder{display:flex;text-align:left;align-items:center;justify-content:space-between;gap:8px;color:var(--text);background:transparent;border:1px solid transparent;border-radius:6px;padding:12px;cursor:pointer}.folder[aria-pressed=\"true\"]{border-color:#665c1e;background:#30301e;color:var(--accent)}.folder small{color:var(--muted)}.results{min-width:0}.controls{background:var(--surface);border:1px solid var(--line);padding:15px;border-radius:10px}.controls>label{display:block;font-weight:700;margin-bottom:7px}#search{width:100%;padding:12px;border:1px solid #495760;border-radius:7px;background:#11171a;color:var(--text)}.filters{display:flex;flex-wrap:wrap;gap:14px;margin-top:12px;font-size:13px}.filters label{display:flex;align-items:center;gap:6px;cursor:pointer}input[type=checkbox]{accent-color:var(--accent);width:16px;height:16px}.help{margin:12px 0;color:var(--muted);font-size:13px}.help summary{cursor:pointer;color:var(--text)}.help p{padding:10px;background:var(--surface);border-radius:6px}#feedback{font-size:13px;color:var(--accent);margin:8px 0}#feedback:empty{display:none}#count{margin:15px 0 8px;color:var(--muted);font-size:12px}#documents{display:grid;gap:10px}.doc{padding:16px;border:1px solid var(--line);border-radius:10px;background:var(--surface);min-width:0}.doc-head{display:flex;align-items:flex-start;gap:10px;justify-content:space-between}.doc-code{font-size:12px;color:var(--accent);font-weight:800;letter-spacing:.35px}.doc h2{margin:3px 0 5px;font-size:17px;line-height:1.3;overflow-wrap:anywhere}.doc-status{font-size:12px;color:var(--muted)}.doc p{margin:10px 0;color:var(--muted);font-size:13px}.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.action,.fav{display:inline-flex;align-items:center;justify-content:center;border:1px solid #47545b;border-radius:7px;padding:8px 11px;color:var(--text);background:#273137;cursor:pointer;text-decoration:none;font-size:12px}.action.primary{background:var(--accent);border-color:var(--accent);color:#1a1e20;font-weight:800}.action:disabled{opacity:.55;cursor:default}.fav{white-space:nowrap;font-size:17px;padding:6px 9px}.fav[aria-pressed=true]{color:var(--accent);border-color:var(--accent)}.saved{color:#a0dfa8;font-size:12px;margin-top:8px}.empty{padding:24px;background:var(--surface);border-radius:8px;color:var(--muted)}@media(max-width:720px){main{padding:20px 12px 35px}.heading{align-items:start;flex-direction:column;gap:8px}.stats{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.stats>div{padding:12px}.library-layout{display:block}.folders{display:flex;overflow-x:auto;margin-bottom:12px;gap:4px}.folder{flex:none;max-width:210px;white-space:normal}.doc{padding:12px}.doc h2{font-size:16px}.date{white-space:normal}}";
import {DOCUMENTS,GROUPS,searchDocuments} from "./legal-catalog.js";
import {readFavorites,writeFavorites,savedPdfIds,savePdf,readPdf,deletePdf} from "./legal-pdf-store.js";
export function mountLegalLibrary(host,{onBack}={}){
 const root=host.attachShadow({mode:"open"});
 // Shadow DOM isolates library styles from the operational application.
 const style=document.createElement("style");
 style.textContent=styles;
 const shell=document.createElement("div");shell.className="library-shell";
 shell.innerHTML=`<header class="top"><a class="back" href="/" aria-label="Voltar ao BLAST 360">← BLAST 360</a><span id="connection" role="status"></span></header>
<main>
 <div class="heading"><div><p class="overline">BIBLIOTECA TÉCNICA</p><h1>Normas e legislação</h1><p>Consulte as referências oficiais de segurança, saúde e legislação mineral.</p></div><div class="date">Acervo revisado em <strong>28/12/2026</strong></div></div>
 <section class="stats" aria-label="Acervo"><div><strong>36</strong><span>NRs vigentes</span></div><div><strong>22</strong><span>NRMs no índice</span></div><div><strong>147</strong><span>Portaria COLOG</span></div><div><strong id="saved-count">0</strong><span>PDFs no aparelho</span></div></section>
 <aside class="notice"><strong>Consulta responsável</strong><p>Verifique a redação vigente, seus anexos e prazos antes de aplicar uma norma. Este catálogo não substitui a publicação oficial. Uma consulta pública não revoga uma norma.</p></aside>
 <div class="library-layout">
  <nav aria-label="Pastas da biblioteca" id="folders" class="folders"></nav>
  <section class="results" aria-label="Documentos">
   <div class="controls"><label for="search">Pesquisar normas</label><input id="search" type="search" placeholder="Ex.: NR 22, poeira, CIPAMIN, COLOG 147"><div class="filters"><label><input id="favorite-filter" type="checkbox"> Somente favoritos</label><label><input id="offline-filter" type="checkbox"> PDFs salvos</label></div></div>
   <details class="help"><summary>Como consultar sem internet</summary><p>O catálogo é disponível offline após a instalação do cache do BLAST 360. Abra a fonte oficial, baixe o PDF público permitido e selecione “Salvar PDF no aparelho” na respectiva norma. O arquivo é armazenado somente neste navegador e continuará disponível sem internet, salvo se o navegador limpar os dados. As referências ABNT não aceitam cópias. A edição e autenticidade do PDF importado devem ser verificadas pelo usuário.</p></details>
   <p id="feedback" role="status" aria-live="polite"></p><p id="count" aria-live="polite"></p>
   <div id="documents"></div>
  </section>
 </div>
</main>`;
 root.append(style,shell);
 if(onBack){const back=root.querySelector(".back");back.href="#";back.onclick=e=>{e.preventDefault();onBack();};}
 const $=id=>root.getElementById(id);
const el=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e;};
const button=(txt,fn,cls="action")=>{const b=el("button",txt,cls);b.type="button";b.onclick=fn;return b;};
const link=(txt,url,primary=false)=>{const a=el("a",txt,"action"+(primary?" primary":""));a.href=url;a.target="_blank";a.rel="noopener noreferrer";return a;};
let favorites=new Set(),saved=new Set(),group="all",storageAvailable=true,busy=false;
try{favorites=readFavorites(window.localStorage);}catch{}
function feedback(msg){$("feedback").textContent=msg;}
async function updateSaved(){
 try{saved=await savedPdfIds();}catch{storageAvailable=false;feedback("Armazenamento de PDFs indisponível. Você ainda pode consultar o catálogo e as fontes oficiais.");}
 $("saved-count").textContent=String(saved.size);folders();
}
function updateConnection(){$("connection").textContent=navigator.onLine?"● Conectado":"● Sem internet · acervo local";}
window.addEventListener("online",updateConnection);window.addEventListener("offline",updateConnection);updateConnection();
const observer=new MutationObserver(()=>{if(!host.isConnected){observer.disconnect();window.removeEventListener("online",updateConnection);window.removeEventListener("offline",updateConnection);}});
observer.observe(document.body,{childList:true,subtree:true});
function folders(){
 const nav=$("folders");nav.replaceChildren();
 for(const [id,label] of [["all","Todos os documentos"],["favorites","Meus favoritos"],["offline","PDFs no aparelho"],...Object.entries(GROUPS)]){
  const b=button(label,()=>{group=id;$("favorite-filter").checked=false;$("offline-filter").checked=false;folders();render();nav.querySelector('[aria-pressed="true"]')?.focus();},"folder");
  b.dataset.group=id;b.setAttribute("aria-pressed",String(group===id));
  b.append(el("small",String(id==="all"?DOCUMENTS.length:id==="favorites"?favorites.size:id==="offline"?saved.size:DOCUMENTS.filter(d=>d.group===id).length)));
  nav.append(b);
 }
}
function toggleFavorite(d){
 const next=new Set(favorites);next.has(d.id)?next.delete(d.id):next.add(d.id);
 try{writeFavorites(window.localStorage,next);favorites=next;feedback(next.has(d.id)?"Favorito adicionado.":"Favorito removido.");}
 catch{feedback("Não foi possível salvar o favorito neste navegador.");}
 folders();render();root.querySelector('[data-favorite="'+d.id+'"]')?.focus();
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
folders();void updateSaved().then(()=>{if(host.isConnected)render();});
}

