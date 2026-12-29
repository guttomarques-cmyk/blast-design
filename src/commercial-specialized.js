import {iniciarEngenharia} from "./engenharia-inteligente.js";
import {parseEngineeringDraft} from "./engineering-draft.js";
import {MAX_FRAGMENTATION_PHOTOS} from "./fragmentation-batch.js";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const object=v=>v&&typeof v==="object"&&!Array.isArray(v);
const textFields=p=>Object.fromEntries(Object.entries(p).filter(([k,v])=>typeof v==="string"||typeof v==="number"||typeof v==="boolean"));
const scopedRecord=(row,project)=>({...row.payload,_id:row.id,_projectId:project});
const sourceModules={fragmentacao:"Engenharia de Fragmentação",bancadas:"Bancadas",perfuracao:"Perfuração",qualidade:"Controle de Qualidade da Perfuração",posDetonacao:"Pós-Detonação",custos:"Gestão de Custos",sismografia:"Sismografia"};
const validFragment=p=>object(p)&&object(p.metadata)&&object(p.analysis)&&object(p.calibration)&&(!p.photos||Array.isArray(p.photos)&&p.photos.length<=MAX_FRAGMENTATION_PHOTOS&&p.photos.every(x=>object(x)&&object(x.analysis||{})&&object(x.canvasDimensions||{})&&Number(x.canvasDimensions?.width||1)>0&&Number(x.canvasDimensions?.width||1)<=4000&&Number(x.canvasDimensions?.height||1)>0&&Number(x.canvasDimensions?.height||1)<=4000));
const validLibrary=p=>object(p)&&["catalog_option","profile"].includes(p.entry_type)&&typeof p.category==="string"&&typeof p.name==="string"&&object(p.payload)&&Number.isInteger(p.revision)&&p.revision>0&&Array.isArray(p.revision_history);
export function mountSpecialized({host,client,api,account,project,name,check,onBack,notify}){
 let alive=true,frame=null,messageHandler=null;
 const scoped=()=>{if(!alive||!host.isConnected)throw Error("Tela encerrada.");check();};
 const A=account.accountId,P=project.projectId;
 const read=async module=>{
  const rows=[];let after=null,r;for(let page=0;page<2;page++){scoped();r=await api.records(A,P,module,after);rows.push(...r.rows);after=r.next;if(!after)break;}
  if(after)notify("Histórico limitado aos primeiros 10 registros consultados por área.");
  return {...r,rows,more:!!after};
 };
 const write=(module,id,payload,old)=>{scoped();return api.record(A,P,module,old?"update":"create",id,payload,old?.revision||null).then(result=>{scoped();return result;});};
 const area=document.createElement("div"),back=document.createElement("button");back.type="button";back.className="app-btn secondary";back.textContent="← Projeto";back.onclick=()=>{if(confirm("Voltar ao projeto? Alterações não confirmadas não serão gravadas."))onBack();};
 host.replaceChildren(back,area);
 const load=async()=>{
  const initial=await read(name);scoped();
  if(name==="Engenharia Inteligente"){
   const [drafts,library,...sources]=await Promise.all([read("Rascunho de Engenharia"),read("Biblioteca Técnica"),...Object.values(sourceModules).map(read)]);
   scoped();
   let draftRow=drafts.rows.sort((a,b)=>b.createdAt.localeCompare(a.createdAt))[0]||null;
   const records=new Map(initial.rows.map(r=>[r.id,r]));
   const libraryRows=new Map(library.rows.map(r=>[r.id,r]));
   const history=initial.rows.filter(r=>typeof r.payload.dataAnalise==="string").map(r=>({...textFields(r.payload),_id:r.id,_projectId:P,completude:Number(r.payload.completude)||0}));
   const libraryData=library.rows.filter(r=>validLibrary(r.payload)).map(r=>({...r.payload,id:r.id,project_id:P}));
   const fontes=Object.fromEntries(Object.keys(sourceModules).map((key,i)=>[key,sources[i].rows.filter(r=>key!=="fragmentacao"||validFragment(r.payload)).map(r=>key==="fragmentacao"?scopedRecord(r,P):{...textFields(r.payload),_id:r.id,_projectId:P})]));
   const writable=initial.canWrite;
   const commercial={accountId:A,projectId:P,canWrite:writable,check:scoped};
   const assertWrite=()=>{scoped();if(!writable)throw Error("Consulta somente.");};
   iniciarEngenharia({app:area,voltar:()=>back.click(),projectId:P,registros:history,fontes,biblioteca:libraryData,commercial,
    rascunhoInicial:draftRow?parseEngineeringDraft(JSON.stringify(draftRow.payload)):null,
    salvarRascunho:writable?async draft=>{assertWrite();draftRow=await write("Rascunho de Engenharia",draftRow?.id||crypto.randomUUID(),draft,draftRow);}:undefined,
    excluirRascunho:writable?async()=>{assertWrite();if(draftRow){await api.record(A,P,"Rascunho de Engenharia","archive",draftRow.id,null,draftRow.revision);draftRow=null;}}:undefined,
    salvarRegistro:async report=>{assertWrite();if(!UUID.test(report._id))throw Error("Identidade inválida.");report._projectId=P;const saved=await write(name,report._id,report,records.get(report._id));records.set(saved.id,saved);return {queued:false};},
    salvarItemBiblioteca:writable?async item=>{assertWrite();if(!validLibrary(item))throw Error("Item inválido.");const original=UUID.test(item.id)?libraryRows.get(item.id):null;item.id=original?.id||crypto.randomUUID();item.project_id=P;const saved=await write("Biblioteca Técnica",item.id,item,original);libraryRows.set(saved.id,saved);}:undefined,
    arquivarItemBiblioteca:initial.canArchive?async id=>{assertWrite();const original=libraryRows.get(typeof id==="object"?id.id:id);if(!original)throw Error("Item não encontrado.");await api.record(A,P,"Biblioteca Técnica","archive",original.id,null,original.revision);libraryRows.delete(original.id);}:undefined
   });
   if(!writable){const tip=document.createElement("p");tip.textContent="Consulta somente: os resultados calculados não podem ser gravados.";host.prepend(tip);}
  }else{
   const rows=new Map(initial.rows.map(r=>[r.id,r]));
   frame=document.createElement("iframe");frame.title="Engenharia de Fragmentação";frame.style.cssText="width:100%;height:82vh;border:0;background:#161b1f";
   const send=(data)=>{scoped();frame.contentWindow.postMessage(data,location.origin);};
   messageHandler=async event=>{
    if(event.origin!==location.origin||event.source!==frame?.contentWindow||!object(event.data))return;
    const m=event.data;const reply=payload=>{try{send({type:"fragmentation:response",requestId:m.requestId,...payload});}catch{}};
    try{scoped();
     if(m.type==="fragmentation:ready"||m.type==="fragmentation:list"){
      send({type:"fragmentation:init",projectId:P,projectName:project.title,records:[...rows.values()].filter(r=>validFragment(r.payload)).map(r=>scopedRecord(r,P))});notify("Histórico do projeto consultado na nuvem.");
     }else if(m.type==="fragmentation:auth"){
      if(!initial.canWrite)throw Error("Consulta somente.");const {data,error}=await client.auth.getSession();scoped();if(error||!data?.session?.access_token)throw Error("Sessão indisponível.");
      reply({ok:true,accessToken:data.session.access_token,commercialScope:{accountId:A,projectId:P}});
     }else if(m.type==="fragmentation:save"){
      if(!initial.canWrite||!validFragment(m.record))throw Error("Registro incompleto ou sem permissão.");
      const id=String(m.record._id||"").replace(/^frag-/,"");if(!UUID.test(id))throw Error("Identidade inválida.");
      const payload={...m.record,_id:id,_projectId:P,metadata:{...m.record.metadata,project:project.title}};
      // A retry never silently overwrites a previously saved analysis.
      const saved=await api.record(A,P,name,"create",id,payload,null);rows.set(saved.id,saved);reply({ok:true,record:scopedRecord(saved,P),syncQueued:false,localOnly:false});
     }
    }catch(e){reply({ok:false,error:e.message});}
   };
   window.addEventListener("message",messageHandler);area.append(frame);
   const embedUrl="/fragmentacao-embed.js";const source=import.meta.env.DEV?import("../fragmentacao.html?raw"):import(/* @vite-ignore */ embedUrl);
   const {default:html}=await source;scoped();if(typeof html!=="string")throw Error("Documento do módulo inválido.");frame.srcdoc=html;
  }
 };
 void load().catch(e=>{if(alive&&host.isConnected)notify("Não foi possível abrir o módulo: "+e.message);});
 return ()=>{alive=false;if(messageHandler)window.removeEventListener("message",messageHandler);frame?.remove();host.replaceChildren();};
}

