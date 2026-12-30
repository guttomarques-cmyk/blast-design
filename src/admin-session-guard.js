// Cancels pending administrative reads when authentication changes or a page
// is suspended. The server remains the authority on roles and permissions.
export function createAdminSessionGuard(onInvalidate) {
  let observedUser, active = null;
  function invalidate() {
    active?.controller.abort();
    active = null;
    onInvalidate();
  }
  return {
    begin() {
      if (active) return null;
      const ticket = {controller: new AbortController(), user: null};
      active = ticket;
      return ticket;
    },
    bind(ticket, session) {
      if (active !== ticket || !session?.user?.id || !session.access_token ||
          (observedUser !== undefined && observedUser !== session.user.id)) return false;
      ticket.user = session.user.id;
      if (observedUser === undefined) observedUser = ticket.user;
      return true;
    },
    current(ticket) { return active === ticket && !ticket.controller.signal.aborted; },
    finish(ticket) {
      if (active !== ticket) return false;
      active = null;
      return true;
    },
    authChange(event, session) {
      const next = session?.user?.id || null;
      const changed = (observedUser !== undefined && observedUser !== next) ||
        (active?.user && active.user !== next);
      observedUser = next;
      if (event === "SIGNED_OUT" || changed || (!next && event !== "INITIAL_SESSION")) invalidate();
    },
    invalidate
  };
}
