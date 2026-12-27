import "./commercial.css";
import {isSandboxOrigin} from "./commercial-sandbox-origin.js";
// Do not import Supabase or checkout code outside the authorized origin.
if(isSandboxOrigin(location.origin)){
  import("./commercial-sandbox-ui.js").then(()=>{
    document.querySelector("#lab-content").hidden=false;
    document.querySelector("#lab-unavailable").hidden=true;
  }).catch(()=>{
    document.querySelector("#lab-unavailable").textContent="Não foi possível iniciar a homologação.";
  });
}
