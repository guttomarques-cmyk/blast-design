import "./style.css";
import { telaCroqui, iniciarCroqui } from "./croqui.js";

const app = document.getElementById("app");
const painel = document.getElementById("painel-original");

function abrirCroqui(){ painel.hidden=true; app.innerHTML=telaCroqui(); iniciarCroqui(voltarPainel); window.scrollTo(0,0); }
function voltarPainel(){ app.innerHTML=""; painel.hidden=false; window.scrollTo(0,0); }

document.querySelectorAll(".module").forEach(card=>{
 const titulo=card.querySelector("h3")?.textContent?.trim();
 if(titulo==="Croqui de Perfuração"){
  card.classList.add("module-clickable"); card.setAttribute("role","button");card.setAttribute("tabindex","0");
  card.addEventListener("click",abrirCroqui);
  card.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();abrirCroqui();}});
 }
});
