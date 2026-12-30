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
  case "signup_disabled":return "Novos cadastros estão temporariamente indisponíveis.";
  case "weak_password":return "Escolha uma senha mais forte.";
  default:return "Não foi possível confirmar a solicitação de cadastro. Confira os dados e tente novamente.";
 }
}
export async function registerCustomer(auth,values,origin){
 const payload=registrationInput(values,origin);
 const {data,error}=await auth.signUp(payload);
 if(error)throw error;
 // Even if a session unexpectedly arrives, require the Auth server's confirmed email.
 if(data?.session&&!data?.user?.email_confirmed_at){
  await auth.signOut({scope:"local"});
  return {status:"verify_email"};
 }
 if(data?.session&&data?.user?.email_confirmed_at)return {status:"confirmed",user:data.user};
 // Also the answer for a pre-existing account: never disclose email existence.
 return {status:"verify_email"};
}
