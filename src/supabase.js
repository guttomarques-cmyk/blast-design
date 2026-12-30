import { createClient } from "@supabase/supabase-js";
import { recoveryIntent } from "./password-recovery.js";

// Snapshot the redirect and subscribe before any lazy application module can run.
export const initialRecoveryRedirect = typeof location !== "undefined" && recoveryIntent(location);

// Chave publishable: pode ser usada no navegador.
// Nunca coloque aqui a Secret key ou service_role.
export const supabase = createClient(
  "https://biqsdwzdkxdyqkzvaalr.supabase.co",
  "sb_publishable_PrnCqnN55xOs7cu6JeMeTA_qryYhcln"
);



// Buffer only the recovery identity (never credentials) until the app mounts.
// Registration and regular sign-in do not trigger this observer.
let observedRecoveryActor=null;
const recoveryObservers=new Set();
supabase.auth.onAuthStateChange((event,session)=>{
 if(event==="PASSWORD_RECOVERY"){
  observedRecoveryActor=session?.user?.id||null;
  for(const observer of recoveryObservers)observer(observedRecoveryActor);
 }else if(event==="SIGNED_OUT")observedRecoveryActor=null;
});
export function observePasswordRecovery(observer){
 recoveryObservers.add(observer);
 if(observedRecoveryActor)observer(observedRecoveryActor);
 return ()=>recoveryObservers.delete(observer);
}
