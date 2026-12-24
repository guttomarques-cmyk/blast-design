// Wait for report assets for a bounded period. Unavailable images are visible
// omissions instead of silently generating a blank or indefinitely waiting PDF.
export async function prepareReportAssets(doc, {timeoutMs=10000}={}) {
  const images=Array.from(doc.images||[]);
  const cleanups=[];
  let timer;
  const pending=images.map(img=>{
    if(img.complete)return Promise.resolve();
    return new Promise(resolve=>{
      const finish=()=>{cleanup();resolve();};
      const cleanup=()=>{
        img.removeEventListener("load",finish);
        img.removeEventListener("error",finish);
      };
      cleanups.push(cleanup);
      img.addEventListener("load",finish,{once:true});
      img.addEventListener("error",finish,{once:true});
      if(img.complete)finish();
    });
  });
  if(doc.fonts?.ready)pending.push(Promise.resolve(doc.fonts.ready).catch(()=>{}));
  try {
    await Promise.race([Promise.all(pending),new Promise(resolve=>{timer=setTimeout(resolve,timeoutMs);})]);
  } finally {
    clearTimeout(timer);
    cleanups.forEach(fn=>fn());
  }
  return images.filter(img=>!img.complete||!img.naturalWidth);
}

// Keep an explicit print action available when the mobile browser ignores
// automatic printing after asynchronous image preparation. Screen-only UI.
export function installReportPrintControls(doc, print) {
  const toolbar=doc.createElement("div");
  toolbar.className="report-print-toolbar";
  const status=doc.createElement("p");
  status.id="report-print-status";
  status.setAttribute("role","status");
  status.setAttribute("aria-live","polite");
  status.textContent="Preparando fotografias e fontes do documento…";
  const button=doc.createElement("button");
  button.id="report-print-action";
  button.type="button";
  button.textContent="Imprimir / salvar PDF";
  button.disabled=true;
  const invoke=()=>{
    if(button.disabled)return false;
    try{print();return true;}
    catch{status.textContent="Não foi possível abrir a impressão automaticamente. Tente o botão novamente ou use a opção de impressão do navegador.";return false;}
  };
  button.addEventListener("click",invoke);
  toolbar.append(status,button);
  doc.body.prepend(toolbar);
  return {
    ready(missingCount){
      status.textContent=missingCount===null
        ?"Documento preparado com ressalvas. Confira os anexos antes de imprimir."
        :missingCount>0
          ?`Documento preparado. ${missingCount} fotografia(s) indisponível(is); confira os avisos no relatório.`
          :"Documento preparado. Confira as páginas e use o botão para imprimir ou salvar em PDF.";
      button.disabled=false;
    },
    print:invoke
  };
}
