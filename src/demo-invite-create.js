// Aciona a criação diretamente pelo botão, com envio do formulário como alternativa.
// O servidor continua sendo a autoridade sobre a função administrativa.
export function bindDemoInviteCreate({
  form, button, requestInvite, onPending, onSuccess, onFailure, timeoutMs = 15000
}) {
  let pending = false;
  async function create(event) {
    event?.preventDefault();
    if (pending) return;
    const duration = Number(form.elements.namedItem("duration")?.value);
    if (![10, 15, 30].includes(duration)) {
      onFailure({ code: "invalid_duration" });
      return;
    }
    pending = true;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    const controller = new AbortController();
    let timer;
    try {
      onPending();
      const deadline = new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject({ code: "demo_timeout" });
        }, timeoutMs);
      });
      const result = await Promise.race([
        Promise.resolve().then(() => requestInvite(duration, controller.signal)),
        deadline
      ]);
      if (result?.error) throw result.error;
      if (!/^[a-f0-9]{64}$/i.test(result?.data?.token ?? "")) {
        throw { code: "invalid_response" };
      }
      onSuccess(result.data, duration);
    } catch (error) {
      onFailure(controller.signal.aborted ? { code: "demo_timeout" } : error);
    } finally {
      clearTimeout(timer);
      pending = false;
      button.disabled = false;
      button.removeAttribute("aria-busy");
    }
  }
  // type="button" evita depender da submissão implícita em navegadores móveis.
  button.addEventListener("click", create);
  form.addEventListener("submit", create);
  return create;
}
