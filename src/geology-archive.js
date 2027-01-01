import "./geology-archive.css";
import {supabase} from "./supabase.js";
import {openArchive,listRecords,saveRecord,deleteRecord,validRecord,recordMatches} from "./geology-archive-store.js";
const $=id=>document.getElementById(id);
const fields=["title","date","location","author","notes","review","reviewer","reference"];
let owner=null,db=null,currentId=null,photos=[],records=[],urls=[],reportURLs=[],busy=false,dirty=false,version=0;
const setStatus=value=>{$("status").textContent=value;};
const today=()=>new Date().toLocaleDateString("sv-SE");
function cleanReportURLs(){for(const url of reportURLs)URL.revokeObjectURL(url);reportURLs=[];}
function cleanURLs(){for(const url of urls)URL.revokeObjectURL(url);urls=[];cleanReportURLs();}
function imgURL(blob,isReport=false){const url=URL.createObjectURL(blob);(isReport?reportURLs:urls).push(url);return url;}
function el(tag,text){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;}
function reset(record){
 currentId=record?.id||null;photos=record?.photos?.slice()||[];
 for(const field of fields)$(field).value=record?.[field]??(field==="review"?"draft":field==="date"?today():"");
 $("editor-title").textContent=currentId?"Editar registro":"Novo registro";
 dirty=false;renderPhotos();setStatus("");
}
function renderPhotos(){
 cleanURLs();$("photos").replaceChildren();$("report").replaceChildren();$("report").hidden=true;
 photos.forEach((blob,index)=>{
  const figure=el("figure");figure.className="photo";
  const img=el("img");img.src=imgURL(blob);img.alt="Fotografia "+(index+1);
  const button=el("button","Remover foto");button.type="button";button.className="secondary";
  button.addEventListener("click",()=>{if(busy)return;photos.splice(index,1);dirty=true;renderPhotos();});
  figure.append(img,button);$("photos").append(figure);
 });
}
function captureRecord(){
 const record=Object.fromEntries(fields.map(field=>[field,$(field).value.trim()]));
 return {...record,id:currentId||crypto.randomUUID(),photos:photos.slice(),updatedAt:new Date().toISOString()};
}
function canDiscard(){return !dirty||confirm("Descartar as modificações ainda não salvas?");}
function toggleBusy(value){busy=value;for(const id of ["save","print","new-record","camera","gallery"])$(id).disabled=value;}
async function compress(file){
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>10*1024*1024)throw new Error("Arquivo inválido: "+file.name);
 const bitmap=await createImageBitmap(file);
 try{
  const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",0.82));if(!blob)throw new Error("Não foi possível preparar a foto.");return blob;
 }finally{bitmap.close();}
}
async function addFiles(input){
 const files=[...input.files];input.value="";if(!owner||busy||!files.length)return;
 if(photos.length+files.length>8){setStatus("Limite de 8 fotos por registro.");return;}
 const ticket=version;toggleBusy(true);
 try{
  const prepared=[];for(const file of files)prepared.push(await compress(file));
  if(ticket!==version||!owner)return;
  photos.push(...prepared);dirty=true;renderPhotos();setStatus("Fotografias adicionadas.");
 }catch(error){if(ticket===version)setStatus(error.message||"Não foi possível adicionar as fotos.");}
 finally{if(ticket===version)toggleBusy(false);}
}
function renderRecords(){
 const items=records.filter(record=>recordMatches(record,$("search").value));
 $("count").textContent=items.length+" registro(s) encontrado(s).";
 $("records").replaceChildren();
 if(!items.length){$("records").append(el("p","Nenhum registro encontrado."));return;}
 for(const record of items){
  const card=el("article");card.className="record";
  card.append(el("h3",record.title),el("p",[record.date,record.location,record.author].filter(Boolean).join(" • ")),el("p",(record.review==="reviewed"?"Revisão registrada":"Pendente de revisão")+" • "+(record.photos?.length||0)+" foto(s)"));
  const actions=el("div");actions.className="actions";
  const open=el("button","Abrir");open.type="button";open.addEventListener("click",()=>{if(!busy&&canDiscard()){reset(record);$("editor-title").scrollIntoView({behavior:"smooth"});}});
  const remove=el("button","Excluir");remove.type="button";remove.className="secondary";
  remove.addEventListener("click",async()=>{if(!owner||busy||!confirm("Excluir este registro e suas fotos deste dispositivo?"))return;const ticket=version;toggleBusy(true);try{await deleteRecord(db,owner,record.id);if(ticket!==version)return;if(currentId===record.id)reset();await refresh(ticket);setStatus("Registro excluído.");}catch{if(ticket===version)setStatus("Não foi possível excluir.");}finally{if(ticket===version)toggleBusy(false);}});
  actions.append(open,remove);card.append(actions);$("records").append(card);
 }
}
async function refresh(ticket=version){
 const items=await listRecords(db,owner);if(ticket!==version||!owner)return;
 records=items.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));renderRecords();
}
$("editor").addEventListener("input",()=>{dirty=true;});
$("new-record").addEventListener("click",()=>{if(!busy&&canDiscard())reset();});
$("camera").addEventListener("change",()=>addFiles($("camera")));
$("gallery").addEventListener("change",()=>addFiles($("gallery")));
$("search").addEventListener("input",renderRecords);
$("editor").addEventListener("submit",async event=>{
 event.preventDefault();if(!owner||busy)return;
 const record=captureRecord();if(!validRecord(record)){setStatus("Preencha título e data; para revisão registrada, informe revisor e referência documental.");return;}
 const ticket=version;toggleBusy(true);
 try{await saveRecord(db,owner,record);if(ticket!==version)return;reset(record);await refresh(ticket);setStatus("Registro salvo neste dispositivo.");}
 catch{if(ticket===version)setStatus("Não foi possível salvar. Verifique o espaço disponível no navegador.");}
 finally{if(ticket===version)toggleBusy(false);}
});
$("print").addEventListener("click",async()=>{
 if(!owner||busy)return;const record=captureRecord();
 if(!$("editor").reportValidity()||!validRecord(record)){setStatus("Complete os campos obrigatórios para gerar o relatório.");return;}
 const report=$("report");cleanReportURLs();report.replaceChildren();
 report.append(el("h1","Blast 360 | Registro fotográfico geológico"),el("h2",record.title));
 const meta=el("p",["Data: "+record.date,"Local: "+(record.location||"—"),"Responsável: "+(record.author||"—"),"Situação: "+(record.review==="reviewed"?"Revisão registrada pelo responsável":"Pendente de revisão"),"Revisor: "+(record.reviewer||"—"),"Referência documental: "+(record.reference||"—")].join("\n"));meta.className="report-meta";
 const notes=el("p",record.notes||"Sem anotações.");notes.className="report-notes";
 report.append(meta,el("h3","Anotações declaradas"),notes,el("p","Documento de registro fotográfico. Não constitui diagnóstico técnico ou validação de engenharia."));
 const gallery=el("div");gallery.className="report-photos";const loading=[];
 record.photos.forEach((blob,index)=>{const figure=el("figure"),img=el("img");img.alt="Fotografia "+(index+1);img.src=imgURL(blob,true);loading.push(img.decode().catch(()=>{}));figure.append(img,el("figcaption","Fotografia "+(index+1)));gallery.append(figure);});
 report.append(gallery);report.hidden=false;const ticket=version;await Promise.all(loading);if(ticket===version&&owner)window.print();
});
function lock(message){
 version++;owner=null;busy=false;dirty=false;photos=[];records=[];currentId=null;
 cleanURLs();$("editor").reset();$("photos").replaceChildren();$("report").replaceChildren();$("report").hidden=true;$("records").replaceChildren();$("search").value="";$("count").textContent="";setStatus("");$("workspace").hidden=true;$("gate").hidden=false;$("gate").textContent=message;
}
async function start(session){
 const next=session?.user?.id||null;if(next===owner&&next)return;
 lock("Verificando sessão…");if(!next){$("gate").replaceChildren(el("p","Entre no Blast 360 para acessar o arquivo."));const link=el("a","Voltar ao login");link.href="/";$("gate").append(link);return;}
 const ticket=version;
 try{
  // Validate the current identity with the auth service before showing local records.
  const {data,error}=await supabase.auth.getUser();if(ticket!==version)return;
  if(error||data.user?.id!==next||!data.user.email_confirmed_at){lock("Não foi possível validar uma sessão com e-mail confirmado. Retorne ao Blast 360 e entre novamente.");return;}
  db=db||await openArchive();if(ticket!==version)return;
  owner=next;reset();toggleBusy(false);await refresh(ticket);if(ticket!==version)return;
  $("gate").hidden=true;$("workspace").hidden=false;
 }catch{if(ticket===version)lock("Não foi possível abrir o arquivo local. Verifique sua sessão e as permissões do navegador.");}
}
supabase.auth.onAuthStateChange((event,session)=>{
 if(event==="SIGNED_OUT"||!session?.user){lock("Sessão encerrada. Entre novamente pelo Blast 360.");return;}
 if(session.user.id!==owner){lock("Verificando sessão…");setTimeout(()=>start(session),0);}
});
function validateSession(){supabase.auth.getSession().then(({data,error})=>error?lock("Sessão indisponível. Retorne ao Blast 360."):start(data.session)).catch(()=>lock("Sessão indisponível. Retorne ao Blast 360."));}
validateSession();
window.addEventListener("pagehide",event=>{if(event.persisted)lock("Sessão suspensa.");});
window.addEventListener("pageshow",event=>{if(event.persisted)validateSession();});
window.addEventListener("beforeunload",event=>{if(dirty){event.preventDefault();event.returnValue="";}});
