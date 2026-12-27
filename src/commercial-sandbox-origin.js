// The isolated Brazilian correction-branch Sandbox host is the only live test origin.
export const PREVIEW_ORIGIN="https://fix-comercial-homologacao-is.blast-design-br.pages.dev";
// Owner-approved isolated database; never accept a caller-selected project.
export const LIFECYCLE_PROJECT_REF="mzoxzumlpdvekeqqihov";
export const LAB_PATH="/homologacao-comercial";
export function isSandboxOrigin(origin){return origin===PREVIEW_ORIGIN;}
