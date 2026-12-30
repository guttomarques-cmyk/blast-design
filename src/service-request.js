export const REQUEST_MODULE="Pedidos de Serviço";
export const REQUEST_VERSION=3;
export const REQUEST_STATES=["Rascunho","Aguardando conferência","Encaminhado","Concluído","Cancelado"];
export const REQUEST_RESOURCES=Object.freeze([
 ["apoio","Equipe de apoio administrativo","pessoas","Pessoal"],
 ["transporte","Transporte de pessoal","veículos","Logística"],
 ["veiculo","Veículo de apoio geral","veículos","Logística"],
 ["vistoria","Vistoria documental / de segurança","serviços","Segurança e documentação"],
 ["sinalizacao","Placas de sinalização","unidades","Segurança e documentação"],
 ["barreira","Barreiras de isolamento","unidades","Segurança e documentação"],
 ["epi","Kit de EPI","unidades","Segurança e documentação"],
 ["comunicacao","Rádio de comunicação de apoio","unidades","Segurança e documentação"],
 ["primeiros","Kit de primeiros socorros","unidades","Segurança e documentação"],
 ["agua","Água potável para equipe","litros","Apoio"],
 ["refeicao","Refeições para equipe","unidades","Apoio"],
 ["inspecao","Inspeção ambiental / documental","serviços","Segurança e documentação"]
]);
export const REQUEST_FIELDS=[["codigo","Número do pedido"],["cliente","Cliente / solicitante empresarial"],["unidade","Unidade / identificação da operação"],["data","Data solicitada"],["responsavel","Solicitante"],["situacao","Situação"],["prestador","Empresa executora"],["referenciaTecnica","Referência da solicitação existente"],["dataPedidoOriginal","Data da solicitação existente"],["referenciaRecebimento","Referência de recebimento"],["dataRecebimento","Data de recebimento"],["observacoes","Observações administrativas"]];
export const DOCUMENT_LIMIT_BYTES=36000;
export const DOCUMENT_TYPES=[
 ["solicitacao","Solicitação existente"],
 ["recebimento","Registro de recebimento"]
];
const str=(v,n)=>typeof v==="string"?v.trim().slice(0,n):"";
const quantity=v=>{if(v===null||v===undefined||String(v).trim()==="")return null;const n=Number(v);if(!Number.isSafeInteger(n)||n<0||n>100000)return NaN;return n;};
const dateOk=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
function pdfAttachment(value){
 if(value==null)return null;
 const nome=str(value.nome,120),data=value.data;
 if(!nome||!nome.toLowerCase().endsWith(".pdf")||typeof data!=="string"||data.length>Math.ceil(DOCUMENT_LIMIT_BYTES/3)*4||! /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(data))throw Error("Anexo PDF inválido ou acima do limite.");
 let raw;
 try{raw=atob(data);}catch{throw Error("Anexo PDF inválido.");}
 if(raw.length<5||!raw.startsWith("%PDF-")||raw.length>DOCUMENT_LIMIT_BYTES)throw Error("Anexo PDF inválido ou acima do limite.");
 return {nome,data,bytes:raw.length};
}
export function normalizeRequestDocuments(value={}){
 const result={};let size=0;
 for(const [key] of DOCUMENT_TYPES){
  const doc=pdfAttachment(value?.[key]);
  if(doc){result[key]=doc;size+=doc.bytes;}
 }
 if(size>DOCUMENT_LIMIT_BYTES)throw Error("Limite de 36 KB somando os dois PDFs. Para arquivos maiores, registre a referência do documento original.");
 return result;
}
function declaredDate(value,label,now){
 const date=str(value,10);
 const today=Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(now));
 if(date&&(!dateOk(date)||date>today))throw Error(label+": informe uma data já ocorrida ou deixe em branco.");
 return date;
}
function originalDocumentsHtml(record,esc){
 const v=x=>esc(x||"Não informado"),docs=record.documentosInternos||{};
 // Names only; do not turn original documents into a new list, extract items, or embed a PDF.
 const name=key=>docs[key]?.nome?esc(docs[key].nome):"Não anexado";
 return '<h3>Registro interno de documentos</h3><table class="data-table"><thead><tr><th>Documento registrado</th><th>Identificação</th><th>Data registrada</th><th>Anexo original</th></tr></thead><tbody>'+
 '<tr><th>Solicitação existente</th><td>'+v(record.referenciaTecnica)+'</td><td>'+v(record.dataPedidoOriginal)+'</td><td>'+name("solicitacao")+'</td></tr>'+
 '<tr><th>Registro de recebimento</th><td>'+v(record.referenciaRecebimento)+'</td><td>'+v(record.dataRecebimento)+'</td><td>'+name("recebimento")+'</td></tr></tbody></table>';
}
export const requestRows=r=>REQUEST_RESOURCES.flatMap(([id,label,unit,group])=>{const q=quantity(r?.recursos?.[id]);return Number.isFinite(q)&&q>0?[{id,label,unit,group,quantity:q}]:[];});
export function createServiceRequest({id,projectId=null,projectName="",fields,resources={},documents=undefined,previous=null,now=new Date().toISOString()}){
 const scope=projectId||null;
 if(!id)throw Error("Identificação do pedido obrigatória.");
 if(previous&&(previous._id!==id||(previous._projectId||null)!==scope))throw Error("O vínculo anterior do pedido não pode ser alterado nesta tela.");
 if(scope&&!projectName)throw Error("Identificação do vínculo anterior indisponível.");
 const state=str(fields?.situacao,50);
 if(!REQUEST_STATES.includes(state))throw Error("Selecione a situação.");
 const data=str(fields?.data,10),responsavel=str(fields?.responsavel,120),prestador=str(fields?.prestador,160),referenciaTecnica=str(fields?.referenciaTecnica,180);
 const cliente=str(fields?.cliente,160),unidade=str(fields?.unidade,160);
 if(!responsavel||(!cliente&&!scope))throw Error("Preencha cliente e solicitante.");
 if(data&&!dateOk(data))throw Error("Informe uma data válida ou deixe a data em branco.");
 if(["Encaminhado","Concluído"].includes(state)&&!prestador)throw Error("Informe a empresa executora antes de registrar o encaminhamento.");
 const dataPedidoOriginal=declaredDate(fields?.dataPedidoOriginal,"Data da solicitação existente",now),dataRecebimento=declaredDate(fields?.dataRecebimento,"Data de recebimento",now);
 const referenciaRecebimento=str(fields?.referenciaRecebimento,180);
 const documentosInternos=normalizeRequestDocuments(documents===undefined?previous?.documentosInternos:documents);
 const recursos={};for(const [key,label] of REQUEST_RESOURCES){const q=quantity(resources[key]);if(Number.isNaN(q))throw Error("Quantidade inválida: "+label+". Informe número inteiro não negativo.");if(q>0)recursos[key]=q;}
 return {_id:id,_projectId:scope,versaoPedidoServico:REQUEST_VERSION,codigo:previous?.codigo||"PED-"+id.replace(/[^a-z0-9]/gi,"").slice(0,12).toUpperCase(),...(scope?{projeto:projectName}:{}),cliente,unidade,data,responsavel,prestador,referenciaTecnica,dataPedidoOriginal,referenciaRecebimento,dataRecebimento,documentosInternos,situacao:state,observacoes:str(fields?.observacoes,1200),recursos,criadoEm:previous?.criadoEm||now,atualizadoEm:now};
}
export function serviceRequestHtml(record,esc,projectLabel=""){
 const rows=requestRows(record),v=k=>esc(record[k]||"Não informado");
 return '<article class="record"><h3>'+v("codigo")+' · '+v("situacao")+'</h3>'+(record._projectId?'<p><strong>Projeto vinculado anteriormente:</strong> '+esc(projectLabel||record.projeto||"Não informado")+'</p>':'')+
 '<table class="data-table"><tbody><tr><th>Cliente</th><td>'+v("cliente")+'</td></tr><tr><th>Unidade / identificação</th><td>'+v("unidade")+'</td></tr><tr><th>Data solicitada</th><td>'+esc(record.data||"A definir")+'</td></tr><tr><th>Solicitante</th><td>'+v("responsavel")+'</td></tr><tr><th>Empresa executora</th><td>'+v("prestador")+'</td></tr><tr><th>Registro criado</th><td>'+v("criadoEm")+'</td></tr><tr><th>Última edição</th><td>'+v("atualizadoEm")+'</td></tr></tbody></table>'+
 originalDocumentsHtml(record,esc)+
 '<h3>Recursos de apoio administrativo</h3>'+(rows.length?'<table class="data-table"><thead><tr><th>Recurso</th><th>Unidade</th><th>Quantidade</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+esc(r.label)+'</td><td>'+esc(r.unit)+'</td><td>'+r.quantity+'</td></tr>').join("")+'</tbody></table>':'<p>Nenhum recurso de apoio informado.</p>')+
 '<h3>Observações administrativas</h3><p>'+v("observacoes")+'</p>'+
 '<p>Ficha interna de registro documental. Não constitui pedido de aquisição de produtos controlados, aprovação de plano técnico, autorização de detonação nem confirmação de envio.</p></article>';
}
