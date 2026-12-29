import {unzipSync} from "fflate";
import {MAX_FILE} from "./volumetry.js";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ODM_STATUS={10:"Na fila",20:"Processando",30:"Falhou",40:"Concluído",50:"Cancelado"};
export function processorEndpoint(raw){
 let url;try{url=new URL(String(raw).trim());}catch{throw Error("Informe o endereço HTTPS do servidor NodeODM autorizado.");}
 if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash)throw Error("Utilize somente um endereço HTTPS sem credenciais, query ou fragmento.");
 return url.href.replace(/\/+$/,"");
}
export function odmUrl(endpoint,path,token){
 const base=processorEndpoint(endpoint);if(typeof token!=="string"||!token.trim())throw Error("Informe o token de um servidor dedicado e autorizado.");
 const url=new URL(base+path);url.searchParams.set("token",token.trim());return url;
}
function taskId(value){if(!UUID.test(value))throw Error("Identificador de tarefa NodeODM inválido.");return value;}
async function request(endpoint,path,token,{fetcher=fetch,body,signal}={}){
 let res;try{res=await fetcher(odmUrl(endpoint,path,token),{method:body?"POST":"GET",body,signal,credentials:"omit",redirect:"error",cache:"no-store",referrerPolicy:"no-referrer"});}
 catch{if(signal?.aborted)throw Error("Conexão interrompida. Uma tarefa já enviada pode continuar no servidor; consulte o ID antes de reenviar.");throw Error("Servidor NodeODM inacessível. Verifique HTTPS, CORS e conectividade do processador autorizado.");}
 if(!res.ok)throw Error("O processador respondeu com HTTP "+res.status+". Confira a autorização e a disponibilidade.");
 return res;
}
async function json(res){let result;try{result=await res.json();}catch{throw Error("Resposta inválida do processador.");}if(result?.error||result?.success===false)throw Error("O processador não confirmou a operação. Consulte seu administrador.");return result;}
export async function submitOdm({endpoint,token,photos,gcp=null,signal,fetcher=fetch}){
 if(!Array.isArray(photos)||photos.length<5||photos.length>100||photos.some(x=>!Number.isFinite(x?.size)||x.size<=0||typeof x.name!=="string"||(!/^image\/jpeg$/i.test(x.type)&&!/\.jpe?g$/i.test(x.name))))throw Error("Envie de 5 a 100 fotografias JPEG originais. Para conjuntos maiores, processe no servidor e importe o DSM.");
 if(new Set(photos.map(x=>x.name.toLowerCase())).size!==photos.length)throw Error("Há nomes de fotografias duplicados. Renomeie os arquivos sem alterar os originais ou seus metadados.");
 if(gcp&&(!Number.isFinite(gcp.size)||gcp.size<=0||!/\.txt$/i.test(gcp.name)))throw Error("Arquivo GCP deve estar no formato TXT do NodeODM.");
 if(photos.reduce((sum,p)=>sum+p.size,0)+(gcp?.size||0)>100*1024*1024)throw Error("O conjunto excede 100 MB. Processe-o diretamente no servidor e importe o DSM.");
 const form=new FormData();for(const photo of photos)form.append("images",photo,photo.name);if(gcp)form.append("images",gcp,gcp.name);
 form.append("name","Levantamento volumétrico");
 form.append("options",JSON.stringify([{name:"dsm",value:true}]));
 form.append("outputs",JSON.stringify(["odm_dem/dsm.tif"]));
 const value=await json(await request(endpoint,"/task/new",token,{fetcher,body:form,signal}));return taskId(value.uuid);
}
export async function odmStatus({endpoint,token,id,signal,fetcher=fetch}){
 const v=await json(await request(endpoint,"/task/"+taskId(id)+"/info",token,{fetcher,signal}));
 if(typeof v.uuid!=="string"||v.uuid.toLowerCase()!==id.toLowerCase()||!Object.hasOwn(ODM_STATUS,v.status?.code))throw Error("Estado da tarefa não reconhecido.");
 return {code:v.status.code,progress:Number.isFinite(v.progress)?Math.max(0,Math.min(100,v.progress)):null,label:ODM_STATUS[v.status.code]};
}
async function limitResponse(res,limit){
 const len=Number(res.headers.get("content-length")||0);if(len>limit)throw Error("Arquivo do processamento acima do limite. Recorte o DSM no servidor.");
 if(!res.body?.getReader){const b=new Uint8Array(await res.arrayBuffer());if(b.length>limit)throw Error("Arquivo acima do limite.");return b;}
 const reader=res.body.getReader(),chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw Error("Arquivo do processamento acima do limite. Recorte o DSM no servidor.");}chunks.push(value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length;}return bytes;
}
export function extractDsm(zip){
 let count=0,oversize=false;const files=unzipSync(zip,{filter:f=>{if(!/(^|\/)odm_dem\/dsm\.tif$/i.test(f.name))return false;if(++count>1||f.originalSize>MAX_FILE){oversize=true;return false;}return true;}});
 if(oversize||count!==1)throw Error("O pacote deve conter exatamente um DSM de até 64 MB.");
 const bytes=Object.values(files)[0];if(!bytes?.length||bytes.length>MAX_FILE)throw Error("DSM inválido.");
 return bytes;
}
export async function downloadOdm({endpoint,token,id,signal,fetcher=fetch}){
 const info=await odmStatus({endpoint,token,id,signal,fetcher});if(info.code!==40)throw Error("A tarefa ainda não está concluída.");
 const res=await request(endpoint,"/task/"+taskId(id)+"/download/all.zip",token,{fetcher,signal});
 const zip=await limitResponse(res,MAX_FILE),bytes=extractDsm(zip);
 return new File([bytes],"dsm-"+id+".tif",{type:"image/tiff"});
}
