import {isConfirmedEmailIdentity} from "./workspace-session.js";

// Client-side identity validation only. A registration never grants a plan or a role.
export function registrationInput(values,origin){
 const fullName=String(values.fullName??"").trim(),email=String(values.email??"").trim(),password=String(values.password??"");
 if(fullName.length<2||fullName.length>120)throw new Error("Informe seu nome completo.");
 if(email.length>254||!/^\S+@\S+\.\S+$/.test(email))throw new Error("Informe um e-mail válido.");
 if(password.length<10||new TextEncoder().encode(password).length>72)throw new Error("A senha deve ter pelo menos 10 caracteres e até 72 bytes.");
 if(password!==values.confirmation)throw new Error("As senhas não conferem.");
 return {email,password,options:{emailRedirectTo:new URL("/",origin).href,data:{full_name:fullName}}};
}
export function registrationError(error){
 switch(error?.code){
  case "email_address_not_authorized":return "O envio de confirmação para novos endereços ainda não está disponível. Nenhum plano foi contratado.";
  case "over_email_send_rate_limit":
  case "over_request_rate_limit":return "Limite temporário de solicitações. Aguarde alguns minutos antes de tentar novamente.";
  case "registration_session_unverified":return "Não foi possível concluir a validação desta sessão. Confirme seu e-mail e entre novamente. Nenhum plano foi contratado.";
  case "signup_disabled":return "Novos cadastros estão temporariamente indisponíveis.";
  case "weak_password":return "Escolha uma senha mais forte.";
  default:return "Não foi possível confirmar a solicitação de cadastro. Confira os dados e tente novamente.";
 }
}
export async function registerCustomer(auth,values,origin){
 const payload=registrationInput(values,origin);
 const {data,error}=await auth.signUp(payload);
 if(error)throw error;
 // Also the answer for a pre-existing account: never disclose email existence.
 if(!data?.session)return {status:"verify_email"};
 const sessionUser=data.session.user,returnedUser=data.user;
 const invalid=()=>Object.assign(Error("Não foi possível confirmar a sessão de cadastro."),{code:"registration_session_unverified"});
 if(!sessionUser?.id||sessionUser.id!==returnedUser?.id)throw invalid();
 // An unexpected session must be confirmed on both sides of the response.
 // Never sign out another identity after a cross-tab account switch.
 if(!isConfirmedEmailIdentity(sessionUser)||!isConfirmedEmailIdentity(returnedUser)){
  const current=await auth.getSession();
  if(current.error||current.data?.session?.user?.id!==sessionUser.id)throw invalid();
  const ended=await auth.signOut({scope:"local"});
  if(ended?.error)throw invalid();
  const after=await auth.getSession();
  if(after.error||after.data?.session)throw invalid();
  return {status:"verify_email"};
 }
 return {status:"confirmed",user:returnedUser};
}
