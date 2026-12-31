// The SDK shares authentication between tabs. Close an already mounted
// workspace when its identity is no longer the SDK's identity.
export function shouldCloseWorkspaceForAuthEvent(event,session,actor){
 if(event==="SIGNED_OUT")return true;
 if(!actor||event==="PASSWORD_RECOVERY")return false;
 return ["INITIAL_SESSION","SIGNED_IN","TOKEN_REFRESHED","USER_UPDATED"].includes(event)&&session?.user?.id!==actor;
}

// UI defense in depth: email confirmation is required by the application.
// This does not replace server-side authorization, RLS or Auth configuration.
export function isConfirmedEmailIdentity(user){
 return typeof user?.id==="string"&&user.id.length>0&&typeof user.email_confirmed_at==="string"&&Number.isFinite(Date.parse(user.email_confirmed_at));
}

export function emailConfirmationError(){
 return Object.assign(Error("Confirme o e-mail antes de entrar."),{code:"email_not_confirmed"});
}

// A delayed sign-in response must not reopen a workspace for a previous identity.
export async function requireCurrentSessionActor(auth,actor){
 if(typeof actor!=="string"||!actor)throw Error("Sessão indisponível. Entre novamente.");
 const {data,error}=await auth.getSession();
 if(error||data?.session?.user?.id!==actor)throw Error("A sessão mudou. Entre novamente.");
 if(!isConfirmedEmailIdentity(data.session.user))throw emailConfirmationError();
 return actor;
}
