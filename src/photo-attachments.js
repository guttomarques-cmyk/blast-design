// Seleção e persistência de anexos fotográficos, sem acesso à nuvem.
const MAX_ATTACHMENTS=4;
export function mergeSelectedFiles(previous, incoming, limit=MAX_ATTACHMENTS){
 const files=[...previous];
 let ignored=0;
 for(const file of incoming){
  if(files.some(x=>x.name===file.name&&x.size===file.size&&x.lastModified===file.lastModified&&x.type===file.type))continue;
  if(files.length>=limit){ignored++;continue;}
  files.push(file);
 }
 return {files,ignored};
}
export function appendPhotoAttachments(existing,incoming,limit=MAX_ATTACHMENTS){
 if(existing!=null&&!Array.isArray(existing))throw new Error("Anexos anteriores em formato desconhecido. Nenhum dado foi alterado.");
 if(!Array.isArray(incoming)||incoming.some(x=>!x||typeof x.data!=="string"||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/i.test(x.data)))throw new Error("Fotografia não preparada corretamente.");
 const merged=[...(existing||[])];
 for(const photo of incoming){
  if(merged.some(x=>x?.data===photo.data))continue;
  if(merged.length>=limit)throw new Error("O projeto atingiu o limite de quatro fotografias.");
  merged.push(photo);
 }
 return merged;
}

// Decodificação direta de uma URL temporária; não depende de ler o arquivo novamente no salvamento.
function encodePhotoSource(source,name){
 return new Promise((resolve,reject)=>{
  const image=new Image();
  image.onerror=()=>reject(new Error("Não foi possível abrir "+name+"."));
  image.onload=()=>{
   try{
    if(!image.naturalWidth||!image.naturalHeight)throw new Error("Imagem sem dimensões válidas.");
    const ratio=Math.min(1,1300/image.naturalWidth,1000/image.naturalHeight);
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
    const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Não foi possível preparar a fotografia.");
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const data=canvas.toDataURL("image/jpeg",0.72);
    if(!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/i.test(data))throw new Error("Não foi possível converter a fotografia.");
    resolve({nome:name,data});
   }catch(error){reject(error);}
  };
  image.src=source;
 });
}
function readFileAsDataUrl(file){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onerror=()=>reject(reader.error||new Error("Arquivo indisponível."));
  reader.onabort=()=>reject(new Error("Leitura cancelada."));
  reader.onload=()=>resolve(reader.result);
  reader.readAsDataURL(file);
 });
}
export async function readPhotoAttachment(file){
 const name=file.name||"Fotografia";
 // No Android, usar o mesmo tipo de fonte da miniatura enquanto a escolha do arquivo ainda está ativa.
 let url;
 try{
  url=URL.createObjectURL(file);
  return await encodePhotoSource(url,name);
 }catch{
  // Segunda estratégia somente durante a seleção, antes de limpar o input.
  try{return await encodePhotoSource(await readFileAsDataUrl(file),name);}
  catch{throw new Error("Não foi possível preparar "+name+". Escolha a foto novamente na galeria ou use JPG/PNG.");}
 }finally{if(url)URL.revokeObjectURL(url);}
}
// Guarda JPEGs preparados e somente metadados do arquivo; nenhum File externo fica necessário para salvar.
export async function stagePhotoSelections(previous,incoming,limit=MAX_ATTACHMENTS,prepare=readPhotoAttachment){
 const selection=mergeSelectedFiles(previous,incoming,limit);
 const entries=previous.slice(),errors=[];
 for(const file of selection.files.slice(previous.length)){
  try{
   const photo=await prepare(file);
   entries.push({name:file.name,size:file.size,lastModified:file.lastModified,type:file.type,photo});
  }catch(error){errors.push({name:file.name,message:error.message||"Fotografia indisponível."});}
 }
 return {entries,errors,ignored:selection.ignored};
}
export function bindPhotoPicker(input,limit=MAX_ATTACHMENTS){
 if(!input)return {photos:async()=>[],clear:()=>{}};
 const container=input.closest("[data-photo-picker]");
 const list=container?.querySelector("[data-photo-list]");
 const status=container?.querySelector("[data-photo-status]");
 let selected=[],errors=[],pending=Promise.resolve(),busy=false,generation=0;
 const render=(message="")=>{
  if(status)status.textContent=busy?"Preparando fotografias. Aguarde...":message||(selected.length+" de "+limit+" nova(s) fotografia(s) pronta(s) para salvar.");
  if(!list)return;
  list.replaceChildren();
  selected.forEach((entry,index)=>{
   const row=document.createElement("div");row.style.cssText="display:flex;align-items:center;gap:10px;padding:8px 0;flex-wrap:wrap";
   const thumb=document.createElement("img");thumb.src=entry.photo.data;thumb.alt="Prévia de "+entry.name;thumb.style.cssText="width:68px;height:68px;object-fit:cover;border-radius:6px";
   const name=document.createElement("span");name.textContent=entry.name;name.style.cssText="flex:1;min-width:90px;overflow-wrap:anywhere";
   const remove=document.createElement("button");remove.type="button";remove.disabled=busy;remove.className="app-btn secondary";remove.textContent="Remover";remove.onclick=()=>{selected.splice(index,1);render();};
   row.append(thumb,name,remove);list.append(row);
  });
  if(errors.length){
   const error=document.createElement("p");error.setAttribute("role","alert");error.textContent=errors.map(x=>x.message).join(" ");list.append(error);
   const discard=document.createElement("button");discard.type="button";discard.disabled=busy;discard.className="app-btn secondary";discard.textContent="Descartar arquivos não processados";discard.onclick=()=>{errors=[];render();};list.append(discard);
  }
 };
 input.addEventListener("change",()=>{
  const files=Array.from(input.files||[]);if(!files.length)return;
  const token=++generation;busy=true;render();
  // Mantém o FileList intacto até que todas as imagens tenham sido copiadas para JPEG em memória.
  const task=stagePhotoSelections(selected,files,limit);
  input.disabled=true;
  pending=task.then(result=>{
   if(token!==generation)return;
   const goodNames=new Set(result.entries.map(x=>x.name));
   errors=[...errors.filter(x=>!goodNames.has(x.name)),...result.errors];
   selected=result.entries;
   busy=false;input.disabled=false;input.value="";
   render(result.ignored?selected.length+" pronta(s). Limite de "+limit+" fotografia(s) novas atingido.":"");
  }).catch(error=>{
   if(token!==generation)return;
   busy=false;input.disabled=false;
   errors.push({name:"Seleção",message:error.message||"Falha ao preparar a seleção."});render();
  });
 });
 const clear=()=>{generation++;selected=[];errors=[];busy=false;pending=Promise.resolve();input.disabled=false;input.value="";render();};
 input.form?.addEventListener("reset",clear);
 render();
 return {photos:async()=>{await pending;if(errors.length)throw new Error("Resolva as fotografias que não puderam ser preparadas ou descarte-as antes de salvar.");return selected.map(x=>x.photo);},clear};
}
