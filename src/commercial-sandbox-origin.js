// The isolated Brazilian correction-branch Sandbox host is the only live test origin.
export const PREVIEW_ORIGIN="https://fix-comercial-homologacao-is.blast-design-br.pages.dev";
export const LAB_PATH="/homologacao-comercial";
export function isSandboxOrigin(origin){return origin===PREVIEW_ORIGIN;}
