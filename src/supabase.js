import { createClient } from "@supabase/supabase-js";

// Chave publishable: pode ser usada no navegador.
// Nunca coloque aqui a Secret key ou service_role.
export const supabase = createClient(
  "https://biqsdwzdkxdyqkzvaalr.supabase.co",
  "sb_publishable_PrnCqnN55xOs7cu6JeMeTA_qryYhcln"
);
