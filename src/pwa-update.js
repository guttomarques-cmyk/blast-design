// Update controls for the installed app. No authentication or storage mutation.
export function registerPwaUpdate(){
 if(!("serviceWorker" in navigator)||!window.isSecureContext)return;
 const service=navigator.serviceWorker;
 const start=async()=>{
  let requesting=false,timer=null,notice=null,registration=null,current=service.controller;
  const hide=()=>{notice?.remove();notice=null;};
  function show(message="Uma nova versão está pronta. Salve o que estiver preenchendo antes de atualizar."){
   if(!notice){
    notice=document.createElement("aside");
    notice.id="bd-update-notice";
    notice.setAttribute("aria-label","Atualização do aplicativo");
    notice.style.cssText="position:fixed;z-index:2147483647;top:12px;right:12px;left:auto;width:min(420px,calc(100vw - 24px));box-sizing:border-box;padding:14px;background:#20282d;color:#f6f7f8;border:1px solid #f2c400;border-radius:12px;box-shadow:0 6px 24px #0006;font:13px system-ui,sans-serif";
    const messageNode=document.createElement("p");messageNode.id="bd-update-message";messageNode.setAttribute("role","status");messageNode.style.cssText="margin:0 0 12px;line-height:1.45";
    const action=document.createElement("button");action.id="bd-update-now";action.type="button";action.textContent="Atualizar agora";action.style.cssText="padding:9px 12px;border:0;border-radius:7px;background:#f2c400;color:#171b1e;font-weight:700;cursor:pointer";
    const later=document.createElement("button");later.type="button";later.textContent="Depois";later.style.cssText="margin-left:8px;padding:9px 12px;border:1px solid #a6b0b5;border-radius:7px;background:transparent;color:white;cursor:pointer";
    later.onclick=()=>{if(!requesting)hide();};
    action.onclick=()=>{
     if(requesting)return;
     if(!registration?.waiting){show("Feche e reabra o aplicativo para carregar a versão disponível.");return;}
     if(!navigator.onLine){show("Conecte-se à internet para atualizar com segurança.");return;}
     if(!window.confirm("Já salvou seus formulários e registros? A tela atual será recarregada. Feche as outras janelas do BLAST DESIGN antes de continuar."))return;
     requesting=true;action.disabled=true;messageNode.textContent="Verificando se é possível atualizar…";
     try{registration.waiting.postMessage({type:"BD_APPLY_UPDATE"});}
     catch{requesting=false;action.disabled=false;show("Não foi possível atualizar agora. Feche e reabra o aplicativo.");return;}
     timer=window.setTimeout(()=>{requesting=false;action.disabled=false;show("A atualização ainda não foi confirmada. Salve e feche todas as janelas do BLAST DESIGN, depois abra novamente.");},10000);
    };
    notice.append(messageNode,action,later);document.body.append(notice);
   }
   notice.querySelector("#bd-update-message").textContent=message;
   notice.querySelector("#bd-update-now").disabled=requesting;
  }
  const checkWaiting=()=>{if(service.controller&&registration?.waiting&&!requesting)show();};
  const watch=worker=>{if(worker)worker.addEventListener("statechange",()=>{if(worker.state==="installed")checkWaiting();});};
  // A first installation or update activated in another tab must never reload
  // this tab or discard a form without its explicit approval.
  service.addEventListener("controllerchange",()=>{
   const next=service.controller;
   if(requesting&&next&&next!==current){window.clearTimeout(timer);requesting=false;window.location.reload();return;}
   if(current&&next&&next!==current)show("Uma nova versão foi ativada. Salve seus dados e recarregue a página quando estiver pronto.");
   current=next;
  });
  service.addEventListener("message",event=>{
   if(!requesting||event.data?.type!=="BD_UPDATE_BLOCKED"||event.source!==registration?.waiting)return;
   window.clearTimeout(timer);requesting=false;
   show("Ainda há outra janela do BLAST DESIGN aberta. Salve e feche as outras janelas e tente novamente.");
  });
  try{
   registration=await service.register("/sw.js",{scope:"/",updateViaCache:"none"});
   registration.addEventListener("updatefound",()=>watch(registration.installing));
   watch(registration.installing);checkWaiting();
   const verify=()=>{if(navigator.onLine)registration.update().then(checkWaiting).catch(()=>{});};
   window.addEventListener("online",verify);
   document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")verify();});
   verify();
  }catch(error){console.warn("BLAST DESIGN: verificação de atualização indisponível.",error);}
 };
 if(document.readyState==="complete")void start();else window.addEventListener("load",()=>void start(),{once:true});
}
