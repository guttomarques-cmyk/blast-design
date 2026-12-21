// Estado de formulários e histórico; não altera o motor de indicadores.
export function linkedFieldNames(mappings) {
  return [...new Set(Object.values(mappings).flatMap(mapping=>Object.keys(mapping)))];
}
// Reconstituir os campos derivados exclusivamente dos vínculos que permanecem selecionados.
export function composeLinkedFields(mappings, sources, indices) {
  const fields=Object.fromEntries(linkedFieldNames(mappings).map(name=>[name,""]));
  for(const [type,mapping] of Object.entries(mappings)){
    const index=indices[type];
    if(index===""||index===undefined||index===null)continue;
    const item=sources[type]?.[Number(index)];
    if(!item)continue;
    for(const [name,origin] of Object.entries(mapping)){
      const value=typeof origin==="function"?origin(item):item[origin];
      if(value!==undefined&&value!==null&&String(value).trim()!=="")fields[name]=String(value);
    }
  }
  return fields;
}
export function prepareReuseDraft(record, sourceFields) {
  const excluded=new Set([...sourceFields,"_id","_projectId","modo","nivel","dataAnalise","statusRevisao","revisorTecnico","referenciaRevisao","evidenciaFragmentacao","comparacaoRegistro1","comparacaoRegistro2","comparacaoRegistro3"]);
  return Object.fromEntries(Object.entries(record||{}).filter(([key,value])=>!excluded.has(key)&&!key.startsWith("_")&&["string","number","boolean"].includes(typeof value)).map(([key,value])=>[key,String(value)]));
}
export function upsertAnalysisHistory(records, record) {
  if(!record?._id)throw new Error("Registro sem identificador.");
  const next=records.slice(),index=next.findIndex(r=>String(r._id)===String(record._id));
  if(index<0)next.push(record);else next[index]=record;
  return next;
}
