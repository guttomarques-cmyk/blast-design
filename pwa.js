let deferredInstallPrompt = null;

function criarBotaoInstalacao() {
  if (document.getElementById("blast-install-button")) return;
  const style = document.createElement("style");
  style.textContent = `
    #blast-install-button{position:fixed;right:18px;bottom:18px;z-index:2000;display:none;align-items:center;gap:9px;padding:13px 17px;border:1px solid #ffe05b;border-radius:9px;background:#f2c400;color:#15191b;font:800 12px Inter,Arial,sans-serif;box-shadow:0 8px 28px #0008;cursor:pointer}
    #blast-install-button:hover{background:#ffda24;transform:translateY(-1px)}
    #blast-install-button svg{width:17px;height:17px}
    @media(max-width:560px){#blast-install-button{right:12px;bottom:12px;padding:12px 14px}}
  `;
  document.head.appendChild(style);
  const button = document.createElement("button");
  button.id = "blast-install-button";
  button.type = "button";
  button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5"/><path d="M5 17v3h14v-3"/></svg> Instalar BLAST DESIGN';
  button.addEventListener("click", async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    button.style.display = "none";
  });
  document.body.appendChild(button);
}

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(error => console.error("BLAST DESIGN: falha ao ativar modo instalável.", error));
  });
}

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
