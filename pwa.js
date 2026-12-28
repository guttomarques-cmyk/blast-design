let deferredInstallPrompt = null;

function criarBotaoInstalacao() {
  if (document.getElementById("blast-install-button")) return;
  const style = document.createElement("style");
  style.textContent = `
    #blast-install-button{display:none;align-items:center;justify-content:center;gap:9px;padding:11px 14px;min-height:44px;max-width:100%;border:1px solid #b8952e;border-radius:8px;background:#d4af37;color:#15191b;font:750 12px Inter,Arial,sans-serif;cursor:pointer;white-space:normal;overflow-wrap:anywhere}#bd-install-slot #blast-install-button,.bd-auth-card #blast-install-button{width:100%}.bd-auth-card #blast-install-button{margin-top:12px}body>#blast-install-button{margin:12px}
    #blast-install-button:hover{background:#ddbd58}
    #blast-install-button svg{width:17px;height:17px}
    
  `;
  document.head.appendChild(style);
  const button = document.createElement("button");
  button.id = "blast-install-button";
  button.type = "button";
  button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5"/><path d="M5 17v3h14v-3"/></svg> Instalar BLAST DESIGN';
  button.addEventListener("click", async () => {
    if (!deferredInstallPrompt) return;
    const prompt=deferredInstallPrompt;
    button.disabled=true;
    try{await prompt.prompt();await prompt.userChoice;}catch{ /* browser may invalidate the install event */ }
    finally{if(deferredInstallPrompt===prompt)deferredInstallPrompt=null;button.disabled=false;button.style.display=deferredInstallPrompt?"inline-flex":"none";}
  });
  const shell=document.querySelector(".bd-layout");
  const place=()=>{
    const gate=document.getElementById("bd-auth-gate");
    const slot=document.getElementById("bd-install-slot");
    const target=gate&&!gate.hidden?gate.querySelector(".bd-auth-card"):shell&&!shell.hidden&&!document.body.classList.contains("bd-client-only")?slot:document.querySelector(".bd-client-only .bd-content");
    const parent=target||document.body;if(button.parentNode!==parent)parent.appendChild(button);
  };
  place();
  const observer=new MutationObserver(place);
  if(shell)observer.observe(shell,{attributes:true,attributeFilter:["hidden"]});
  observer.observe(document.body,{childList:true,attributes:true,attributeFilter:["class"]});
}

// O registro do service worker é centralizado em src/pwa-update.js.

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  criarBotaoInstalacao();
  document.getElementById("blast-install-button").style.display = "inline-flex";
});

window.addEventListener("appinstalled", () => {
  const button = document.getElementById("blast-install-button");
  if (button) button.style.display = "none";
  deferredInstallPrompt = null;
});
