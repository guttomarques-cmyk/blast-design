// The original, explicitly authorized Brazilian Sandbox host is the only live test origin.
export const PREVIEW_ORIGIN="https://feature-comercial-asaas-sand.blast-design-br.pages.dev";
export const LAB_PATH="/homologacao-comercial";
export function isSandboxOrigin(origin){return origin===PREVIEW_ORIGIN;}
