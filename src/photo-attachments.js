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
export function readPhotoAttachment(file){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onerror=()=>reject(new Error("Não foi possível ler "+file.name+"."));
  reader.onabort=()=>reject(new Error("Leitura da fotografia cancelada."));
  reader.onload=()=>{
   const image=new Image();
   image.onerror=()=>reject(new Error("Formato indisponível para "+file.name+". Tente usar JPG ou PNG."));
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
     resolve({nome:file.name||"Fotografia",data});
    }catch(error){reject(error);}
   };
   image.src=reader.result;
  };
  reader.readAsDataURL(file);
 });
}
// Várias escolhas no Android acumulam arquivos em vez de substituir a escolha anterior.
export function bindPhotoPicker(input,limit=MAX_ATTACHMENTS){
 if(!input)return {files:()=>[],clear:()=>{}};
 const container=input.closest("[data-photo-picker]");
 const list=container?.querySelector("[data-photo-list]");
 const status=container?.querySelector("[data-photo-status]");
 let selected=[],urls=[];
 const clearUrls=()=>{for(const url of urls)URL.revokeObjectURL(url);urls=[];};
 const render=(message="")=>{
  clearUrls();
  if(status)status.textContent=message||selected.length+" de "+limit+" nova(s) fotografia(s) selecionada(s).";
  if(!list)return;
  list.replaceChildren();
  selected.forEach((file,index)=>{
   const row=document.createElement("div");row.style.cssText="display:flex;align-items:center;gap:10px;padding:8px 0;flex-wrap:wrap";
   const thumb=document.createElement("img");const url=URL.createObjectURL(file);urls.push(url);thumb.src=url;thumb.alt="Prévia de "+file.name;thumb.style.cssText="width:68px;height:68px;object-fit:cover;border-radius:6px";thumb.onerror=()=>{thumb.hidden=true;};
   const name=document.createElement("span");name.textContent=file.name;name.style.cssText="flex:1;min-width:90px;overflow-wrap:anywhere";
   const remove=document.createElement("button");remove.type="button";remove.className="app-btn secondary";remove.textContent="Remover";remove.onclick=()=>{selected.splice(index,1);render();};
   row.append(thumb,name,remove);list.append(row);
  });
 };
 input.addEventListener("change",()=>{
  const result=mergeSelectedFiles(selected,Array.from(input.files||[]),limit);
  selected=result.files;input.value="";
  render(result.ignored?selected.length+" selecionada(s). Limite de "+limit+" fotografia(s) novas atingido.":"");
 });
 const clear=()=>{selected=[];input.value="";render();};
 input.form?.addEventListener("reset",clear);
 render();
 return {files:()=>selected.slice(),clear};
}
