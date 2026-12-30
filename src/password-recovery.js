// Password recovery changes identity credentials only, never account authorization.
const EMAIL=/^\S+@\S+\.\S+$/;
const GENERIC="Se o endereço estiver cadastrado e autorizado a receber e-mails, enviaremos um link para redefinir a senha. Verifique a caixa de entrada e o spam.";
export function recoveryEmail(value){
 const email=String(value??"").trim();
 if(email.length>254||!EMAIL.test(email))throw Error("Informe um e-mail válido.");
 return email;
}
export function recoveryPassword(password,confirmation){
 const value=String(password??"");
 if(value.length<10||new TextEncoder().encode(value).length>72)throw Error("A senha deve ter pelo menos 10 caracteres e até 72 bytes.");
 if(value!==confirmation)throw Error("As senhas não conferem.");
 return value;
}
export function recoveryIntent({search="",hash=""}={}){
 const q=new URLSearchParams(search),h=new URLSearchParams(hash.replace(/^#/,""));
 return q.get("recuperar")==="1"||h.get("type")==="recovery"||h.get("error_code")==="otp_expired";
}
export async function requestPasswordRecovery(auth,email,origin){
 const address=recoveryEmail(email);
 // Fixed same-origin root; the SDK's PASSWORD_RECOVERY event identifies the return flow.
 const {error}=await auth.resetPasswordForEmail(address,{redirectTo:new URL("/",origin).href});
 if(error){
  if(["over_email_send_rate_limit","over_request_rate_limit"].includes(error.code))throw Error("Muitas solicitações. Aguarde antes de tentar novamente.");
  // Never disclose whether an account exists, including email delivery restrictions.
  if(["email_address_not_authorized","user_not_found"].includes(error.code))return GENERIC;
  throw Error("Não foi possível solicitar a recuperação agora. Tente novamente mais tarde.");
 }
 return GENERIC;
}
export async function changeRecoveredPassword(auth,{actor,password,confirmation}){
 const next=recoveryPassword(password,confirmation);
 if(typeof actor!=="string"||!actor)throw Error("Link de recuperação inválido ou expirado. Solicite outro.");
 const {data,error}=await auth.getUser();
 if(error||!data?.user||data.user.id!==actor)throw Error("Sessão de recuperação inválida ou alterada. Solicite outro link.");
 const {data:sessionData,error:sessionError}=await auth.getSession();
 if(sessionError||sessionData?.session?.user?.id!==actor)throw Error("Sessão de recuperação alterada. Solicite outro link.");
 const result=await auth.updateUser({password:next});
 if(result.error){
  if(result.error.code==="same_password")throw Error("Escolha uma senha diferente da anterior.");
  if(result.error.code==="weak_password")throw Error("Escolha uma senha mais forte.");
  throw Error("Não foi possível alterar a senha. O link pode ter expirado.");
 }
 return true;
}
export async function closeRecoverySession(auth){
 const result=await auth.signOut({scope:"global"});
 if(result?.error)throw Error("Não foi possível encerrar a sessão. Tente novamente antes de entrar.");
}
