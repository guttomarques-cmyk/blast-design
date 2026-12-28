// Identification helpers only: no measured or technical field is inferred.
export function localDate(now=new Date()){
 const pad=n=>String(n).padStart(2,"0");
 return `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}`;
}

export function suggestBenchCode(date=localDate(),randomId=()=>globalThis.crypto.randomUUID()){
 // A readable date and random identifier work even with offline or paginated
 // records, without assuming the visible list contains every saved code.
 return "BANC-"+date.replaceAll("-","")+"-"+randomId().replaceAll("-","").slice(0,12).toUpperCase();
}

export function accountTechnician(user,profile){
 const metadata=user?.user_metadata;
 const candidates=[profile?.user_id===user?.id?profile?.full_name:null,metadata?.full_name,metadata?.name,metadata?.display_name];
 return candidates.find(value=>typeof value==="string"&&value.trim())?.trim()||"";
}

export function benchProjectOptions(projects){
 return (projects||[]).filter(p=>typeof p?._id==="string"&&p._id&&typeof p.nome==="string"&&p.nome.trim())
  .map(p=>({id:p._id,name:p.nome,label:[p.nome,p.cliente,p.unidade].filter(Boolean).join(" · ")}));
}

const help={
 codigo:"Identificação sugerida automaticamente. Se a bancada já tem um código oficial (ex.: BANC-001), substitua pelo código existente.",
 projeto:"Selecione o projeto já cadastrado. Dentro de um projeto, o vínculo é mantido automaticamente.",
 frente:"Localização da frente de trabalho dentro do empreendimento. Ex.: Rebaixo – Frente 01.",
 data:"Informe a data real da caracterização. A data de hoje é sugerida e pode ser alterada.",
 responsavel:"Nome do profissional que realizou a inspeção. Confirme ou substitua o nome sugerido pelo perfil conectado.",
 material:"Selecione apenas a rocha realmente identificada. Ex.: basalto ou granito.",
 descricaoMaterial:"Descreva o material efetivamente observado, incluindo variações ou unidades distintas.",
 grauAlteracao:"Registre a condição de alteração observada; deixe em branco se não avaliada.",
 resistencia:"Registre a condição aparente observada, sem confundi-la com resultado de ensaio.",
 altura:"Informe somente a altura observada ou medida, em metros.",
 extensao:"Informe a extensão observada ou medida, em metros.",
 largura:"Informe a largura observada ou medida da plataforma, em metros.",
 azimute:"Registre a orientação medida em graus; não estime se não foi avaliada.",
 anguloFace:"Registre o ângulo observado ou medido em graus.",
 larguraBerma:"Registre a largura observada ou medida da berma, em metros.",
 condicaoFace:"Selecione a condição encontrada na inspeção.",
 trincas:"Informe se foram identificadas trincas ou se o item não foi avaliado.",
 detalheTrincas:"Descreva somente as observações registradas na inspeção.",
 fraturas:"Informe a condição constatada na inspeção.",
 orientacaoFraturas:"Transcreva as observações e medições disponíveis.",
 falhas:"Informe se foram identificadas as feições ou se o item não foi avaliado.",
 detalheFalhas:"Descreva os registros e a localização observada.",
 materialPe:"Informe a condição verificada no local.",
 detalhePe:"Descreva o material efetivamente observado.",
 matacos:"Registre a presença observada de blocos.",
 detalheMatacos:"Descreva os blocos efetivamente observados.",
 degraus:"Registre as irregularidades observadas.",
 detalheDegraus:"Descreva as observações disponíveis.",
 crista:"Selecione a condição realmente observada da crista.",
 condicaoPe:"Selecione a condição realmente observada da base.",
 agua:"Informe a condição de água e umidade encontrada.",
 detalheAgua:"Descreva o que foi observado na inspeção.",
 relevo:"Selecione a condição de relevo encontrada.",
 detalheRelevo:"Registre os desníveis e as informações levantadas.",
 obstrucoes:"Selecione as interferências realmente identificadas.",
 detalheObstrucoes:"Descreva as interferências registradas na visita.",
 acesso:"Informe a condição efetivamente encontrada.",
 observacoes:"Registre ressalvas, limitações da inspeção e parecer do responsável.",
 fotos:"Anexe fotografias reais da inspeção para documentar as observações."
};

function installHelp(form){
 for(const [name,message] of Object.entries(help)){
  const input=form.elements.namedItem(name),field=input?.closest(".app-field");
  if(!field)continue;
  const details=document.createElement("details"),summary=document.createElement("summary"),description=document.createElement("small");
  details.className="bd-bench-help";summary.textContent="ⓘ Ajuda";description.textContent=message;
  summary.setAttribute("aria-label","Ajuda: "+(field.querySelector("span")?.textContent||name));
  details.append(summary,description);
  if(field.tagName==="LABEL"){
   const wrapper=document.createElement("div");wrapper.className="app-field"+(field.classList.contains("app-field-wide")?" app-field-wide":"");
   field.replaceWith(wrapper);wrapper.append(field,details);
  }else field.append(details);
 }
}

export function hasBenchInput(data,suggested={}){
 return Object.entries(data).some(([key,value])=>!key.startsWith("_")&&key!=="projeto"&&key!=="fotos"&&
  String(value??"").trim()&&String(value)!==String(suggested[key]??""))||Boolean(data.fotos?.length);
}

// Projects are supplied by the already authorized workspace, never fetched
// from a separate account. The project in an open project workspace is fixed.
export function bindBenchForm(form,{projects=[],activeProject=null,technician="",editing=false}={}){
 const original=form.elements.namedItem("projeto");
 if(!original)return null;
 let projectControl=original;
 const options=benchProjectOptions(projects);
 if(activeProject){
  original.value=activeProject.name;original.defaultValue=activeProject.name;original.readOnly=true;
 }else{
  const select=document.createElement("select");select.name="projeto";
  const empty=new Option(options.length?"Selecione um projeto (opcional)":"Nenhum projeto cadastrado","");
  select.append(empty);
  for(const option of options)select.append(new Option(option.label,option.id));
  if(options.length===1){select.value=options[0].id;select.options[1].defaultSelected=true;}
  original.replaceWith(select);projectControl=select;
 }
 const suggested={};
 function refresh(){
  if(editing)return;
  const date=localDate();
  Object.assign(suggested,{codigo:suggestBenchCode(date),data:date,responsavel:technician});
  for(const [name,value] of Object.entries(suggested)){
   const input=form.elements.namedItem(name);if(input){input.value=value;input.defaultValue=value;}
  }
 }
 refresh();installHelp(form);
 form.addEventListener("reset",()=>setTimeout(()=>{if(form.isConnected)refresh();},0));
 return {
  project(){return activeProject||options.find(p=>p.id===projectControl.value)||null;},
  hasInput(data){return hasBenchInput(data,suggested);}
 };
}
