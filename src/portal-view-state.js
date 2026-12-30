// A resposta de uma operação anterior nunca deve atualizar uma nova tela/conta.
const revisions = new WeakMap();
export function beginPortalView(root) {
 const revision = Symbol("portal-view");
 revisions.set(root, revision);
 return () => root.isConnected && revisions.get(root) === revision;
}

// Bloqueia envios concorrentes do mesmo formulário/controle. Mantém campos
// e reabilita o controle após falha, sem repetir automaticamente uma gravação.
export function singlePortalAction(control, action, onError, current = () => true) {
 let busy = false;
 return async event => {
  event?.preventDefault?.();
  if (busy || !current()) return;
  busy = true;
  control.disabled = true;
  try { await action(event); }
  catch { if (current()) onError(); }
  finally { busy = false; control.disabled = false; }
 };
}
