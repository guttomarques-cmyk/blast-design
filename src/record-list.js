// Search only human-readable scalar metadata; never index attachments,
// opaque internal values or personal document numbers.
const HIDDEN=/^(?:_|fotos$|photos$|image|svg|documentoIdentificacao$|cpf$|rg$)/i;
const text=value=>typeof value==="string"&&value.length<=4096&&!/^data:/i.test(value)?value.trim():
  typeof value==="number"&&Number.isFinite(value)?String(value):"";
const normalize=value=>String(value??"").normalize("NFD").replace(/\p{Diacritic}/gu,"").toLocaleLowerCase("pt-BR");
function fields(record){
 return Object.entries(record||{}).filter(([key])=>!HIDDEN.test(key)).map(([key,value])=>[key,text(value)]).filter(([,value])=>value!=="");
}
export function recordSummary(record){
 const metadata=fields(record);
 const preferred=["nome","codigo","bancada","cliente","unidade","data","responsavel","funcao"];
 const values=preferred.map(key=>metadata.find(([field])=>key===field)?.[1]).filter(Boolean);
 return [...new Set([...values,...metadata.map(([,v])=>v)])].slice(0,3).join(" • ")||"Registro sem resumo";
}
export function recordPage(items,{query="",page=1,pageSize=20,order="recent"}={}){
 const list=Array.isArray(items)?items:[];
 const tokens=normalize(query).trim().split(/\s+/).filter(Boolean);
 const matching=list.filter(record=>{
  if(!record||typeof record!=="object")return false;
  if(!tokens.length)return true;
  const description=normalize(fields(record).map(([,value])=>value).join(" "));
  return tokens.every(token=>description.includes(token));
 });
 const date=record=>text(record.data||record.createdAt||record.created_at);
 if(order==="recent")matching.sort((a,b)=>date(b).localeCompare(date(a)));
 else if(order==="oldest")matching.sort((a,b)=>date(a).localeCompare(date(b)));
 else if(order==="name")matching.sort((a,b)=>recordSummary(a).localeCompare(recordSummary(b),"pt-BR"));
 const size=Number.isInteger(pageSize)&&pageSize>0?Math.min(pageSize,100):20;
 const pageCount=Math.max(1,Math.ceil(matching.length/size));
 const current=Math.max(1,Math.min(pageCount,Number.isInteger(page)?page:1));
 return {items:matching.slice((current-1)*size,current*size),count:matching.length,total:list.length,page:current,pageCount,pageSize:size};
}
