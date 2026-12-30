// Drafts are local, scoped to the account and project, and never constitute
// a saved report, validated evidence, or an operational decision.
const LEVELS=new Set(["simplificado","avancado"]);
const MODES=new Set(["embocamento","bancada"]);
const excluded=/^(?:_|comparacaoRegistro|evidenciaFragmentacao|statusRevisao$|revisorTecnico$|referenciaRevisao$|fotos$)/i;
export function engineeringDraftKey(owner,project){
 if(!owner)throw new Error("Sessão indisponível.");
 return "blast-design-engineering-draft-"+encodeURIComponent(JSON.stringify([owner,project??null]));
}
export function createEngineeringDraft({level,mode,fields,now=new Date().toISOString()}){
 if(!LEVELS.has(level)||!MODES.has(mode))throw new Error("Modo de rascunho inválido.");
 const safe={};
 for(const [key,value] of Object.entries(fields||{})){
  if(excluded.test(key)||!/^[-\wÀ-ÿ]{1,128}$/.test(key)||typeof value!=="string"||value.length>(key==="geotecniaDetalhes"?20000:10000)||/^data:/i.test(value))continue;
  if(value.trim())safe[key]=value;
 }
 return {version:1,level,mode,fields:safe,savedAt:now};
}
export function parseEngineeringDraft(raw){
 try{
  const draft=JSON.parse(raw||"null");
  if(draft?.version!==1||typeof draft.savedAt!=="string"||!Number.isFinite(Date.parse(draft.savedAt)))return null;
  return createEngineeringDraft({...draft,now:draft.savedAt});
 }catch{return null;}
}
export function collectEditableDraftFields(form){
 const fields={};
 for(const input of form.elements){
  if(!input.name||input.disabled||input.readOnly||["hidden","file","password","submit","reset","button","checkbox","radio"].includes(input.type))continue;
  if(typeof input.value==="string")fields[input.name]=input.value;
 }
 return fields;
}
