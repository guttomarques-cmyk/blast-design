import {hasCroquiEvidence} from "./report-presentation.js";

export const CROQUI_FIELDS=Object.freeze(["unidade","bancada","frente","data","responsavel","material","codigo","altura-bancada","profundidade","afastamento","espacamento","densidade-rocha","fator-empolamento","massa-explosivo","produto-explosivo","furos-carregados","observacoes","conferente"]);

// A clean draft is explicitly empty, even after closing/reopening the module.
export function blankCroqui(now){
 return {campos:Object.fromEntries(CROQUI_FIELDS.map(id=>[id,""])),furos:[],linhasConfiguradas:[0],desenho:[],fotoBancada:"",fotosCarregamento:[],itensExplosivos:[],croquiLimpo:true,svg2d:"",svg3d:"",atualizado:now};
}
function snapshot(d){
 const {arquivados,historico,...rest}=d;
 return structuredClone(rest);
}
function appendCurrent(current,archives,now){
 const list=structuredClone(Array.isArray(archives)?archives:[]);
 if(hasCroquiEvidence(current))list.unshift({id:crypto.randomUUID(),arquivadoEm:now,croqui:snapshot(current)});
 return list;
}
export function archiveCurrent(current,archives,now){
 return {...blankCroqui(now),arquivados:appendCurrent(current,archives,now)};
}
export function restoreArchive(current,archives,id,now){
 const selected=archives.find(a=>a.id===id);
 if(!selected)throw new Error("Croqui salvo não encontrado.");
 return {...snapshot(selected.croqui),atualizado:now,arquivados:appendCurrent(current,archives.filter(a=>a.id!==id),now)};
}
export function croquisForReport(d){
 return [d,...(Array.isArray(d?.arquivados)?d.arquivados.map(a=>a.croqui):[])].filter(hasCroquiEvidence);
}
