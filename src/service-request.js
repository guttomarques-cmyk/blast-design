export const REQUEST_MODULE="Pedidos de Serviço";
export const REQUEST_VERSION=2;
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
export const REQUEST_FIELDS=[["codigo","Número do pedido"],["cliente","Cliente / solicitante empresarial"],["unidade","Unidade / identificação da operação"],["data","Data solicitada"],["responsavel","Solicitante"],["situacao","Situação"],["prestador","Empresa executora"],["referenciaTecnica","Referência documental"],["observacoes","Observações administrativas"]];
const str=(v,n)=>typeof v==="string"?v.trim().slice(0,n):"";
const quantity=v=>{if(v===null||v===undefined||String(v).trim()==="")return null;const n=Number(v);if(!Number.isSafeInteger(n)||n<0||n>100000)return NaN;return n;};
const dateOk=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
export const requestRows=r=>REQUEST_RESOURCES.flatMap(([id,label,unit,group])=>{const q=quantity(r?.recursos?.[id]);return Number.isFinite(q)&&q>0?[{id,label,unit,group,quantity:q}]:[];});
export function createServiceRequest({id,projectId=null,projectName="",fields,resources={},previous=null,now=new Date().toISOString()}){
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
 const recursos={};for(const [key,label] of REQUEST_RESOURCES){const q=quantity(resources[key]);if(Number.isNaN(q))throw Error("Quantidade inválida: "+label+". Informe número inteiro não negativo.");if(q>0)recursos[key]=q;}
 return {_id:id,_projectId:scope,versaoPedidoServico:REQUEST_VERSION,codigo:previous?.codigo||"PED-"+id.replace(/[^a-z0-9]/gi,"").slice(0,12).toUpperCase(),...(scope?{projeto:projectName}:{}),cliente,unidade,data,responsavel,prestador,referenciaTecnica,situacao:state,observacoes:str(fields?.observacoes,1200),recursos,criadoEm:previous?.criadoEm||now,atualizadoEm:now};
}
export function serviceRequestHtml(record,esc,projectLabel=""){
 const rows=requestRows(record),v=k=>esc(record[k]||"Não informado");
 return '<article class="record"><h3>'+v("codigo")+' · '+v("situacao")+'</h3>'+(record._projectId?'<p><strong>Projeto vinculado anteriormente:</strong> '+esc(projectLabel||record.projeto||"Não informado")+'</p>':'')+
 '<table class="data-table"><tbody><tr><th>Cliente</th><td>'+v("cliente")+'</td></tr><tr><th>Unidade / identificação</th><td>'+v("unidade")+'</td></tr><tr><th>Data solicitada</th><td>'+esc(record.data||"A definir")+'</td></tr><tr><th>Solicitante</th><td>'+v("responsavel")+'</td></tr><tr><th>Empresa executora</th><td>'+v("prestador")+'</td></tr><tr><th>Registro criado</th><td>'+v("criadoEm")+'</td></tr><tr><th>Última edição</th><td>'+v("atualizadoEm")+'</td></tr></tbody></table>'+
 '<h3>Recursos de apoio solicitados</h3>'+(rows.length?'<table class="data-table"><thead><tr><th>Recurso</th><th>Unidade</th><th>Quantidade</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+esc(r.label)+'</td><td>'+esc(r.unit)+'</td><td>'+r.quantity+'</td></tr>').join("")+'</tbody></table>':'<p>Nenhum recurso de apoio informado.</p>')+
 '<h3>Referência documental (se disponível)</h3><p>'+v("referenciaTecnica")+'</p><h3>Observações administrativas</h3><p>'+v("observacoes")+'</p>'+
 '<p>Solicitação administrativa para conferência. Não constitui pedido de aquisição de produtos controlados, aprovação de plano técnico, autorização de detonação nem confirmação de envio.</p></article>';
}
