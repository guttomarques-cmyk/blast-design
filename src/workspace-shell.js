// Shared workspace presentation controls. No record, auth or technical model changes.
export function setupWorkspaceShell(doc=document,win=window){
 const sidebar=doc.querySelector(".bd-sidebar"),toggle=doc.getElementById("bd-mobile-menu"),menu=doc.getElementById("bd-sidebar-menu");
 if(!sidebar||!toggle||!menu||sidebar.hasAttribute("data-menu-ready"))return;
 const media=win.matchMedia("(max-width:760px)");
 const setOpen=open=>{
  sidebar.toggleAttribute("data-menu-open",Boolean(open));
  toggle.setAttribute("aria-expanded",String(Boolean(open)));
 };
 sidebar.setAttribute("data-menu-ready","");
 toggle.hidden=false;
 const reset=()=>{setOpen(!media.matches);};
 reset();
 media.addEventListener("change",reset);
 toggle.addEventListener("click",()=>setOpen(toggle.getAttribute("aria-expanded")!=="true"));
 menu.addEventListener("click",event=>{
  if(media.matches&&event.target.closest?.("button,a"))setOpen(false);
 });
 sidebar.addEventListener("keydown",event=>{
  if(event.key==="Escape"&&media.matches&&toggle.getAttribute("aria-expanded")==="true"){setOpen(false);toggle.focus();}
 });
 doc.querySelector(".bd-skip-link")?.addEventListener("click",event=>{
  event.preventDefault();doc.getElementById("bd-main-content")?.focus();
 });
 // Legacy non-transactional writes retain in-memory values when persistence fails.
 // Surface that fact rather than reporting false durability. No record values are emitted.
 win.addEventListener("bd-storage-error",()=>{
  if(doc.getElementById("bd-storage-warning"))return;
  const main=doc.getElementById("bd-main-content");if(!main)return;
  const warning=doc.createElement("div");warning.id="bd-storage-warning";warning.className="bd-storage-warning";warning.setAttribute("role","alert");
  warning.textContent="Uma alteração não pôde ser gravada neste aparelho. Mantenha a tela aberta, confira o registro e tente salvar novamente.";
  main.before(warning);
 });
}
