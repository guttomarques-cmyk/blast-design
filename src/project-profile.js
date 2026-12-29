// Administrative project identification and portfolio only. Status and cadastre
// completeness are declared/documentary; never infer technical readiness.
import {validDate} from "./fragmentation-validation.js";
export const PROJECT_VERSION="ficha-projeto-v2";
export const PROJECT_STATUS={"":"Não informado",planejado:"Planejado",andamento:"Em andamento",pausado:"Pausado",concluido:"Concluído"};
export const PROJECT_TYPES=["Mineração / pedreira","Obra civil","Infraestrutura","Consultoria técnica","Outro"];
export const BRAZIL_STATES=["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
export const PROJECT_FIELDS=[
 ["nome","Nome do projeto",160],["cliente","Cliente / contratante", 160],["unidade","Unidade / empreendimento",160],["responsavel","Responsável técnico / referência",160],["data","Data de referência",10],
 ["tipoProjeto","Tipo de empreendimento",100],["situacaoProjeto","Situação administrativa",40],["municipio","Município",120],["uf","UF",2],["referenciaContrato","Referência do contrato / ordem de serviço",160],
 ["inicioPrevisto","Início previsto",10],["fimPrevisto","Conclusão prevista",10],["descricao","Escopo e informações gerais",4000],["observacoesProjeto","Pendências administrativas / observações",3000]
];
const text=v=>typeof v==="string"?v.trim():"";
export const searchable=v=>String(v??"").normalize("NFD").replace(/\p{Diacritic}/gu,"").toLocaleLowerCase("pt-BR").replace(/\s+/g," ").trim();
export const projectArchived=p=>p?.arquivadoProjeto===true||p?.archived===true;
export const projectStatus=p=>PROJECT_STATUS[text(p?.situacaoProjeto)]||"Não informado";
export const projectCode=id=>"PRJ-"+String(id).replace(/[^a-z0-9]/gi,"").toUpperCase().slice(-12);
export const projectDate=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};
export function projectCompleteness(p={}){
 const fields=[["nome","Nome"],["cliente","Cliente"],["unidade","Unidade"],["responsavel","Responsável"],["data","Data de referência"],["descricao","Escopo"]];
 const missing=fields.filter(([key])=>key==="data"?!validDate(text(p[key])):!text(p[key])).map(([,name])=>name);
 return {filled:fields.length-missing.length,total:fields.length,missing};
}
export function projectSummary(p={}){
 return {code:text(p.codigoProjeto),name:text(p.nome||p.title),status:projectStatus(p),archived:projectArchived(p),client:text(p.cliente),unit:text(p.unidade),location:[text(p.municipio),text(p.uf)].filter(Boolean).join(" / "),responsible:text(p.responsavel),complete:projectCompleteness(p)};
}
export function assertProjectName(name,existing,all=[],legacyBenches=[]){
 if(!text(name))throw Error("Informe o nome do projeto.");
 const changed=!existing||String(existing.nome??"")!==text(name);
 const renamedKey=!existing||searchable(existing.nome)!==searchable(name);
 // Historical name-only links must never be silently moved or orphaned.
 if(renamedKey&&all.some(p=>p._id!==existing?._id&&searchable(p.nome)===searchable(name)))throw Error("Já existe um projeto com esse nome. Use uma identificação distinta.");
 if(changed&&legacyBenches.some(b=>!b._projectId&&((existing&&b.projeto===existing.nome)||searchable(b.projeto)===searchable(name))))throw Error("Existem bancadas antigas identificadas apenas pelo nome. Preserve a identificação até conferir os vínculos desses registros.");
}
export function projectRecord({id,fields,previous=null,photos=[],profile=undefined,now=new Date().toISOString(),officialTitle=null,all=[],legacyBenches=[]}){
 if(!id||previous&&previous._id!==id)throw Error("Identificação do projeto inválida.");
 const values={};
 for(const [key,label,max] of PROJECT_FIELDS){
  const value=text(key==="nome"&&officialTitle!==null?officialTitle:fields?.[key]);
  if(value.length>max)throw Error(label+": limite de "+max+" caracteres.");
  if(["data","inicioPrevisto","fimPrevisto"].includes(key)&&value&&!validDate(value))throw Error(label+": informe uma data válida.");
  values[key]=value;
 }
 if(officialTitle===null)assertProjectName(values.nome,previous,all,legacyBenches);
 else if(!values.nome)throw Error("Nome oficial do projeto indisponível.");
 if(values.situacaoProjeto&&!Object.hasOwn(PROJECT_STATUS,values.situacaoProjeto)&&values.situacaoProjeto!==previous?.situacaoProjeto)throw Error("Situação administrativa inválida.");
 if(values.tipoProjeto&&!PROJECT_TYPES.includes(values.tipoProjeto)&&values.tipoProjeto!==previous?.tipoProjeto)throw Error("Tipo de empreendimento inválido.");
 if(values.uf&&!BRAZIL_STATES.includes(values.uf)&&values.uf!==previous?.uf)throw Error("UF inválida.");
 if(values.inicioPrevisto&&values.fimPrevisto&&values.fimPrevisto<values.inicioPrevisto)throw Error("A conclusão prevista não pode ser anterior ao início previsto.");
 if(!Array.isArray(photos))throw Error("Formato de fotografias inválido.");
 // Preserve unknown legacy keys, the existing project ID, and all associations.
 const record={...(previous||{}),...values,_id:id,versaoFichaProjeto:PROJECT_VERSION,codigoProjeto:previous?.codigoProjeto||projectCode(id),criadoProjetoEm:previous?.criadoProjetoEm||now,atualizadoProjetoEm:now,revisaoProjeto:(Number(previous?.revisaoProjeto)||0)+1,fotos:photos};
 if(profile!==undefined){if(profile)record._engineeringProfile=profile;else delete record._engineeringProfile;}
 return record;
}
export function archiveProject(record,archived,now=new Date().toISOString()){
 if(!record?._id)throw Error("Projeto não encontrado.");
 return {...record,arquivadoProjeto:Boolean(archived),atualizadoProjetoEm:now,revisaoProjeto:(Number(record.revisaoProjeto)||0)+1};
}
export function filterProjects(projects,{query="",filter="all",sort="recent"}={}){
 const terms=searchable(query).split(" ").filter(Boolean);
 const filtered=(projects||[]).filter(p=>{
  if(filter==="active"&&projectArchived(p)||filter==="archived"&&!projectArchived(p))return false;
  if(filter!=="all"&&filter!=="active"&&filter!=="archived"&&(projectArchived(p)||text(p.situacaoProjeto)!==filter))return false;
  const hay=searchable([p.nome||p.title,p.cliente,p.unidade,p.codigoProjeto,p.municipio,p.uf,p.responsavel,p.referenciaContrato,projectStatus(p)].join(" "));
  return terms.every(x=>hay.includes(x));
 });
 return filtered.sort((a,b)=>sort==="name"?String(a.nome||a.title||"").localeCompare(String(b.nome||b.title||""),"pt-BR",{sensitivity:"base"}):String(b.atualizadoProjetoEm||b.data||"").localeCompare(String(a.atualizadoProjetoEm||a.data||""))||String(a.nome||a.title||"").localeCompare(String(b.nome||b.title||""),"pt-BR"));
}
export function portfolioStats(items=[]){
 return {total:items.length,active:items.filter(p=>!projectArchived(p)).length,archived:items.filter(projectArchived).length,incomplete:items.filter(p=>!projectArchived(p)&&projectCompleteness(p).missing.length).length};
}


// Refuse to orphan any known record, including old name-only associations.
// Archived records and drafts count too: deleting the parent is not a cascade.
export function projectDeletionDependencies(project,modules,{croqui=false,draft=false}={}){
 if(!project?._id)throw Error("Projeto não encontrado.");
 const id=String(project._id),name=searchable(project.nome);
 const dependencies=[];
 for(const [module,rows] of Object.entries(modules)){
  if(module==="Projetos")continue;
  const count=rows.filter(row=>row&&(String(row._projectId??row.project_id??"")===id||
   (!row._projectId&&!row.project_id&&name&&searchable(row.projeto)===name))).length;
  if(count)dependencies.push(module+" ("+count+")");
 }
 if(croqui)dependencies.push("Croqui de Perfuração");
 if(draft)dependencies.push("Rascunho de engenharia");
 return dependencies;
}
