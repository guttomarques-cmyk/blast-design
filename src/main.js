import { telaCroqui, iniciarCroqui } from "./croqui.js";
import { abrirPortal } from "./portal.js";
import { supabase } from "./supabase.js";
import { bdStorage, inicializarArmazenamento } from "./storage.js";

const app = document.getElementById("app");
const painel = document.getElementById("painel-original");
const shell = document.querySelector(".bd-layout");
let usuarioAtual = null;
let interfaceIniciada = false;
const DEMO_MODE = (()=>{try{return sessionStorage.getItem("bd-demo-active")==="1";}catch{return false;}})();
const OFFLINE_QUEUE_KEY = "blast-design-offline-queue";
const PROFILE_CACHE_PREFIX = "blast-design-profile-";
const ACTIVE_ORG_PREFIX = "blast-design-active-org-";
const MEMBERSHIP_CACHE_PREFIX = "blast-design-memberships-";
let organizacaoAtiva = null;
let organizacoesDisponiveis = [];
function falhaDeConexao(error){
 const msg=String(error?.message||error||"").toLowerCase();
 return !navigator.onLine || error instanceof TypeError || /failed to fetch|network|offline|fetch failed|internet|connection|conexão/.test(msg);
}
function lerFilaOffline(){try{return JSON.parse(bdStorage.getItem(OFFLINE_QUEUE_KEY)||"[]");}catch{return [];}}
function gravarFilaOffline(fila){bdStorage.setItem(OFFLINE_QUEUE_KEY,JSON.stringify(fila));atualizarStatusConexao();}
function enfileirarOperacao(operacao){
 const ownerId=usuarioAtual?.id;
 const organizationId=operacao.organizationId??organizacaoAtiva?.id??null;
 const fila=lerFilaOffline().filter(item=>!(item.ownerId===ownerId&&item.id===operacao.id&&item.name===operacao.name&&(item.organizationId??null)===organizationId));
 fila.push({...operacao,ownerId,organizationId,queuedAt:new Date().toISOString()});
 gravarFilaOffline(fila);
}
async function sincronizarFilaOffline(){
 if(DEMO_MODE)return;
 if(!navigator.onLine||!usuarioAtual?.id)return;
 const todas=lerFilaOffline();
 const fila=todas.filter(item=>item.ownerId===usuarioAtual.id);
 if(!fila.length){atualizarStatusConexao();return;}
 const pendentes=[];
 for(let i=0;i<fila.length;i++){
  const item=fila[i];
  try{
   if(item.action==="delete"){
    let query=supabase.from("bd_operational_records").delete().eq("id",item.id);
     query=item.organizationId?query.eq("organization_id",item.organizationId):query.eq("owner_id",usuarioAtual.id);
     const {error}=await query;if(error)throw error;
   }else{
    const registro={id:item.data._id,owner_id:usuarioAtual.id,module:item.name,project_id:item.data._projectId||null,payload:item.data};
     if(item.organizationId)registro.organization_id=item.organizationId;
     const {error}=await supabase.from("bd_operational_records").upsert(registro);if(error)throw error;
   }
  }catch(error){
   pendentes.push(...fila.slice(i));
   if(!falhaDeConexao(error))console.error("BLAST DESIGN: operação ainda não sincronizada; verifique permissões.",error);
   break;
  }
 }
 gravarFilaOffline([...todas.filter(item=>item.ownerId!==usuarioAtual.id),...pendentes]);
 if(!pendentes.length)atualizarStatusConexao("dados sincronizados com a nuvem");
}
function atualizarStatusConexao(mensagem){
 const el=document.getElementById("bd-connection-status");if(!el)return;
 const pendentes=lerFilaOffline().filter(item=>!usuarioAtual?.id||item.ownerId===usuarioAtual.id).length;
 if(!navigator.onLine){el.textContent="● Offline · dados salvos neste aparelho";el.dataset.state="offline";}
 else if(pendentes){el.textContent="● Online · "+pendentes+" operação(ões) aguardando sincronização";el.dataset.state="pending";}
 else{el.textContent="● Online · "+(mensagem||"conectado");el.dataset.state="online";}
}
const CAMPOS = {
  "Projetos": [["nome","Nome do projeto"],["cliente","Cliente"],["unidade","Unidade/pedreira"],["responsavel","Responsável técnico"],["data","Data","date"],["descricao","Descrição","textarea"],["fotos","Fotos e anexos","photos"]],
  "Bancadas": [
   ["codigo","Código / identificação da bancada"],["projeto","Projeto relacionado"],["frente","Frente / setor / praça de trabalho"],["data","Data da caracterização","date"],["responsavel","Técnico responsável pela inspeção"],
   ["material","Litologia / tipo de rocha","select",["Basalto","Granito","Arenito","Calcário","Gnaisse","Quartzito","Minério","Material misto","Outro / não identificado"]],
   ["descricaoMaterial","Descrição do material e variações litológicas","textarea"],["grauAlteracao","Grau de alteração da rocha","select",["Sã","Pouco alterada","Medianamente alterada","Muito alterada","Completamente alterada / solo residual","Variável ao longo da bancada"]],
   ["resistencia","Condição / resistência aparente","select",["Muito competente","Competente","Moderadamente competente","Pouco competente","Friável / desagregável","Heterogênea"]],
   ["altura","Altura da bancada (m)","number"],["extensao","Extensão / comprimento da frente (m)","number"],["largura","Largura da praça / plataforma (m)","number"],["azimute","Azimute / orientação da frente (°)","number"],["anguloFace","Ângulo aparente da face (°)","number"],["larguraBerma","Largura da berma / praça (m)","number"],
   ["condicaoFace","Condição geral da face livre","select",["Regular e contínua","Irregular","Escalonada","Côncava","Convexa","Parcialmente obstruída","Sem face livre definida"]],
   ["trincas","Presença de trincas","select",["Não","Sim","Não avaliado"]],["detalheTrincas","Localização, direção, abertura e intensidade das trincas","textarea"],
   ["fraturas","Presença de fraturas / juntas","select",["Não identificadas","Poucas","Moderadas","Intensas","Muito fraturada","Não avaliado"]],["orientacaoFraturas","Orientação / mergulho / espaçamento das descontinuidades","textarea"],
   ["falhas","Presença de falhas, planos de fraqueza ou contatos geológicos","select",["Não identificados","Sim","Não avaliado"]],["detalheFalhas","Descrição e localização das falhas / contatos","textarea"],
   ["materialPe","Material solto ou acumulado no pé da bancada","select",["Ausente","Pouco","Moderado","Elevado","Não avaliado"]],["detalhePe","Descrição, altura aproximada e extensão do material no pé","textarea"],
   ["matacos","Presença de matacos / blocos soltos","select",["Não","Sim - isolados","Sim - diversos","Concentração significativa","Não avaliado"]],["detalheMatacos","Localização, dimensões aproximadas e condição dos matacos","textarea"],
   ["degraus","Presença de degraus / ressaltos / irregularidades na face","select",["Não","Sim - pequenos","Sim - moderados","Sim - acentuados","Não avaliado"]],["detalheDegraus","Altura, posição e extensão dos degraus ou ressaltos","textarea"],
   ["crista","Condição da crista da bancada","select",["Regular","Irregular","Com trincas","Com blocos soltos","Com material acumulado","Rebaixada / abatida","Não avaliado"]],["condicaoPe","Condição do pé / linha de base","select",["Regular","Irregular","Com material acumulado","Com blocos / matacos","Com água / lama","Não avaliado"]],
   ["agua","Presença de água / umidade","select",["Seca","Úmida","Infiltração pontual","Água acumulada","Fluxo contínuo","Não avaliado"]],["detalheAgua","Localização e intensidade da água / infiltração","textarea"],
   ["relevo","Relevo e topografia da praça","select",["Plano","Leve inclinação","Inclinação moderada","Muito irregular","Com depressões / elevações","Escalonado"]],["detalheRelevo","Descrever desníveis, inclinações e variações de cota","textarea"],
   ["obstrucoes","Interferências / obstruções na área","select",["Não identificadas","Equipamentos","Estruturas / instalações","Rede elétrica / tubulações","Drenagens / valetas","Acessos / vias","Outras"]],["detalheObstrucoes","Descrever interferências, distâncias e localização","textarea"],
   ["acesso","Condição de acesso e circulação","select",["Adequada","Restrita","Precária","Bloqueada / interditada","Não avaliado"]],
   ["observacoes","Parecer técnico / observações complementares","textarea"],["fotos","Fotos da bancada e dos pontos observados","photos"]
  ],
  "Perfuração": [["bancada","Bancada"],["data","Data","date"],["equipamento","Equipamento/perfuratriz"],["diametro","Diâmetro (pol.)"],["profundidade","Profundidade (m)","number"],["quantidade","Quantidade de furos","number"],["responsavel","Responsável"],["observacoes","Observações","textarea"],["fotos","Fotos da perfuração","photos"]],
  "Controle de Qualidade da Perfuração": [
   ["bancada","Bancada / identificação da frente"],["data","Data da inspeção","date"],["responsavel","Responsável pela conferência"],["equipamento","Equipamento / perfuratriz"],["diametro","Diâmetro nominal do furo (pol.)","number"],
   ["identificacaoFuro","Identificação / numeração dos furos"],["quantidadePlanejada","Quantidade de furos planejada","number"],["quantidadeExecutada","Quantidade de furos executada","number"],
   ["profundidadePlanejada","Profundidade planejada (m)","number"],["profundidadeExecutada","Profundidade medida (m)","number"],
   ["afastamentoPlanejado","Afastamento planejado (m)","number"],["espacamentoPlanejado","Espaçamento planejado (m)","number"],
   ["inclinacaoPlanejada","Inclinação planejada (°)","number"],["inclinacaoExecutada","Inclinação medida (°)","number"],
   ["azimutePlanejado","Azimute planejado (°)","number"],["azimuteExecutado","Azimute medido (°)","number"],
   ["posicaoColar","Conferência da posição do colarinho"],["desvioColarinho","Desvio observado no colarinho (cm)","number"],
   ["condicaoFuro","Condição interna do furo","select",["Livre / desobstruído","Parcialmente obstruído","Obstruído","Com água","Não verificado"]],
   ["integridadeBoca","Condição da boca do furo","select",["Íntegra","Com desmoronamento","Com material solto","Não avaliada"]],
   ["conformidade","Resultado da inspeção","select",["Conforme","Conforme com ressalvas","Não conforme","Aguardando medição"]],
   ["naoConformidade","Desvios / não conformidades identificados","textarea"],["acaoCorretiva","Ação corretiva ou recomendação","textarea"],
   ["observacoes","Observações técnicas da inspeção","textarea"],["fotos","Fotos e evidências da perfuração","photos"]
  ],
  "Comparativo Planejado × Executado": [["bancada","Bancada / identificação da frente"],["data","Data da comparação","date"],["responsavel","Responsável pela conferência"],["quantidadePlanejada","Quantidade de furos planejada","number"],["quantidadeExecutada","Quantidade de furos executada","number"],["profundidadeMediaPlanejada","Profundidade média planejada (m)","number"],["profundidadeMediaExecutada","Profundidade média executada (m)","number"],["afastamentoPlanejado","Afastamento planejado (m)","number"],["afastamentoExecutado","Afastamento executado / medido (m)","number"],["espacamentoPlanejado","Espaçamento planejado (m)","number"],["espacamentoExecutado","Espaçamento executado / medido (m)","number"],["alturaPlanejada","Altura de bancada planejada (m)","number"],["alturaExecutada","Altura de bancada executada / medida (m)","number"],["observacoes","Análise técnica, divergências e recomendações","textarea"]],
  "Carregamento": [["bancada","Bancada"],["data","Data","date"],["responsavel","Responsável"],["produto","Produto/material"],["quantidade","Quantidade de furos","number"],["observacoes","Registro técnico / observações","textarea"],["fotos","Fotos do carregamento","photos"]],
  "Pós-Detonação": [
   ["bancada","Bancada / identificação da frente"],["data","Data da detonação","date"],["hora","Horário da detonação","time"],["responsavel","Responsável pelo registro"],
   ["litologia","Litologia predominante","select",["Basalto","Granito","Arenito","Calcário","Gnaisse","Quartzito","Minério","Material misto","Outro / não identificado"]],
   ["fragmentacao","Resultado visual da fragmentação","select",["Muito fina","Fina","Adequada ao objetivo","Grosseira","Heterogênea","Não avaliada"]],
   ["distribuicao","Descrição da distribuição granulométrica e presença de matacos","textarea"],
   ["deslocamento","Deslocamento / acomodação da pilha","select",["Adequado","Parcial","Insuficiente","Excessivo","Não avaliado"]],
   ["piso","Condição do piso após o desmonte","select",["Regular","Irregular","Com repé","Com material espalhado","Não avaliado"]],
   ["backbreak","Condição da crista / ocorrência de backbreak","select",["Não observado","Leve","Moderado","Significativo","Não avaliado"]],
   ["projecao","Projeção de fragmentos observada","select",["Não observada","Dentro da área prevista","Além da área prevista","Não avaliada"]],
   ["vibracao","Velocidade de vibração de pico (mm/s)","number"],["frequencia","Frequência dominante (Hz)","number"],["distancia","Distância do ponto de monitoramento (m)","number"],["sismografo","Identificação do sismógrafo / estação"],
   ["ocorrencia","Ocorrências ou anomalias observadas","select",["Nenhuma identificada","Ocorrência identificada - requer avaliação técnica","Registro inconclusivo"]],
   ["observacoes","Observações técnicas e evidências de campo","textarea"],["conclusao","Conclusão / avaliação pós-detonação","textarea"],["fotos","Fotografias do resultado do desmonte","photos"]
  ],
  "Sismografia": [
   ["bancada","Bancada / identificação da frente"],["data","Data do monitoramento","date"],["hora","Horário do evento","time"],["responsavel","Responsável pelo monitoramento"],
   ["sismografo","Fabricante / modelo do sismógrafo"],["numeroSerie","Número de série do equipamento"],["certificadoCalibracao","Certificado de calibração / rastreabilidade"],["validadeCalibracao","Validade da calibração","date"],
   ["pontoMonitoramento","Identificação do ponto de monitoramento"],["distancia","Distância entre detonação e sensor (m)","number"],["coordenadas","Coordenadas / localização do sensor"],
   ["ppv","Velocidade de vibração de pico - PPV (mm/s)","number"],["frequencia","Frequência dominante (Hz)","number"],["componenteTransversal","Componente transversal (mm/s)","number"],["componenteVertical","Componente vertical (mm/s)","number"],["componenteLongitudinal","Componente longitudinal (mm/s)","number"],
   ["criterioReferencia","Critério / limite de referência utilizado"],["resultado","Resultado da avaliação","select",["Dentro do critério informado","Acima do critério informado","Aguardando avaliação","Não avaliado"]],
   ["observacoes","Observações técnicas / condições do monitoramento","textarea"],["fotos","Registros, gráficos e evidências do monitoramento","photos"]
  ],
  "Gestão de Custos": [
   ["bancada","Bancada / identificação da frente"],["data","Data do lançamento","date"],["periodo","Período de referência"],["responsavel","Responsável pelo lançamento"],
   ["custoPerfuracao","Custo de perfuração (R$)","number"],["custoExplosivos","Custo dos explosivos (R$)","number"],["custoAcessorios","Custo dos acessórios (R$)","number"],["custoCarregamento","Custo de carregamento / mão de obra (R$)","number"],["custoEquipamentos","Custo de equipamentos (R$)","number"],["custoTransporte","Custo de transporte (R$)","number"],["outrosCustos","Outros custos operacionais (R$)","number"],
   ["producaoToneladas","Produção / massa desmontada (t)","number"],
   ["criterioApuracao","Critério utilizado na apuração dos custos","textarea"],["observacoes","Observações / justificativas / documentos de referência","textarea"],["fotos","Notas, comprovantes e evidências","photos"]
  ],
  "Equipe": [["nome","Nome do colaborador"],["funcao","Função"],["documentoIdentificacao",'Documento de identificação "CPF/RG"',"digits"]],
  "Configurações": [["empresa","Empresa/unidade padrão"],["responsavel","Responsável padrão"],["unidade","Unidade de medida"],["emailRelatorios","E-mail para receber cópias dos PDFs","email"],["observacoes","Observações","textarea"]]
};

const DESCRICOES_MODULO = {
 "Projetos":"Identificação do empreendimento, cliente e responsabilidade técnica.",
 "Bancadas":"Caracterização da frente de lavra e das condições da bancada.",
 "Perfuração":"Registro da execução e dos parâmetros de perfuração.",
 "Controle de Qualidade da Perfuração":"Inspeção dos parâmetros planejados e medidos, conformidade e desvios da execução.",
 "Comparativo Planejado × Executado":"Comparação dos parâmetros previstos no croqui com os dados medidos em campo, destacando diferenças absolutas e percentuais.",
 "Carregamento":"Registro operacional vinculado à bancada e à equipe responsável.",
 "Pós-Detonação":"Registro técnico dos resultados observados após o desmonte, com evidências, monitoramento e avaliação.",
 "Sismografia":"Registro dos monitoramentos de vibração, identificação dos equipamentos, pontos de medição, PPV, frequência e evidências.",
 "Gestão de Custos":"Lançamento e acompanhamento dos custos operacionais de perfuração, carregamento, explosivos, equipamentos e produção.",
 "Equipe":"Cadastro e organização dos profissionais envolvidos.",
 "Configurações":"Preferências gerais e identificação da unidade de trabalho."
};
const GRUPOS_FORMULARIO = {
 "Projetos":[
  {titulo:"Identificação do projeto",ajuda:"Dados principais do empreendimento.",ids:["nome","cliente","unidade"]},
  {titulo:"Responsabilidade e planejamento",ajuda:"Responsável técnico e data de referência.",ids:["responsavel","data"]},
  {titulo:"Descrição e anexos",ajuda:"Contexto e referências visuais, quando necessário.",ids:["descricao","fotos"]}
 ],
 "Bancadas":[
  {titulo:"Identificação e responsabilidade",ajuda:"Identificação da frente, vínculo com o projeto e responsável pela caracterização.",ids:["codigo","projeto","frente","data","responsavel"]},
  {titulo:"Caracterização geológica e geomecânica",ajuda:"Litologia, alteração, competência do maciço e descrição das unidades presentes.",ids:["material","descricaoMaterial","grauAlteracao","resistencia"]},
  {titulo:"Geometria e configuração da bancada",ajuda:"Dimensões, orientação da frente e geometria observada em campo.",ids:["altura","extensao","largura","azimute","anguloFace","larguraBerma"]},
  {titulo:"Face livre e descontinuidades",ajuda:"Condição da face, trincas, fraturas, juntas, falhas e planos de fraqueza.",ids:["condicaoFace","trincas","detalheTrincas","fraturas","orientacaoFraturas","falhas","detalheFalhas"]},
  {titulo:"Condições da crista, pé e blocos",ajuda:"Material acumulado, matacos, blocos soltos e irregularidades da bancada.",ids:["materialPe","detalhePe","matacos","detalheMatacos","degraus","detalheDegraus","crista","condicaoPe"]},
  {titulo:"Relevo, água e interferências",ajuda:"Topografia da praça, drenagem, umidade, obstáculos e condições de acesso.",ids:["agua","detalheAgua","relevo","detalheRelevo","obstrucoes","detalheObstrucoes","acesso"]},
  {titulo:"Parecer técnico e documentação",ajuda:"Registro de condições relevantes, ressalvas e evidências fotográficas.",ids:["observacoes","fotos"]}
  ],
 "Perfuração":[
  {titulo:"Identificação da operação",ajuda:"Bancada, data, equipamento e responsável.",ids:["bancada","data","equipamento","responsavel"]},
  {titulo:"Parâmetros registrados",ajuda:"Dados medidos ou registrados em campo.",ids:["diametro","profundidade","quantidade"]},
  {titulo:"Observações e anexos",ajuda:"Notas e registros fotográficos da execução.",ids:["observacoes","fotos"]}
 ],
 "Controle de Qualidade da Perfuração":[
  {titulo:"Identificação da inspeção",ajuda:"Identifique a bancada, a data, o responsável e o equipamento inspecionado.",ids:["bancada","data","responsavel","equipamento","diametro","identificacaoFuro"]},
  {titulo:"Quantidade e profundidade",ajuda:"Compare a quantidade de furos e as profundidades planejadas com os valores executados e medidos.",ids:["quantidadePlanejada","quantidadeExecutada","profundidadePlanejada","profundidadeExecutada"]},
  {titulo:"Geometria e alinhamento",ajuda:"Registre os parâmetros geométricos previstos e as medições realizadas em campo.",ids:["afastamentoPlanejado","espacamentoPlanejado","inclinacaoPlanejada","inclinacaoExecutada","azimutePlanejado","azimuteExecutado","posicaoColar","desvioColarinho"]},
  {titulo:"Condição e conformidade",ajuda:"Avalie a condição dos furos e classifique o resultado da inspeção.",ids:["condicaoFuro","integridadeBoca","conformidade"]},
  {titulo:"Desvios, ações e evidências",ajuda:"Documente não conformidades, recomendações e fotografias.",ids:["naoConformidade","acaoCorretiva","observacoes","fotos"]}
 ],
 "Carregamento":[
  {titulo:"Identificação da operação",ajuda:"Bancada, data e responsável pelo registro.",ids:["bancada","data","responsavel"]},
  {titulo:"Dados do registro",ajuda:"Produto/material e quantidade informada.",ids:["produto","quantidade"]},
  {titulo:"Observações e anexos",ajuda:"Documentação complementar do acompanhamento.",ids:["observacoes","fotos"]}
 ],
 "Pós-Detonação":[
  {titulo:"Identificação do desmonte",ajuda:"Identifique a bancada, a data, o horário e o responsável pelo registro.",ids:["bancada","data","hora","responsavel","litologia"]},
  {titulo:"Avaliação da fragmentação e pilha",ajuda:"Registre somente as condições observadas após o desmonte.",ids:["fragmentacao","distribuicao","deslocamento","piso"]},
  {titulo:"Condições da frente e projeção",ajuda:"Documente as condições visuais observadas na crista e na área do desmonte.",ids:["backbreak","projecao","ocorrencia"]},
  {titulo:"Monitoramento sismográfico",ajuda:"Informe os resultados medidos e os dados do ponto de monitoramento, quando disponíveis.",ids:["vibracao","frequencia","distancia","sismografo"]},
  {titulo:"Parecer técnico e evidências",ajuda:"Registre a avaliação, as observações e as fotografias do resultado.",ids:["observacoes","conclusao","fotos"]}
 ],
 "Comparativo Planejado × Executado":[
  {titulo:"Identificação da comparação",ajuda:"Identifique a bancada, a data e o responsável pela conferência.",ids:["bancada","data","responsavel"]},
  {titulo:"Quantidade e profundidade",ajuda:"Compare o quantitativo e a profundidade média previstos com os valores efetivamente medidos.",ids:["quantidadePlanejada","quantidadeExecutada","profundidadeMediaPlanejada","profundidadeMediaExecutada"]},
  {titulo:"Geometria da bancada",ajuda:"Informe os parâmetros geométricos planejados e os valores medidos na execução.",ids:["afastamentoPlanejado","afastamentoExecutado","espacamentoPlanejado","espacamentoExecutado","alturaPlanejada","alturaExecutada"]},
  {titulo:"Análise técnica",ajuda:"Registre causas prováveis, impactos, ressalvas e recomendações.",ids:["observacoes"]}
 ],
 "Equipe":[{titulo:"Dados do colaborador",ajuda:"Identificação, função e documento de identificação.",ids:["nome","funcao","documentoIdentificacao"]}],
 "Configurações":[{titulo:"Preferências gerais",ajuda:"Dados padrão do ambiente de trabalho.",ids:["empresa","responsavel","unidade"]},{titulo:"Cópias de segurança dos relatórios",ajuda:"Defina o endereço que receberá as cópias dos PDFs emitidos. Você poderá alterá-lo quando quiser.",ids:["emailRelatorios","observacoes"]}]
};
const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const key = name => "blast-design-registros-"+(usuarioAtual?.id||"legacy")+"-"+(organizacaoAtiva?.id||"pessoal")+"-"+name;
const chaveOrganizacaoAtiva = () => ACTIVE_ORG_PREFIX+(usuarioAtual?.id||"anonimo");
let projetoAtivoId=null;
function registrosDoProjeto(name){const p=ler("Projetos").find(x=>x._id===projetoAtivoId);if(!p)return ler(name);return ler(name).filter(x=>x._projectId===p._id||(name==="Bancadas"&&x.projeto===p.nome));}
function atualizarDashboard(){
 const valores={"metric-projetos":"Projetos","metric-bancadas":"Bancadas","metric-furos":"Perfuração","metric-relatorios":"Carregamento"};
 Object.entries(valores).forEach(([id,nome])=>{const el=document.getElementById(id);if(el)el.textContent=ler(nome).length;});
 const ultima=document.getElementById("metric-ultima-operacao");
 if(ultima){
  const registros=ler("Carregamento").filter(item=>item.data);
  const datas=registros.map(item=>String(item.data)).sort((a,b)=>b.localeCompare(a));
  if(datas.length){const partes=datas[0].split("-");ultima.textContent=partes.length===3?partes.reverse().join("/"):datas[0];}
  else ultima.textContent="Sem registros";
 }
 const qualidade=ler("Controle de Qualidade da Perfuração");
 const comparativos=ler("Comparativo Planejado × Executado");
 const posDetonacao=ler("Pós-Detonação");
 const avaliados=qualidade.filter(x=>["Conforme","Conforme com ressalvas","Não conforme"].includes(String(x.conformidade||"")));
 const conformes=avaliados.filter(x=>x.conformidade==="Conforme").length;
 const taxa=avaliados.length?(conformes/avaliados.length*100):null;
 const metricas={"metric-qualidade":qualidade.length,"metric-conformativos":conformes,"metric-comparativos":comparativos.length,"metric-posdetonacao":posDetonacao.length,"metric-taxa-conformidade":taxa===null?"—":taxa.toLocaleString("pt-BR",{maximumFractionDigits:1})+"%","metric-inspecoes-avaliadas":avaliados.length};
 Object.entries(metricas).forEach(([id,value])=>{const el=document.getElementById(id);if(el)el.textContent=value;});
}
function marcarNavegacao(name){
 document.querySelectorAll(".bd-nav [data-module],.bd-nav [data-home]").forEach(b=>b.classList.toggle("active",name?(b.dataset.module===name):b.hasAttribute("data-home")));
 const crumb=document.getElementById("breadcrumb-current");if(crumb)crumb.textContent=name||"Dashboard";
}
function mostrarPainel(){app.innerHTML="";painel.hidden=false;marcarNavegacao(null);atualizarDashboard();window.scrollTo(0,0);}
function voltar(){if(projetoAtivoId){abrirAreaProjeto(projetoAtivoId);return;}if(location.hash.startsWith("#modulo=")){history.back();}else{mostrarPainel();}}
function campo([id,label,type="text",options=[]]){
 if(type==="photos")return `<label class="app-field app-field-upload"><span>${label}</span><input name="fotos" type="file" accept="image/*" multiple><small>Até 4 fotos por cadastro. As imagens são reduzidas antes de serem armazenadas.</small></label>`;
 if(type==="textarea")return `<label class="app-field app-field-wide"><span>${label}</span><textarea name="${id}" rows="3" placeholder="Descreva as condições observadas em campo..."></textarea></label>`;
 if(type==="select")return `<label class="app-field"><span>${label}</span><select name="${id}"><option value="">Selecione...</option>${options.map(option=>`<option value="${esc(option)}">${esc(option)}</option>`).join("")}</select></label>`;
 if(type==="digits")return `<label class="app-field"><span>${label}</span><input name="${id}" type="text" inputmode="numeric" autocomplete="off" maxlength="14" placeholder="Digite somente os números" data-digits-only></label>`;
 const step=type==="number"?' step="any" inputmode="decimal"':"";
 return `<label class="app-field"><span>${label}</span><input name="${id}" type="${type}"${step}></label>`;
}
function renderCampos(name,fields){
 const grupos=GRUPOS_FORMULARIO[name]||[{titulo:"Dados do registro",ajuda:"Preencha as informações disponíveis.",ids:fields.map(([id])=>id)}];
 return grupos.map((grupo,index)=>{
  const itens=fields.filter(([id])=>grupo.ids.includes(id));
  if(!itens.length)return "";
  return `<section class="app-form-section"><div class="app-form-section-head"><span>ETAPA ${String(index+1).padStart(2,"0")}</span><div><h3>${esc(grupo.titulo)}</h3><p>${esc(grupo.ajuda)}</p></div></div><div class="app-grid">${itens.map(campo).join("")}</div></section>`;
 }).join("");
}
async function carregarRegistrosSupabase(){
 if(DEMO_MODE){atualizarStatusConexao("ambiente demonstrativo · dados locais");return;}
 if(!navigator.onLine){atualizarStatusConexao();return;}
 await sincronizarFilaOffline();
 let data;
 try{
  let resposta;
  if(organizacaoAtiva)resposta=await supabase.from("bd_operational_records").select("id,module,payload,organization_id").eq("organization_id",organizacaoAtiva.id).order("created_at",{ascending:true});
  else{
   resposta=await supabase.from("bd_operational_records").select("id,module,payload,organization_id").eq("owner_id",usuarioAtual.id).is("organization_id",null).order("created_at",{ascending:true});
   if(resposta.error&&/organization_id|column/i.test(resposta.error.message||""))resposta=await supabase.from("bd_operational_records").select("id,module,payload").eq("owner_id",usuarioAtual.id).order("created_at",{ascending:true});
  }
  if(resposta.error)throw resposta.error;
  data=resposta.data;
 }catch(error){if(falhaDeConexao(error)){atualizarStatusConexao();return;}throw error;}

 // Migração legada sem duplicar grandes registros no LocalStorage.
 // O conteúdo antigo é lido diretamente e enviado ao Supabase; nunca criamos
 // cópias integrais em "backup-*" e na chave por usuário (causa do quota exceeded).
 const legacyOwnerKey="blast-design-legacy-records-owner";
 let legacyOwner=null;
 try{legacyOwner=bdStorage.getItem(legacyOwnerKey);}catch{}
 const podeMigrarLegado=!organizacaoAtiva&&(!legacyOwner||legacyOwner===usuarioAtual.id);
 let legadoMigradoIntegralmente=true;

 for(const name of [...Object.keys(CAMPOS),"Documentos"]){
  const scopedKey=key(name);
  const legacyKey="blast-design-registros-"+name;
  let localItems=[];
  try{
   let scopedRaw=bdStorage.getItem(scopedKey);
   if(!scopedRaw&&!organizacaoAtiva){
    const oldUserKey="blast-design-registros-"+usuarioAtual.id+"-"+name;
    scopedRaw=bdStorage.getItem(oldUserKey);
    if(scopedRaw)bdStorage.setItem(scopedKey,scopedRaw);
   }
   if(scopedRaw)localItems=JSON.parse(scopedRaw)||[];
  }catch{localItems=[];}
  let legacyItems=[];
  if(podeMigrarLegado){
   try{
    const legacyRaw=bdStorage.getItem(legacyKey);
    if(legacyRaw)legacyItems=JSON.parse(legacyRaw)||[];
    if(!Array.isArray(legacyItems))legacyItems=[];
   }catch(error){
    console.warn("BLAST DESIGN: registro legado de "+name+" não pôde ser interpretado; conteúdo original preservado.",error);
    legadoMigradoIntegralmente=false;
   }
  }
  const idsLocais=new Set(localItems.map(item=>String(item._id||"")));
  for(const item of legacyItems){
   if(!item._id)item._id=(name==="Projetos"?"proj-":"reg-")+Date.now()+"-"+Math.random().toString(36).slice(2);
   if(!idsLocais.has(String(item._id))){localItems.push(item);idsLocais.add(String(item._id));}
  }
  const filaPendente=lerFilaOffline().filter(item=>item.name===name&&item.ownerId===usuarioAtual.id&&(item.organizationId??null)===(organizacaoAtiva?.id??null));
  const idsExcluidos=new Set(filaPendente.filter(item=>item.action==="delete").map(item=>String(item.id)));
  const idsAtualizados=new Set(filaPendente.filter(item=>item.action==="upsert").map(item=>String(item.id)));
  const remoteItems=(data||[]).filter(row=>row.module===name&&!idsExcluidos.has(String(row.id))).map(row=>({...row.payload,_id:row.id}));
  const remoteIds=new Set(remoteItems.map(item=>String(item._id)));
  const localOnly=localItems.filter(item=>!remoteIds.has(String(item._id))||idsAtualizados.has(String(item._id)));
  let moduloSincronizado=true;
  for(const item of localOnly){
   try{await salvarRegistroSupabase(name,item);}
   catch(error){
    moduloSincronizado=false;
    legadoMigradoIntegralmente=false;
    console.error("BLAST DESIGN: registro local de "+name+" mantido para nova tentativa de sincronização.",error);
   }
  }
  const merged=[...remoteItems,...localOnly];
  try{
   bdStorage.setItem(scopedKey,JSON.stringify(merged));
  }catch(error){
   // O Supabase permanece como fonte principal; falta de espaço local não pode bloquear login.
   if(error?.name!=="QuotaExceededError"&&error?.name!=="NS_ERROR_DOM_QUOTA_REACHED")console.warn("BLAST DESIGN: cache local indisponível para "+name,error);
  }
  if(legacyItems.length&&moduloSincronizado){
   try{bdStorage.removeItem(legacyKey);}catch{}
  }
 }
 if(legadoMigradoIntegralmente){
  try{bdStorage.setItem(legacyOwnerKey,usuarioAtual.id);}catch{}
 }
 atualizarStatusConexao("registros carregados da nuvem");
}
async function salvarRegistroSupabase(name,data){
 if(DEMO_MODE)return;
 if(!navigator.onLine||lerFilaOffline().some(item=>item.ownerId===usuarioAtual.id&&item.id===data._id&&(item.organizationId??null)===(organizacaoAtiva?.id??null))){
  enfileirarOperacao({action:"upsert",id:data._id,name,data});
  if(navigator.onLine)await sincronizarFilaOffline();
  return;
 }
 const registro={id:data._id,owner_id:usuarioAtual.id,module:name,project_id:data._projectId||null,payload:data};
  if(organizacaoAtiva)registro.organization_id=organizacaoAtiva.id;
  const {error}=await supabase.from("bd_operational_records").upsert(registro);
 if(error){if(falhaDeConexao(error)){enfileirarOperacao({action:"upsert",id:data._id,name,data});return;}throw error;}
}
async function excluirRegistroSupabase(id,name){
 if(DEMO_MODE)return;
 if(!navigator.onLine||lerFilaOffline().some(item=>item.ownerId===usuarioAtual.id&&item.id===id&&(item.organizationId??null)===(organizacaoAtiva?.id??null))){
  enfileirarOperacao({action:"delete",id,name});
  if(navigator.onLine)await sincronizarFilaOffline();
  return;
 }
 let consulta=supabase.from("bd_operational_records").delete().eq("id",id);
  consulta=organizacaoAtiva?consulta.eq("organization_id",organizacaoAtiva.id):consulta.eq("owner_id",usuarioAtual.id);
  const {error}=await consulta;
 if(error){if(falhaDeConexao(error)){enfileirarOperacao({action:"delete",id,name});return;}throw error;}
}
function ler(name){
 try{
  const items=JSON.parse(bdStorage.getItem(key(name))||"[]");
  let changed=false;items.forEach(p=>{if(!p._id){p._id=(name==="Projetos"?"proj-":"reg-")+Date.now()+"-"+Math.random().toString(36).slice(2);changed=true;}});if(changed)bdStorage.setItem(key(name),JSON.stringify(items));
  return items;
 }catch{return []}
}
function renderLista(name,items){
 const target=document.getElementById("registros");if(!target)return;
 target.innerHTML=items.length?`<div class="app-table-wrap"><table class="app-table app-record-table" aria-label="Registros de ${esc(name)}"><thead><tr><th>Registro</th><th>Resumo</th><th>Ação</th></tr></thead><tbody>${items.map((x,i)=>{const fields=Object.entries(x).filter(([k])=>k!=="_id"&&k!=="_projectId");return `<tr ${name==="Projetos"?`data-open-project="${esc(x._id)}" class="bd-project-row"`:""}><td data-label="Registro"><span class="app-record-index">${String(i+1).padStart(2,"0")}</span></td><td data-label="Resumo"><strong>${esc(fields.slice(0,3).map(([k,v])=>typeof v==="object"?"":v).filter(Boolean).join(" • ")||"Registro sem resumo")}</strong></td><td data-label="Ação"><button class="app-btn secondary" data-delete="${esc(x._id||i)}">Excluir</button></td></tr>`}).join("")}</tbody></table></div>`:`<div class="app-empty"><strong>Nenhum registro cadastrado</strong><span>Os itens adicionados neste módulo aparecerão aqui.</span></div>`;
 if(organizacaoAtiva?.role==="viewer")target.querySelectorAll("[data-delete]").forEach(b=>b.hidden=true);
 if(name==="Projetos")target.querySelectorAll("[data-open-project]").forEach(row=>{row.style.cursor="pointer";row.title="Clique para abrir este projeto";row.onclick=e=>{if(e.target.closest("button"))return;abrirAreaProjeto(row.dataset.openProject);};});
 target.querySelectorAll("[data-delete]").forEach(b=>{b.onclick=async()=>{b.disabled=true;try{await excluirRegistroSupabase(b.dataset.delete,name);const data=ler(name);const idx=data.findIndex(x=>x._id===b.dataset.delete);if(idx>=0)data.splice(idx,1);bdStorage.setItem(key(name),JSON.stringify(data));renderLista(name,projetoAtivoId&&name!=="Projetos"?registrosDoProjeto(name):data);atualizarDashboard();}catch(err){alert("Não foi possível excluir no Supabase: "+err.message);b.disabled=false;}};});
}
function abrirAreaProjeto(id,atualizarHistorico=true){
 const p=ler("Projetos").find(x=>x._id===id);if(!p){alert("Projeto não encontrado.");return;}
 projetoAtivoId=id;
 if(atualizarHistorico)history.pushState({projeto:id},"","#projeto="+encodeURIComponent(id));
 painel.hidden=true;marcarNavegacao(null);
 const modulos=[["Bancadas","▤"],["Croqui de Perfuração","▧"],["Controle de Qualidade da Perfuração","✓"],["Comparativo Planejado × Executado","⇄"],["Pós-Detonação","◈"],["Equipe","♙"],["Relatórios","▥"]];
 app.innerHTML=`<section class="app-page"><div class="app-page-head"><div><span class="app-eyebrow">AMBIENTE DO PROJETO</span><h1>${esc(p.nome||"Projeto sem nome")}</h1><p>${esc(p.cliente||"Cliente não informado")} · ${esc(p.unidade||"Unidade não informada")}</p></div><button class="app-btn secondary" id="voltar-projetos">← Meus Projetos</button></div><div class="app-panel app-project-summary"><div><span class="app-meta-label">RESPONSÁVEL TÉCNICO</span><strong>${esc(p.responsavel||"Não informado")}</strong></div><div><span class="app-meta-label">DATA DE REFERÊNCIA</span><strong>${esc(p.data||"Não informada")}</strong></div><div class="app-project-description">${esc(p.descricao||"Sem descrição adicional.")}</div></div><div class="app-section-heading"><div><span class="app-eyebrow">GESTÃO OPERACIONAL</span><h2>Módulos do projeto</h2><p>Acesse os registros vinculados a este empreendimento.</p></div></div><div class="app-panel"><div class="bd-workspace-modules">${modulos.map(([n,ic])=>`<button class="app-btn secondary" data-workspace-module="${esc(n)}"><span class="app-module-symbol">${ic}</span><span>${esc(n)}</span><span class="app-module-arrow">›</span></button>`).join("")}</div></div></section>`;
 document.getElementById("voltar-projetos").onclick=()=>abrirModulo("Projetos");
 app.querySelectorAll("[data-workspace-module]").forEach(b=>b.onclick=()=>abrirModulo(b.dataset.workspaceModule));window.scrollTo(0,0);
}

async function gerarRelatorioTecnicoCompleto(config={}){
 const projeto=projetoAtivoId?ler("Projetos").find(p=>p._id===projetoAtivoId):null;
 const bancadas=projetoAtivoId?registrosDoProjeto("Bancadas"):ler("Bancadas");
 const equipe=projetoAtivoId?registrosDoProjeto("Equipe"):ler("Equipe");
 const modulosRelatorio=Object.keys(CAMPOS).filter(n=>!["Projetos","Configurações"].includes(n));
 const todosRegistrosRelatorio=modulosRelatorio.map(n=>({nome:n,itens:projetoAtivoId?registrosDoProjeto(n):ler(n)})).filter(x=>x.itens.length);
 const modoRelatorio=config.tipoRelatorio||"completo";
 const modulosSelecionados=Array.isArray(config.modulosSelecionados)?config.modulosSelecionados:[];
 const moduloUnico=modoRelatorio!=="completo"&&modoRelatorio!=="personalizado"?modoRelatorio:null;
 const registrosRelatorio=modoRelatorio==="completo"?todosRegistrosRelatorio:todosRegistrosRelatorio.filter(x=>moduloUnico?x.nome===moduloUnico:modulosSelecionados.includes(x.nome));
 const incluirCroqui=modoRelatorio==="completo"||moduloUnico==="Croqui de Perfuração"||moduloUnico==="Perfuração"||moduloUnico==="Carregamento"||modulosSelecionados.includes("Croqui de Perfuração")||modulosSelecionados.includes("Perfuração")||modulosSelecionados.includes("Carregamento");
 const incluirEquipe=modoRelatorio==="completo"||moduloUnico==="Equipe"||modulosSelecionados.includes("Equipe");
 const croquiKey="blast-design-croqui-"+(usuarioAtual?.id||"local")+"-"+(projetoAtivoId||"geral");
 let croqui={};try{croqui=JSON.parse(bdStorage.getItem(croquiKey)||"{}");}catch{}

 const camposCroqui=croqui.campos||{};
 const dataEmissao=config.dataEmissao||new Date().toISOString().slice(0,10);
 const revisao=String(config.revisao||"00").trim();
 const tituloDocumento=String(config.titulo||"RELATÓRIO TÉCNICO").trim();
 const responsavelDocumento=String(config.responsavel||projeto?.responsavel||"Não informado").trim();
 const conclusao=String(config.conclusao||"").trim();
 const observacaoRevisao=String(config.observacaoRevisao||"Emissão inicial").trim();
 const chaveHistorico="blast-design-document-history-"+(usuarioAtual?.id||"local")+"-"+(projetoAtivoId||"geral");
 const w=window.open("","_blank");if(!w){alert("Permita a abertura de janelas para gerar o relatório em PDF.");return;}
 let historicoDocumento=[];try{historicoDocumento=JSON.parse(bdStorage.getItem(chaveHistorico)||"[]");if(!Array.isArray(historicoDocumento))historicoDocumento=[];}catch{historicoDocumento=[];}
 const historicoNuvem=ler("Documentos").filter(x=>x._projectId===(projetoAtivoId||null)).map(x=>({revisao:x.revisao,data:x.data,titulo:x.titulo,responsavel:x.responsavel,descricao:x.descricao,emitidoEm:x.emitidoEm}));
 const chaveHistoricoItem=x=>[x.revisao,x.data,x.titulo,x.responsavel,x.descricao,x.emitidoEm].join("|");
 const historicoUnificado=[...historicoNuvem,...historicoDocumento].filter((x,i,a)=>a.findIndex(y=>chaveHistoricoItem(y)===chaveHistoricoItem(x))===i);
 const novoHistorico={revisao,data:dataEmissao,titulo:tituloDocumento,responsavel:responsavelDocumento,descricao:observacaoRevisao,emitidoEm:new Date().toISOString()};
 historicoDocumento=[...historicoUnificado,novoHistorico].slice(-100);
 bdStorage.setItem(chaveHistorico,JSON.stringify(historicoDocumento));
 const registroDocumento={_id:"doc-"+(usuarioAtual?.id||"local")+"-"+Date.now()+"-"+Math.random().toString(36).slice(2),_projectId:projetoAtivoId||null,...novoHistorico};
 const documentosLocais=ler("Documentos");documentosLocais.push(registroDocumento);bdStorage.setItem(key("Documentos"),JSON.stringify(documentosLocais));
 try{await salvarRegistroSupabase("Documentos",registroDocumento);}catch(error){console.error("Histórico documental mantido localmente; sincronização pendente.",error);}
 const historicoHtml='<table class="data-table"><thead><tr><th>Revisão</th><th>Data</th><th>Descrição da alteração</th><th>Responsável</th></tr></thead><tbody>'+historicoDocumento.slice().reverse().map(x=>'<tr><td>'+esc(x.revisao||"—")+'</td><td>'+esc(x.data||"—")+'</td><td>'+esc(x.descricao||"—")+'</td><td>'+esc(x.responsavel||"—")+'</td></tr>').join("")+'</tbody></table>';
 const escHtml=v=>esc(v).replace(/\n/g,"<br>");
 const rotulos={codigo:"Código / identificação",projeto:"Projeto",frente:"Frente / setor / praça",data:"Data",responsavel:"Técnico responsável",material:"Litologia / material",descricaoMaterial:"Descrição do material",grauAlteracao:"Grau de alteração",resistencia:"Resistência aparente",altura:"Altura da bancada (m)",extensao:"Extensão da frente (m)",largura:"Largura da praça (m)",azimute:"Azimute (°)",anguloFace:"Ângulo da face (°)",larguraBerma:"Largura da berma (m)",condicaoFace:"Condição da face livre",trincas:"Presença de trincas",detalheTrincas:"Detalhes das trincas",fraturas:"Fraturas / juntas",orientacaoFraturas:"Orientação das fraturas",falhas:"Falhas / planos de fraqueza",detalheFalhas:"Detalhes das falhas",materialPe:"Material no pé",detalhePe:"Detalhes do material no pé",matacos:"Matacos / blocos soltos",detalheMatacos:"Detalhes dos matacos",degraus:"Degraus / ressaltos",detalheDegraus:"Detalhes dos degraus",crista:"Condição da crista",condicaoPe:"Condição do pé",agua:"Água / umidade",detalheAgua:"Detalhes da água",relevo:"Relevo / topografia",detalheRelevo:"Detalhes do relevo",obstrucoes:"Interferências",detalheObstrucoes:"Detalhes das interferências",acesso:"Acesso / circulação",observacoes:"Parecer técnico / observações",nome:"Nome",funcao:"Função",documento:"Documento de identificação (RG/CPF)",documentoIdentificacao:"Documento de identificação (RG/CPF)",contato:'Documento de identificação "CPF/RG"'};
 const valorCampo=(k,v)=>typeof v==="object"&&v!==null?JSON.stringify(v):String(v??"");
 const tabela=(obj,excluir=[])=>{const pares=Object.entries(obj||{}).filter(([k,v])=>!excluir.includes(k)&&k!=="_id"&&k!=="_projectId"&&k!=="fotos"&&v!==""&&v!==null&&v!==undefined);return pares.length?'<table class="data-table"><tbody>'+pares.map(([k,v])=>'<tr><th>'+esc(rotulos[k]||k)+'</th><td>'+escHtml(valorCampo(k,v))+'</td></tr>').join("")+'</tbody></table>':'<p class="empty">Nenhum dado preenchido nesta seção.</p>';};
 const fotos=(lista,titulo)=>{const valid=(lista||[]).filter(x=>x&&x.data);return valid.length?'<div class="photos">'+valid.map((f,i)=>'<figure><img src="'+f.data+'" alt="Fotografia anexada"><figcaption>'+esc(f.nome||titulo+" "+(i+1))+'</figcaption></figure>').join("")+'</div>':'';};
 const registros=(lista,titulo)=>lista.length?lista.map((item,i)=>'<article class="record"><h3>'+esc(titulo)+' · Registro '+(i+1)+'</h3>'+tabela(item,["fotos"]) + fotos(item.fotos,titulo)+'</article>').join(""):'<p class="empty">Nenhum registro encontrado.</p>';
 const todosRegistrosHtml=registrosRelatorio.map(grupo=>"<section><h2>"+esc(grupo.nome.toUpperCase())+"</h2>"+registros(grupo.itens,grupo.nome)+"</section>").join("");
 const totalRegistrosRelatorio=registrosRelatorio.reduce((total,grupo)=>total+grupo.itens.length,0);
 const resumoGerencialHtml='<section><h2>1. RESUMO EXECUTIVO DOS REGISTROS</h2><p>Este resumo apresenta a quantidade de registros disponíveis no escopo deste relatório.</p><table class="data-table"><thead><tr><th>Módulo</th><th>Registros</th></tr></thead><tbody>'+registrosRelatorio.map(grupo=>'<tr><td>'+esc(grupo.nome)+'</td><td>'+grupo.itens.length+'</td></tr>').join("")+'<tr><th>Total de registros</th><th>'+totalRegistrosRelatorio+'</th></tr></tbody></table></section>';
 const fotosProjeto=fotos(projeto?.fotos||[],"Projeto");
 const produtos=croqui.itensExplosivos||[];
 const furos=croqui.furos||[];
 const volume=furos.length*Number(camposCroqui.afastamento||0)*Number(camposCroqui.espacamento||0)*Number(camposCroqui["altura-bancada"]||0);
 const toneladas=volume*Number(camposCroqui["densidade-rocha"]||0);
 const empolado=volume*(1+Number(camposCroqui["fator-empolamento"]||0)/100);
 const massa=produtos.reduce((s,x)=>s+(x.unidade==="kg"?(Number(x.quantidade)||0):0),0);
 const fmt=n=>Number(n).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
 const croquiResumo={...camposCroqui,"Total de furos":furos.length,"Metros previstos (m)":furos.reduce((s,x)=>s+(Number(x.prevista)||0),0).toFixed(2),"Metros executados (m)":furos.reduce((s,x)=>s+(Number(x.executada)||0),0).toFixed(2),"Volume in situ (m³)":volume>0?fmt(volume):"","Toneladas estimadas (t)":toneladas>0?fmt(toneladas):"","Volume empolado (m³)":volume>0?fmt(empolado):"","Explosivo total em massa (kg)":massa>0?fmt(massa):"","Razão de carga in situ (kg/m³)":volume>0&&massa>0?fmt(massa/volume):"","Razão de carga por tonelada (kg/t)":toneladas>0&&massa>0?fmt(massa/toneladas):"","Razão de carga empolada (kg/m³)":empolado>0&&massa>0?fmt(massa/empolado):""};
 const produtosHtml=produtos.length?'<table class="data-table"><thead><tr><th>Produto</th><th>Quantidade</th><th>Unidade</th></tr></thead><tbody>'+produtos.map(x=>'<tr><td>'+esc(x.nome)+'</td><td>'+esc(x.quantidade)+'</td><td>'+esc(x.unidade)+'</td></tr>').join("")+'</tbody></table>':'<p class="empty">Nenhum produto registrado.</p>';
 const furosHtml=furos.length?'<table class="data-table holes"><thead><tr><th>Furo</th><th>Linha</th><th>Posição</th><th>Prevista (m)</th><th>Executada (m)</th><th>Diferença (m)</th><th>Categoria</th><th>Status</th><th>Tempo</th><th>Observações</th></tr></thead><tbody>'+furos.map(x=>'<tr><td>'+esc(x.id)+'</td><td>'+esc(x.linha??"—")+'</td><td>'+esc(x.posicao??"—")+'</td><td>'+esc(x.prevista??"—")+'</td><td>'+esc(x.executada??"—")+'</td><td>'+((x.executada!==""&&x.executada!==undefined)?fmt(Number(x.executada)-Number(x.prevista)):"—")+'</td><td>'+esc(x.categoria||"—")+'</td><td>'+esc(x.status||"—")+'</td><td>'+esc(x.tempoLigacao||"—")+'</td><td>'+escHtml(x.observacao||"—")+'</td></tr>').join("")+'</tbody></table>':'<p class="empty">Nenhum furo registrado no croqui.</p>';
 const desenho=croqui.svg2d?'<div class="drawing">'+croqui.svg2d+'</div>':'';
 const desenho3d=croqui.svg3d?'<div class="drawing">'+croqui.svg3d+'</div>':'';
 const nome=("BLAST-DESIGN-"+tituloDocumento+"-"+(projeto?.nome||"GERAL")+"-REV-"+revisao).replace(/[^a-z0-9]+/gi,"-");
 w.document.write('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>'+esc(nome)+'</title><style>@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font:10px Arial,sans-serif;color:#20282e;margin:0}header{border-bottom:3px solid #d1a900;padding-bottom:12px;margin-bottom:16px}header .brand{font-size:12px;font-weight:bold;letter-spacing:2px;color:#8b6d00}h1{font-size:22px;margin:6px 0}h2{font-size:16px;border-bottom:1px solid #c5ccd0;padding-bottom:6px;margin:18px 0 10px;color:#20282e}h3{font-size:12px;margin:0 0 8px}.record{border:1px solid #cbd1d5;padding:10px;margin:10px 0;break-inside:avoid;page-break-inside:avoid}.data-table{width:100%;border-collapse:collapse;margin:6px 0 12px;table-layout:fixed}.data-table thead{display:table-header-group}.data-table tr{break-inside:avoid;page-break-inside:avoid}.data-table th,.data-table td{border:1px solid #d0d6d9;padding:5px;text-align:left;vertical-align:top;overflow-wrap:anywhere}.data-table th{width:32%;background:#eef1f2}.data-table thead th{background:#e1e6e8}.photos{display:flex;flex-wrap:wrap;gap:10px;margin:10px 0}.photos figure{width:48%;margin:0;break-inside:avoid;page-break-inside:avoid}.photos img{width:100%;max-height:115mm;object-fit:contain;border:1px solid #cbd1d5}.photos figcaption{font-size:8px;color:#58636a;margin-top:4px}.drawing{border:1px solid #bbc2c7;background:#171c20;padding:5px;margin:10px 0;break-inside:avoid}.drawing svg{width:100%;max-height:125mm}.holes{font-size:7px}.holes th,.holes td{padding:3px}.empty{color:#69747a;font-style:italic}.conclusion{border:1px solid #cbd1d5;padding:12px;min-height:42mm;line-height:1.6}.signature{margin-top:28px;page-break-inside:avoid}.page-break{break-before:page}.footer{margin-top:20px;border-top:1px solid #ccd2d5;padding-top:8px;font-size:8px;color:#657078}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head><body><header><div class="brand">BLAST DESIGN · MINING & BLASTING MANAGEMENT</div><h1>'+esc(tituloDocumento)+'</h1><b>'+esc(projeto?.nome||"Relatório geral de operações")+'</b><p>Documento: '+esc(nome)+' · Revisão: '+esc(revisao)+'</p><p>Cliente: '+esc(projeto?.cliente||"—")+' · Unidade: '+esc(projeto?.unidade||"—")+'</p><p>Responsável técnico: '+esc(responsavelDocumento)+' · Data de emissão: '+esc(dataEmissao.split("-").reverse().join("/"))+'</p><p>Data de referência: '+esc(projeto?.data||"—")+'</p></header>'+resumoGerencialHtml+'<section><h2>2. IDENTIFICAÇÃO DO PROJETO</h2>'+tabela(projeto||{})+fotosProjeto+'</section>'+todosRegistrosHtml+(incluirCroqui?'<section class="page-break"><h2>3. CROQUI, PERFURAÇÃO E CARREGAMENTO</h2>'+tabela(croquiResumo)+ '<h3>Produtos e quantidades registrados</h3>'+produtosHtml+'<h3>Representação 2D do croqui</h3>'+desenho+'<h3>Representação 3D esquemática</h3>'+desenho3d+'<h3>Registro fotográfico da bancada</h3>'+fotos(croqui.fotoBancada?[{nome:"Foto de referência da bancada",data:croqui.fotoBancada}]:[],"Bancada")+'<h3>Fotografias do carregamento</h3>'+fotos(croqui.fotosCarregamento,"Carregamento")+'<h3>Conferência individual dos furos</h3>'+furosHtml+'</section>':'')+(incluirEquipe?'<section class="page-break"><h2>4. EQUIPE ENVOLVIDA</h2>'+registros(equipe,"Equipe")+'</section>':'')+'<section class="page-break"><h2>5. CONCLUSÃO E PARECER TÉCNICO</h2><div class="conclusion">'+(conclusao?esc(conclusao).replace(/\n/g,"<br>"):"Conclusão não informada.")+'</div><h2>6. HISTÓRICO DE REVISÕES</h2>'+historicoHtml+'<div class="signature"><strong>Responsável técnico: '+esc(responsavelDocumento)+'</strong><p>Assinatura: __________________________________________</p></div></section><div class="footer">Documento gerado pelo BLAST DESIGN · Conferir dados, anexos e responsabilidade técnica antes da assinatura e emissão oficial.</div></body></html>');
 w.document.close();
 const prepararImpressao=async()=>{
  try{
   const imagens=Array.from(w.document.images);
   await Promise.all(imagens.map(img=>img.complete?Promise.resolve():new Promise(resolve=>{img.onload=resolve;img.onerror=resolve;})));
   if(w.document.fonts?.ready)await w.document.fonts.ready;
  }catch(error){console.warn("Alguns elementos do relatório podem não ter terminado de carregar.",error);}
  w.document.title=nome;
  w.focus();
  w.print();
 };
 if(w.document.readyState==="complete")prepararImpressao();
 else w.addEventListener("load",prepararImpressao,{once:true});
}

function abrirModulo(name, atualizarHistorico=true){
 if(name==="Carregamento")name="Croqui de Perfuração";
 if(name==="Perfuração"){voltar();return;}
 if(name==="Projetos")projetoAtivoId=null;
 if(atualizarHistorico){history.pushState({modulo:name},"","#modulo="+encodeURIComponent(name));} 
  marcarNavegacao(name);
 if(name==="Croqui de Perfuração"){painel.hidden=true;app.innerHTML=telaCroqui();iniciarCroqui(voltar,projetoAtivoId,usuarioAtual?.id,organizacaoAtiva?.id||null,organizacaoAtiva?.role==="viewer");window.scrollTo(0,0);return;}
 if(name==="Relatórios"){
  painel.hidden=true;
  const names=projetoAtivoId?Object.keys(CAMPOS).filter(n=>!["Projetos","Configurações","Perfuração","Carregamento"].includes(n)):Object.keys(CAMPOS).filter(n=>!["Perfuração","Carregamento"].includes(n));
  app.innerHTML=`<section class="app-page"><div class="app-page-head"><div><span class="app-eyebrow">DOCUMENTAÇÃO TÉCNICA</span><h1>Relatórios</h1><p>Visão consolidada dos registros disponíveis neste aparelho.</p></div><button class="app-btn secondary" id="back">${projetoAtivoId?"← Voltar ao projeto":"← Painel principal"}</button></div><div class="app-report-grid">${names.map(n=>{const total=projetoAtivoId?registrosDoProjeto(n).length:ler(n).length;return `<article class="app-report-card"><span>${esc(n)}</span><strong>${String(total).padStart(2,"0")}</strong><small>${total===1?"registro":"registros"} disponíveis</small></article>`;}).join("")}</div><div class="app-panel"><div class="app-section-heading"><div><span class="app-eyebrow">SAÍDA DE DADOS</span><h2>Exportação e impressão</h2><p>Gere uma cópia dos dados registrados ou prepare a impressão.</p></div></div><div class="app-actions"><button class="app-btn" id="print">Imprimir / salvar PDF</button><button class="app-btn secondary" id="export">Exportar backup completo (JSON)</button></div></div></section>`;
  document.getElementById("back").onclick=voltar;
  const projetoDoc=projetoAtivoId?ler("Projetos").find(p=>p._id===projetoAtivoId):null;
const histKey="blast-design-document-history-"+(usuarioAtual?.id||"local")+"-"+(projetoAtivoId||"geral");
let hist=[];try{hist=JSON.parse(bdStorage.getItem(histKey)||"[]");if(!Array.isArray(hist))hist=[];}catch{hist=[];}const histNuvem=ler("Documentos").filter(x=>x._projectId===(projetoAtivoId||null)).map(x=>({revisao:x.revisao,data:x.data,responsavel:x.responsavel,descricao:x.descricao}));hist=[...histNuvem,...hist].filter((x,i,a)=>a.findIndex(y=>[y.revisao,y.data,y.responsavel,y.descricao].join("|")===[x.revisao,x.data,x.responsavel,x.descricao].join("|"))===i);
const box=document.createElement("div");box.className="app-panel";
box.innerHTML='<div class="app-section-heading"><div><span class="app-eyebrow">PADRÃO DOCUMENTAL</span><h2>Configurar emissão do PDF</h2><p>Os registros, croqui e fotos serão incluídos automaticamente.</p></div></div><form id="form-pdf" class="app-grid"><label class="app-field app-field-wide"><span>Tipo de relatório</span><select name="tipoRelatorio"><option value="completo">Relatório técnico completo</option><option value="Gestão de Custos">Somente Gestão de Custos</option><option value="Sismografia">Somente Sismografia</option><option value="Pós-Detonação">Somente Pós-Detonação</option><option value="Controle de Qualidade da Perfuração">Somente Controle de Qualidade da Perfuração</option><option value="Comparativo Planejado × Executado">Somente Planejado × Executado</option><option value="personalizado">Seleção personalizada de módulos</option></select></label><div class="app-field app-field-wide" id="pdf-modules-picker" hidden><span>Módulos que entrarão no relatório personalizado</span><div class="app-grid"><label class="app-check"><input type="checkbox" name="modulosSelecionados" value="Bancadas"> Bancadas</label><label class="app-check"><input type="checkbox" name="modulosSelecionados" value="Perfuração"> Perfuração</label><label class="app-check"><input type="checkbox" name="modulosSelecionados" value="Carregamento"> Carregamento</label><label class="app-check"><input type="checkbox" name="modulosSelecionados" value="Croqui de Perfuração"> Croqui de Perfuração</label><label class="app-check"><input type="checkbox" name="modulosSelecionados" value="Controle de Qualidade da Perfuração"> Controle de Qualidade da Perfuração</label><label class="app-check"><input type="checkbox" name="modulosSelecionados" value="Comparativo Planejado × Executado"> Comparativo Planejado × Executado</label><label class="app-check"><input type="checkbox" name="modulosSelecionados" value="Pós-Detonação"> Pós-Detonação</label><label class="app-check"><input type="checkbox" name="modulosSelecionados" value="Sismografia"> Sismografia</label><label class="app-check"><input type="checkbox" name="modulosSelecionados" value="Gestão de Custos"> Gestão de Custos</label><label class="app-check"><input type="checkbox" name="modulosSelecionados" value="Equipe"> Equipe</label></div></div><label class="app-field"><span>Título do documento</span><input name="titulo" value="RELATÓRIO TÉCNICO" required></label><label class="app-field"><span>Data de emissão</span><input name="dataEmissao" type="date" required></label><label class="app-field"><span>Revisão</span><input name="revisao" required></label><label class="app-field"><span>Responsável técnico</span><input name="responsavel" placeholder="Nome do responsável"></label><label class="app-field app-field-wide"><span>Descrição da revisão</span><input name="observacaoRevisao" value="Emissão inicial" required></label><label class="app-field app-field-wide"><span>Conclusão e parecer técnico</span><textarea name="conclusao" rows="5" placeholder="Registre resultados, conclusão técnica, ressalvas e recomendações..." required></textarea></label><div class="app-actions app-field-wide"><button class="app-btn" type="submit">Gerar documento / salvar em PDF</button></div></form><div class="app-section-heading"><div><span class="app-eyebrow">CONTROLE DOCUMENTAL</span><h2>Histórico de revisões</h2></div></div><div id="historico-pdf"></div>';
const seletorTipo=box.querySelector('[name="tipoRelatorio"]');
const seletorModulos=box.querySelector("#pdf-modules-picker");
seletorTipo.addEventListener("change",()=>{seletorModulos.hidden=seletorTipo.value!=="personalizado";});
box.querySelector('[name="dataEmissao"]').value=new Date().toISOString().slice(0,10);
box.querySelector('[name="revisao"]').value=String(hist.length).padStart(2,"0");
box.querySelector('[name="responsavel"]').value=projetoDoc?.responsavel||"";
const histEl=box.querySelector("#historico-pdf");
histEl.innerHTML=hist.length?'<div class="app-table-wrap"><table class="app-table"><thead><tr><th>Revisão</th><th>Data</th><th>Responsável</th><th>Descrição</th></tr></thead><tbody>'+hist.slice().reverse().map(x=>'<tr><td>'+esc(x.revisao||"—")+'</td><td>'+esc(x.data||"—")+'</td><td>'+esc(x.responsavel||"—")+'</td><td>'+esc(x.descricao||"—")+'</td></tr>').join("")+'</tbody></table></div>':'<p class="app-empty">Nenhuma revisão emitida neste projeto.</p>';
document.getElementById("print").parentElement.before(box);
box.querySelector("#form-pdf").onsubmit=async e=>{e.preventDefault();const formData=new FormData(e.currentTarget);const config=Object.fromEntries(formData.entries());config.tipoRelatorio=formData.get("tipoRelatorio")||"completo";config.modulosSelecionados=formData.getAll("modulosSelecionados");if(config.tipoRelatorio==="personalizado"&&!config.modulosSelecionados.length){alert("Selecione pelo menos um módulo para o relatório personalizado.");return;}const submit=e.currentTarget.querySelector('[type="submit"]');submit.disabled=true;submit.textContent="Preparando documento...";try{await gerarRelatorioTecnicoCompleto(config);}finally{submit.disabled=false;submit.textContent="Gerar documento / salvar em PDF";}};
document.getElementById("print").textContent="Gerar relatório técnico completo / PDF";
document.getElementById("print").onclick=()=>box.querySelector("#form-pdf").requestSubmit();
  document.getElementById("export").onclick=()=>{const all=Object.fromEntries(names.map(n=>[n,projetoAtivoId?registrosDoProjeto(n):ler(n)]));const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(all,null,2)],{type:"application/json"}));a.download="backup-blast-design.json";a.click();URL.revokeObjectURL(a.href);};
  window.scrollTo(0,0);return;
 }
 const fields=CAMPOS[name]||[];painel.hidden=true;const projetoAtual=projetoAtivoId?ler("Projetos").find(p=>p._id===projetoAtivoId):null;
 app.innerHTML=`<section class="app-page"><div class="app-page-head"><div><span class="app-eyebrow">MÓDULO OPERACIONAL</span><h1>${esc(name)}</h1><p>${esc(DESCRICOES_MODULO[name]||"Cadastro e acompanhamento técnico.")}${projetoAtivoId&&projetoAtual?` · Projeto: <strong>${esc(projetoAtual.nome)}</strong>`:""}</p></div><button class="app-btn secondary" id="back">${projetoAtivoId?"← Voltar ao projeto":"← Painel principal"}</button></div><div class="app-panel"><div class="app-section-heading"><div><span class="app-eyebrow">CADASTRO</span><h2>Novo registro</h2><p>Preencha as etapas abaixo. Os campos existentes foram preservados.</p></div></div><form id="form-registro">${renderCampos(name,fields)}${name==="Comparativo Planejado × Executado"?'<section class="app-form-section"><div class="app-form-section-head"><span>ANÁLISE</span><div><h3>Desvios calculados</h3><p>Diferença = executado menos planejado. Percentual calculado sobre o planejado.</p></div></div><div id="comparativo-resultados" class="app-grid"></div></section>':""}${name==="Gestão de Custos"?'<section class="app-form-section"><div class="app-form-section-head"><span>APURAÇÃO</span><div><h3>Resumo automático de custos</h3><p>O total soma os campos preenchidos. O custo unitário considera a produção informada.</p></div></div><div id="custos-resultados" class="app-grid"></div></section>':""}<div class="app-actions"><button class="app-btn" type="submit">Salvar registro</button><button class="app-btn secondary" type="reset">Limpar campos</button></div><div id="registro-feedback" class="app-feedback" role="status" aria-live="polite"></div></form></div><div class="app-panel"><div class="app-section-heading"><div><span class="app-eyebrow">HISTÓRICO</span><h2>Registros cadastrados</h2><p>Consulte os itens já registrados neste módulo.</p></div></div><div id="registros"></div></div></section>`;
 document.getElementById("back").onclick=voltar;
 const form=document.getElementById("form-registro");
 if(name==="Comparativo Planejado × Executado"){
  const ck="blast-design-croqui-"+(usuarioAtual?.id||"local")+"-"+(organizacaoAtiva?.id||"pessoal")+"-"+(projetoAtivoId||"geral");let croqui={};try{croqui=JSON.parse(bdStorage.getItem(ck)||"{}");}catch{}
  const cc=croqui.campos||{},fs=Array.isArray(croqui.furos)?croqui.furos:[];
  const defaults={bancada:cc.bancada||cc.frente||"",data:cc.data||new Date().toISOString().slice(0,10),responsavel:cc.responsavel||"",quantidadePlanejada:fs.length||"",profundidadeMediaPlanejada:fs.length?(fs.reduce((s,f)=>s+(Number(f.prevista)||0),0)/fs.length).toFixed(2):(cc.profundidade||""),afastamentoPlanejado:cc.afastamento||"",espacamentoPlanejado:cc.espacamento||"",alturaPlanejada:cc["altura-bancada"]||""};
  Object.entries(defaults).forEach(([id,v])=>{const el=form.elements.namedItem(id);if(el&&v!=="")el.value=v;});
  const pairs=[["quantidade","Quantidade de furos","furos"],["profundidadeMedia","Profundidade média","m"],["afastamento","Afastamento","m"],["espacamento","Espaçamento","m"],["altura","Altura da bancada","m"]];
  const refresh=()=>{const area=document.getElementById("comparativo-resultados");if(!area)return;const fmt=n=>Number(n).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});area.innerHTML=pairs.map(([id,title,unit])=>{const p=form.elements.namedItem(id+"Planejada")?.value,e=form.elements.namedItem(id+"Executada")?.value;if(p===""||e==="")return `<div class="app-panel"><strong>${title}</strong><p>Aguardando os dois valores.</p></div>`;const d=Number(e)-Number(p),pct=Number(p)!==0?d/Number(p)*100:null;return `<div class="app-panel"><strong>${title}</strong><p>Planejado: ${fmt(p)} ${unit}<br>Executado: ${fmt(e)} ${unit}<br>Diferença: <b>${d>0?"+":""}${fmt(d)} ${unit}</b><br>Variação: ${pct===null?"—":fmt(pct)+"%"}</p></div>`;}).join("");};
  form.querySelectorAll("input").forEach(el=>el.addEventListener("input",refresh));refresh();
 }
 if(name==="Gestão de Custos"){
  const ids=["custoPerfuracao","custoExplosivos","custoAcessorios","custoCarregamento","custoEquipamentos","custoTransporte","outrosCustos"];
  const area=document.getElementById("custos-resultados");
  const fmt=n=>Number(n).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
  const refreshCustos=()=>{const total=ids.reduce((sum,id)=>sum+(Number(form.elements.namedItem(id)?.value)||0),0);const toneladas=Number(form.elements.namedItem("producaoToneladas")?.value)||0;area.innerHTML='<div class="app-panel"><strong>Custo total calculado</strong><p>'+fmt(total)+'</p></div><div class="app-panel"><strong>Custo por tonelada</strong><p>'+(toneladas>0?fmt(total/toneladas).replace("R$","R$")+' / t':"Informe a produção em toneladas.")+'</p></div>';};
  form.querySelectorAll("input").forEach(el=>el.addEventListener("input",refreshCustos));refreshCustos();
 }
 if(name==="Configurações"){const configuracaoAtual=ler("Configurações").slice().reverse().find(x=>x.emailRelatorios);const emailInput=form.elements.namedItem("emailRelatorios");if(emailInput)emailInput.value=configuracaoAtual?.emailRelatorios||"gutto.marques@icloud.com";}
 const documentoInput=document.querySelector("#form-registro [data-digits-only]");
 if(documentoInput){documentoInput.addEventListener("input",()=>{documentoInput.value=documentoInput.value.replace(/\D/g,"").slice(0,14);});}
 if(projetoAtual&&name==="Bancadas"){const campoProjeto=document.querySelector('#form-registro [name="projeto"]');if(campoProjeto){campoProjeto.value=projetoAtual.nome||"";campoProjeto.readOnly=true;}}document.getElementById("form-registro").onsubmit=async e=>{e.preventDefault();const form=e.currentTarget;const data=Object.fromEntries(new FormData(form).entries());delete data.fotos;if(name==="Gestão de Custos"){const ids=["custoPerfuracao","custoExplosivos","custoAcessorios","custoCarregamento","custoEquipamentos","custoTransporte","outrosCustos"];const total=ids.reduce((sum,id)=>sum+(Number(data[id])||0),0);const toneladas=Number(data.producaoToneladas)||0;data.custoTotalApurado=Number(total.toFixed(2));data.custoPorToneladaApurado=toneladas>0?Number((total/toneladas).toFixed(2)):"";}data._id=(name==="Projetos"?"proj-":"reg-")+Date.now()+"-"+Math.random().toString(36).slice(2);if(name!=="Projetos"&&projetoAtivoId)data._projectId=projetoAtivoId;const arquivos=Array.from(form.querySelector('input[name="fotos"]')?.files||[]).slice(0,4);try{data.fotos=await Promise.all(arquivos.map(file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=reject;reader.onload=()=>{const img=new Image();img.onerror=reject;img.onload=()=>{const ratio=Math.min(1,1300/img.width,1000/img.height),canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(img.width*ratio));canvas.height=Math.max(1,Math.round(img.height*ratio));canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);resolve({nome:file.name,data:canvas.toDataURL("image/jpeg",.7)});};img.src=reader.result;};reader.readAsDataURL(file);})));if(!Object.values(data).some(v=>String(v??"").trim())&&!data.fotos.length){alert("Preencha pelo menos um campo.");return;}await salvarRegistroSupabase(name,data);const items=ler(name);items.push(data);bdStorage.setItem(key(name),JSON.stringify(items));form.reset();const feedback=document.getElementById("registro-feedback");if(feedback)feedback.textContent=navigator.onLine?"Registro salvo neste aparelho e enviado à nuvem.":"Registro salvo neste aparelho. Será sincronizado quando a internet voltar.";renderLista(name,projetoAtivoId&&name!=="Projetos"?registrosDoProjeto(name):items);atualizarDashboard();atualizarStatusConexao();}catch(err){alert("Não foi possível salvar o registro. Detalhes: "+err.message);}};renderLista(name,projetoAtivoId&&name!=="Projetos"?registrosDoProjeto(name):ler(name));if(organizacaoAtiva?.role==="viewer"){const painelCadastro=document.getElementById("form-registro")?.closest(".app-panel");if(painelCadastro)painelCadastro.hidden=true;}atualizarDashboard();window.scrollTo(0,0);
}
function mostrarAcesso(){
 document.body.classList.remove("bd-client-only");if(shell)shell.hidden=true;
 let gate=document.getElementById("bd-auth-gate");
 if(!gate){
  gate=document.createElement("section");gate.id="bd-auth-gate";
  gate.innerHTML=`<div class="bd-auth-card"><div class="bd-auth-brand">BLAST <span>DESIGN</span></div><p class="bd-auth-kicker">ACESSO À PLATAFORMA</p><h1>Entrar no sistema</h1><p class="bd-auth-copy">Acesse sua conta para visualizar e sincronizar os registros operacionais com segurança.</p><form id="bd-auth-form"><label>E-mail<input name="email" type="email" autocomplete="username" required></label><label>Senha<input name="password" type="password" autocomplete="current-password" required></label><button class="app-btn" type="submit">Entrar no BLAST DESIGN</button><button class="app-btn secondary" id="bd-auth-signup" type="button" hidden>Criar conta para aceitar convite</button><div id="bd-auth-message" role="status"></div></form></div>`;
  document.body.prepend(gate);
 }
 gate.hidden=false;
 const form=document.getElementById("bd-auth-form"),message=document.getElementById("bd-auth-message"),signup=document.getElementById("bd-auth-signup");
 const hasInvite=new URLSearchParams(location.search).has("convite")||new URLSearchParams(location.hash.replace(/^#/,"")).has("convite");if(signup)signup.hidden=!hasInvite;
 form.onsubmit=async e=>{
  e.preventDefault();const button=form.querySelector('button[type="submit"]');button.disabled=true;message.textContent="Validando acesso...";
  const values=new FormData(form),{data,error}=await supabase.auth.signInWithPassword({email:values.get("email"),password:values.get("password")});
  if(error){message.textContent=error.message;button.disabled=false;return;}
  try{usuarioAtual=data.user;await validarAcessoDaConta();gate.hidden=true;}
  catch(err){message.textContent="Falha ao validar a conta: "+err.message;await supabase.auth.signOut();usuarioAtual=null;button.disabled=false;}
 };
 if(signup)signup.onclick=async()=>{
  const values=new FormData(form),email=String(values.get("email")||"").trim(),password=String(values.get("password")||"");
  if(!email||!password){message.textContent="Informe o e-mail e a senha para criar sua conta.";return;}
  signup.disabled=true;message.textContent="Criando sua conta...";
  const {data,error}=await supabase.auth.signUp({email,password,options:{emailRedirectTo:location.href}});
  if(error){message.textContent="Não foi possível criar a conta: "+error.message;signup.disabled=false;return;}
  if(data.session&&data.user){
   try{usuarioAtual=data.user;await validarAcessoDaConta();gate.hidden=true;}
   catch(err){message.textContent=err.message;await supabase.auth.signOut();usuarioAtual=null;signup.disabled=false;}
  }else{message.textContent="Conta criada. Confirme o e-mail enviado e depois entre por este mesmo link de convite.";signup.disabled=false;}
 };
}
function adicionarControleSessao(){
 if(DEMO_MODE)return;
 const actions=document.querySelector(".bd-top-actions");if(!actions)return;
 if(!document.getElementById("bd-connection-status")){
  const status=document.createElement("span");status.id="bd-connection-status";status.setAttribute("role","status");status.style.cssText="font-size:10px;color:#aeb8bd;white-space:nowrap;margin:0 8px";actions.prepend(status);atualizarStatusConexao();
 }
 if(document.getElementById("bd-logout"))return;
 const b=document.createElement("button");b.id="bd-logout";b.className="app-btn secondary";b.type="button";b.textContent="Sair";b.onclick=async()=>{await supabase.auth.signOut();usuarioAtual=null;mostrarAcesso();};actions.append(b);
}

async function carregarOrganizacoesUsuario(){
 organizacaoAtiva=null;organizacoesDisponiveis=[];
 if(DEMO_MODE||!usuarioAtual?.id)return;
 let salvo=null;
 try{const raw=bdStorage.getItem(chaveOrganizacaoAtiva());if(raw){try{salvo=JSON.parse(raw);}catch{salvo=raw;}}}catch{}
 const salvoId=typeof salvo==="string"?salvo:salvo?.id;
 if(!navigator.onLine){
  if(salvoId){organizacaoAtiva=typeof salvo==="object"&&salvo?salvo:{id:salvoId,name:"Empresa (offline)"};organizacoesDisponiveis=[organizacaoAtiva];}
  return;
 }
 try{
  const memberships=await supabase.from("bd_organization_members").select("organization_id,status,role").eq("user_id",usuarioAtual.id).eq("status","active");
  if(memberships.error)throw memberships.error;
  const ids=(memberships.data||[]).map(x=>x.organization_id);
  if(!ids.length){try{bdStorage.removeItem(chaveOrganizacaoAtiva());}catch{}return;}
  const resposta=await supabase.from("bd_organizations").select("id,name,status").in("id",ids).eq("status","active").order("name");
  if(resposta.error)throw resposta.error;
  organizacoesDisponiveis=(resposta.data||[]).map(org=>({...org,role:memberships.data.find(m=>m.organization_id===org.id)?.role||"viewer"}));
  organizacaoAtiva=organizacoesDisponiveis.find(x=>x.id===salvoId)||null;
  if(organizacaoAtiva){try{bdStorage.setItem(chaveOrganizacaoAtiva(),JSON.stringify(organizacaoAtiva));}catch{}}
 }catch(error){console.info("BLAST DESIGN: área multiempresa indisponível até a instalação da migração.",error.message);organizacoesDisponiveis=[];organizacaoAtiva=null;}
}
async function selecionarOrganizacao(id){
 const anterior=organizacaoAtiva;organizacaoAtiva=id?organizacoesDisponiveis.find(x=>x.id===id)||null:null;
 try{
  if(id&&!organizacaoAtiva)throw new Error("Organização não disponível para esta conta.");
  try{if(organizacaoAtiva)bdStorage.setItem(chaveOrganizacaoAtiva(),JSON.stringify(organizacaoAtiva));else bdStorage.removeItem(chaveOrganizacaoAtiva());}catch{}
  if(navigator.onLine)await carregarRegistrosSupabase();
  projetoAtivoId=null;mostrarPainel();atualizarSeletorOrganizacao();
 }catch(error){organizacaoAtiva=anterior;const seletor=document.getElementById("bd-active-org");if(seletor)seletor.value=anterior?.id||"";alert("Não foi possível trocar o espaço de trabalho: "+error.message);}
}
function atualizarSeletorOrganizacao(){
 const seletor=document.getElementById("bd-active-org");if(!seletor)return;
 seletor.innerHTML='<option value="">Espaço pessoal</option>'+organizacoesDisponiveis.map(org=>'<option value="'+esc(org.id)+'">'+esc(org.name)+'</option>').join("");
 seletor.value=organizacaoAtiva?.id||"";
}

async function abrirEmpresas(){
 projetoAtivoId=null;painel.hidden=true;marcarNavegacao("Empresas");
 app.innerHTML=`<section class="app-page"><div class="app-page-head"><div><span class="app-eyebrow">ADMINISTRAÇÃO DA PLATAFORMA</span><h1>Empresas</h1><p>Cadastre organizações, selecione o espaço de trabalho e gerencie os colaboradores.</p></div><button class="app-btn secondary" id="voltar-dashboard-empresas">← Voltar</button></div><div class="app-panel"><h2>Nova organização</h2><form id="bd-org-form"><div class="app-grid"><label class="app-field"><span>Nome da empresa / unidade</span><input name="name" required minlength="2" maxlength="160" placeholder="Ex.: Pedreira Modelo"></label><label class="app-field"><span>Razão social (opcional)</span><input name="legal_name" maxlength="200" placeholder="Razão social"></label><label class="app-field"><span>CNPJ (opcional)</span><input name="document" maxlength="30" placeholder="00.000.000/0000-00"></label></div><div class="app-actions"><button class="app-btn" type="submit">＋ Cadastrar empresa</button></div><p id="bd-org-message" role="status" class="app-empty">Ao cadastrar, sua conta será vinculada como proprietária.</p></form></div><div class="app-panel"><h2>Minhas organizações</h2><div id="bd-org-list" class="app-empty">Carregando organizações...</div></div><div class="app-panel"><h2>Equipe e convites</h2><p id="bd-team-context" class="app-empty">Selecione uma empresa para consultar sua equipe.</p><div id="bd-team-content"></div></div></section>`;
 document.getElementById("voltar-dashboard-empresas").onclick=()=>mostrarPainel();
 const form=document.getElementById("bd-org-form"),message=document.getElementById("bd-org-message"),list=document.getElementById("bd-org-list");
 const teamContext=document.getElementById("bd-team-context"),team=document.getElementById("bd-team-content");
 let membershipsData=[];
 const carregarEquipe=async()=>{
  team.innerHTML="";
  if(!organizacaoAtiva){teamContext.textContent="Selecione uma empresa no seletor da barra superior para gerenciar a equipe.";return;}
  teamContext.textContent="Empresa ativa: "+organizacaoAtiva.name;
  const membro=membershipsData.find(x=>x.organization_id===organizacaoAtiva.id);
  const admin=["owner","admin"].includes(membro?.role);
  const members=await supabase.from("bd_organization_members").select("user_id,role,status,created_at").eq("organization_id",organizacaoAtiva.id).order("created_at");
  if(members.error){team.textContent="Não foi possível consultar a equipe: "+members.error.message;return;}
  const memberHtml=members.data?.length?`<div class="app-table-wrap"><table class="app-table"><thead><tr><th>Conta vinculada</th><th>Função</th><th>Situação</th>${admin?"<th>Ações</th>":""}</tr></thead><tbody>${members.data.map(x=>{const canRemove=admin&&x.status==="active"&&x.role!=="owner"&&x.user_id!==usuarioAtual.id&&(x.role!=="admin"||membro?.role==="owner");return `<tr><td>${esc(x.user_id.slice(0,8))}…</td><td>${esc(x.role)}</td><td>${esc(x.status==="active"?"Ativo":x.status)}</td>${admin?`<td>${canRemove?`<button class="app-btn secondary" type="button" data-remove-member="${esc(x.user_id)}">Desativar</button>`:"—"}</td>`:""}</tr>`;}).join("")}</tbody></table></div>`:'<p class="app-empty">Nenhum colaborador vinculado.</p>';
  let invitesHtml="";
  if(admin){
   const invites=await supabase.from("bd_organization_invitations").select("id,email,role,status,expires_at").eq("organization_id",organizacaoAtiva.id).eq("status","pending").order("created_at",{ascending:false});
   if(invites.error)invitesHtml='<p class="app-empty">Não foi possível consultar convites. Verifique se a migração de convites foi aplicada.</p>';
   else invitesHtml=invites.data?.length?`<h3>Convites pendentes</h3><div class="app-table-wrap"><table class="app-table"><thead><tr><th>E-mail</th><th>Função</th><th>Validade</th><th>Ações</th></tr></thead><tbody>${invites.data.map(x=>`<tr><td>${esc(x.email)}</td><td>${esc(x.role)}</td><td>${esc(new Date(x.expires_at).toLocaleDateString("pt-BR"))}</td><td><button class="app-btn secondary" type="button" data-revoke-invite="${esc(x.id)}">Cancelar</button></td></tr>`).join("")}</tbody></table></div>`:'<p class="app-empty">Nenhum convite pendente.</p>';
  }
  let auditHtml="";
  if(admin){
   const audit=await supabase.from("bd_organization_audit_log").select("event_type,target_user_id,details,created_at").eq("organization_id",organizacaoAtiva.id).order("created_at",{ascending:false}).limit(12);
   if(audit.error)auditHtml='<p class="app-empty">Histórico de auditoria disponível após instalar a migração correspondente.</p>';
   else auditHtml=audit.data?.length?`<div class="app-section-heading"><div><span class="app-eyebrow">RASTREABILIDADE</span><h3>Atividades recentes</h3></div></div><div class="app-table-wrap"><table class="app-table"><thead><tr><th>Data</th><th>Evento</th><th>Alvo</th></tr></thead><tbody>${audit.data.map(x=>`<tr><td>${esc(new Date(x.created_at).toLocaleString("pt-BR"))}</td><td>${esc(x.event_type)}</td><td>${esc(x.details?.email||x.target_user_id?.slice(0,8)||"—")}</td></tr>`).join("")}</tbody></table></div>`:'<p class="app-empty">Nenhuma atividade registrada.</p>';
  }
  team.innerHTML=memberHtml+(admin?`<div class="app-section-heading"><div><span class="app-eyebrow">ADICIONAR COLABORADOR</span><h3>Enviar convite</h3><p>Gere um link individual. O colaborador deverá entrar ou criar conta com o mesmo e-mail do convite.</p></div></div><form id="bd-invite-form" class="app-grid"><label class="app-field"><span>E-mail do colaborador</span><input name="email" type="email" required placeholder="nome@empresa.com"></label><label class="app-field"><span>Função na empresa</span><select name="role"><option value="technician">Técnico</option><option value="engineer">Engenheiro</option><option value="supervisor">Supervisor</option><option value="viewer">Consulta</option><option value="admin">Administrador</option></select></label><div class="app-actions app-field-wide"><button class="app-btn" type="submit">Gerar convite</button></div><p id="bd-invite-message" class="app-empty app-field-wide" role="status"></p><div id="bd-invite-link-wrap" class="app-field app-field-wide" hidden><span>Link para enviar ao colaborador</span><input id="bd-invite-link" readonly><button class="app-btn secondary" type="button" id="bd-copy-invite">Copiar link</button></div></form>`:"<p class='app-empty'>Somente proprietários e administradores podem emitir convites.</p>")+invitesHtml+auditHtml;
  team.querySelectorAll("[data-revoke-invite]").forEach(button=>button.onclick=async()=>{
   if(!confirm("Cancelar este convite? O link deixará de funcionar."))return;
   button.disabled=true;const result=await supabase.rpc("bd_revoke_organization_invitation",{p_invitation_id:button.dataset.revokeInvite});
   if(result.error){alert("Não foi possível cancelar o convite: "+result.error.message);button.disabled=false;return;}
   await carregarEquipe();
  });
  team.querySelectorAll("[data-remove-member]").forEach(button=>button.onclick=async()=>{
   if(!confirm("Desativar este colaborador? Ele perderá o acesso à empresa."))return;
   button.disabled=true;const result=await supabase.rpc("bd_remove_organization_member",{p_organization_id:organizacaoAtiva.id,p_user_id:button.dataset.removeMember});
   if(result.error){alert("Não foi possível desativar o colaborador: "+result.error.message);button.disabled=false;return;}
   await carregarEquipe();await carregarOrganizacoesUsuario();atualizarSeletorOrganizacao();
  });
  const inviteForm=document.getElementById("bd-invite-form");
  if(inviteForm)inviteForm.onsubmit=async event=>{
   event.preventDefault();const button=inviteForm.querySelector('button[type="submit"]'),msg=document.getElementById("bd-invite-message");button.disabled=true;msg.textContent="Gerando convite...";
   const values=Object.fromEntries(new FormData(inviteForm).entries());
   const result=await supabase.rpc("bd_create_organization_invitation",{p_organization_id:organizacaoAtiva.id,p_email:values.email.trim(),p_role:values.role});
   if(result.error){msg.textContent="Não foi possível gerar o convite. Verifique se a migração de convites foi aplicada. "+result.error.message;button.disabled=false;return;}
   const token=result.data?.[0]?.invitation_token||result.data?.invitation_token;
   if(!token){msg.textContent="O convite foi processado, mas o link não foi retornado.";button.disabled=false;return;}
   const link=location.origin+location.pathname+"?convite="+encodeURIComponent(token);
   document.getElementById("bd-invite-link").value=link;document.getElementById("bd-invite-link-wrap").hidden=false;
   msg.textContent="Convite criado. Envie o link ao colaborador; ele só poderá aceitá-lo usando o e-mail informado.";
   document.getElementById("bd-copy-invite").onclick=async()=>{try{await navigator.clipboard.writeText(link);msg.textContent="Link copiado. Envie ao colaborador.";}catch{const input=document.getElementById("bd-invite-link");input.focus();input.select();msg.textContent="Selecione e copie o link acima.";}};button.disabled=false;
   await carregarEquipe();
  };
 };
 const carregar=async()=>{
  list.textContent="Carregando organizações...";
  const memberships=await supabase.from("bd_organization_members").select("organization_id,role,status").eq("user_id",usuarioAtual.id).eq("status","active");
  if(memberships.error)throw memberships.error;
  membershipsData=memberships.data||[];
  const ids=membershipsData.map(x=>x.organization_id);
  if(!ids.length){list.innerHTML='<p class="app-empty">Nenhuma empresa cadastrada nesta conta.</p>';await carregarEquipe();return;}
  const orgs=await supabase.from("bd_organizations").select("id,name,legal_name,document,status,created_at").in("id",ids).order("created_at",{ascending:true});
  if(orgs.error)throw orgs.error;
  list.innerHTML=orgs.data?.length?`<div class="app-table-wrap"><table class="app-table"><thead><tr><th>Empresa</th><th>Função</th><th>Situação</th><th>Espaço</th></tr></thead><tbody>${orgs.data.map(org=>{const member=membershipsData.find(x=>x.organization_id===org.id);return `<tr><td><strong>${esc(org.name)}</strong><br><small>${esc(org.legal_name||"")}</small></td><td>${esc(member?.role||"—")}</td><td>${esc(org.status==="active"?"Ativa":"Suspensa")}</td><td><button class="app-btn secondary" type="button" data-activate-org="${esc(org.id)}">${organizacaoAtiva?.id===org.id?"Selecionada":"Ativar"}</button></td></tr>`;}).join("")}</tbody></table></div>`:'<p class="app-empty">Nenhuma empresa cadastrada nesta conta.</p>';
  list.querySelectorAll("[data-activate-org]").forEach(button=>button.onclick=async()=>{await selecionarOrganizacao(button.dataset.activateOrg);abrirEmpresas();});
  await carregarEquipe();
 };
 try{await carregar();}catch(error){list.textContent="Não foi possível carregar as organizações. A estrutura multiempresa precisa estar instalada no banco de dados. Detalhe: "+error.message;}
 form.onsubmit=async event=>{
  event.preventDefault();const submit=form.querySelector('button[type="submit"]');submit.disabled=true;message.textContent="Cadastrando organização...";
  const values=Object.fromEntries(new FormData(form).entries());
  const {data:created,error}=await supabase.from("bd_organizations").insert({name:values.name.trim(),legal_name:values.legal_name.trim()||null,document:values.document.trim()||null,owner_user_id:usuarioAtual.id}).select("id").single();
  if(error){message.textContent="Não foi possível cadastrar. Verifique se a migração multiempresa já foi aplicada. "+error.message;submit.disabled=false;return;}
  form.reset();message.textContent="Empresa cadastrada. Sua conta foi vinculada como proprietária.";
  try{
   await carregarOrganizacoesUsuario();
   organizacaoAtiva=organizacoesDisponiveis.find(x=>x.id===created.id)||null;
   if(organizacaoAtiva){try{bdStorage.setItem(chaveOrganizacaoAtiva(),JSON.stringify(organizacaoAtiva));}catch{}if(navigator.onLine)await carregarRegistrosSupabase();atualizarSeletorOrganizacao();}
   await carregar();
  }catch(error){list.textContent="Empresa cadastrada, mas a lista não pôde ser atualizada: "+error.message;}
  submit.disabled=false;
 };
 window.scrollTo(0,0);
}

function iniciarInterface(){
 adicionarControleSessao();
 if(interfaceIniciada)return;
 interfaceIniciada=true;
 if(!app||!painel){console.error("BLAST DESIGN: estrutura principal não encontrada.");return;}
 window.addEventListener("online",async()=>{atualizarStatusConexao();try{await carregarOrganizacoesUsuario();await carregarRegistrosSupabase();mostrarPainel();atualizarSeletorOrganizacao();}catch(error){console.warn("BLAST DESIGN: não foi possível atualizar os dados após reconexão.",error);await sincronizarFilaOffline();}});
 window.addEventListener("offline",()=>atualizarStatusConexao());
 atualizarStatusConexao();

 document.querySelectorAll("[data-home]").forEach(btn=>btn.onclick=()=>{history.pushState({},"",location.pathname);mostrarPainel();});
 document.addEventListener("click",event=>{
  const projectsBtn=event.target.closest("#open-projects");
  if(!projectsBtn)return;
  event.preventDefault();
  event.stopPropagation();
  abrirModulo("Projetos");
 },true);
 const companiesBtn=document.getElementById("open-companies");if(companiesBtn)companiesBtn.onclick=()=>{history.pushState({companies:true},"","#empresas");abrirEmpresas();};
 const seletorOrg=document.getElementById("bd-active-org");if(seletorOrg){atualizarSeletorOrganizacao();seletorOrg.onchange=()=>selecionarOrganizacao(seletorOrg.value);}
  const portalBtn=document.getElementById("open-client-portal");
 const abrirPortalTela=()=>{history.pushState({portal:true},"","#portal");painel.hidden=true;abrirPortal(app);window.scrollTo(0,0);};
 if(portalBtn)portalBtn.onclick=abrirPortalTela; 
  document.querySelectorAll("[data-module]").forEach(card=>{
  card.setAttribute("role","button");card.setAttribute("tabindex","0");
  card.onclick=()=>{projetoAtivoId=null;abrirModulo(card.dataset.module);};
  card.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();abrirModulo(card.dataset.module);}};
 });
 window.addEventListener("popstate",()=>{
  const modulo=new URLSearchParams(location.hash.replace(/^#/,"")).get("modulo");
  if(location.hash==="#empresas"){abrirEmpresas();}
  else if(location.hash==="#portal"){painel.hidden=true;abrirPortal(app);}
  else if(location.hash.startsWith("#projeto=")) abrirAreaProjeto(decodeURIComponent(location.hash.slice(9)),false);
  else if(modulo && (CAMPOS[modulo] || modulo==="Croqui de Perfuração" || modulo==="Relatórios")) abrirModulo(modulo,false);
  else {projetoAtivoId=null;mostrarPainel();}
 });
 const moduloInicial=new URLSearchParams(location.hash.replace(/^#/,"")).get("modulo");
 if(location.hash==="#portal"){painel.hidden=true;abrirPortal(app);}
 else if(location.hash.startsWith("#projeto=")) abrirAreaProjeto(decodeURIComponent(location.hash.slice(9)));
 else if(moduloInicial && (CAMPOS[moduloInicial] || moduloInicial==="Croqui de Perfuração" || moduloInicial==="Relatórios")) abrirModulo(moduloInicial,false);
}
function mostrarPortalCliente(){
 document.body.classList.add("bd-client-only");
 if(shell)shell.hidden=false;
 if(painel)painel.hidden=true;
 app.innerHTML="";
 abrirPortal(app);
}
async function validarAcessoDaConta(){
 const tokenConvite=new URLSearchParams(location.search).get("convite")||new URLSearchParams(location.hash.replace(/^#/,"")).get("convite");
 if(tokenConvite){
  const {data:organizationId,error}=await supabase.rpc("bd_accept_organization_invitation",{p_token:tokenConvite});
  if(error)throw error;
  if(!organizationId)throw new Error("O convite expirou ou não pôde ser aceito. Solicite um novo link.");
  try{bdStorage.setItem(chaveOrganizacaoAtiva(),JSON.stringify({id:organizationId,name:"Empresa convidada"}));}catch{}
  history.replaceState({}, "", location.pathname+location.hash);
 }
 const profileKey=PROFILE_CACHE_PREFIX+usuarioAtual.id;let profile=null;
 try{
  const resposta=await supabase.from("bd_profiles").select("user_id,role,active").eq("user_id",usuarioAtual.id).maybeSingle();
  if(resposta.error)throw resposta.error;
  profile=resposta.data;
  if(profile){try{bdStorage.setItem(profileKey,JSON.stringify({...profile,validatedAt:new Date().toISOString()}));}catch(cacheError){console.warn("BLAST DESIGN: cache local do perfil indisponível; validação online mantida.",cacheError);}}else{try{bdStorage.removeItem(profileKey);}catch{}}
 }catch(error){
  if(!falhaDeConexao(error))throw error;
  try{profile=JSON.parse(bdStorage.getItem(profileKey)||"null");}catch{profile=null;}
  if(!profile)throw new Error("Este aparelho ainda não possui perfil validado para uso offline. Conecte-se à internet e entre novamente.");
 }
 if(profile?.role==="client"){
  if(!profile.active)throw new Error("Perfil desativado. Solicite acesso ao administrador.");
  if(!navigator.onLine)throw new Error("O Portal do Cliente permanece disponível somente com conexão à internet.");
  mostrarPortalCliente();return;
 }
 if(profile&&!profile.active)throw new Error("Perfil desativado. Solicite acesso ao administrador.");
 let membroDeEmpresa=false;
 const membershipCacheKey=MEMBERSHIP_CACHE_PREFIX+usuarioAtual.id;
 if(navigator.onLine){
  const membership=await supabase.from("bd_organization_members").select("organization_id,status,role").eq("user_id",usuarioAtual.id).eq("status","active");
  if(!membership.error){
   membroDeEmpresa=(membership.data||[]).length>0;
   try{bdStorage.setItem(membershipCacheKey,JSON.stringify({items:membership.data||[],validatedAt:new Date().toISOString()}));}catch{}
  }else if(profile?.role!=="admin")console.warn("BLAST DESIGN: não foi possível validar vínculo de empresa.",membership.error);
 }else{
  try{const cached=JSON.parse(bdStorage.getItem(membershipCacheKey)||"null"),age=Date.now()-Date.parse(cached?.validatedAt||0);membroDeEmpresa=age>=0&&age<7*24*60*60*1000&&(cached?.items||[]).some(x=>x.status==="active");}catch{}
 }
 if(profile?.role!=="admin"&&!membroDeEmpresa)throw new Error("Sua conta ainda não possui acesso administrativo nem vínculo ativo com uma empresa.");
 document.body.classList.remove("bd-client-only");
 await carregarOrganizacoesUsuario();
 await carregarRegistrosSupabase();
 if(shell)shell.hidden=false;
 iniciarInterface();
}
async function iniciarAutenticado(){
 if(DEMO_MODE){usuarioAtual={id:"local"};document.body.classList.add("bd-demo-mode");if(shell)shell.hidden=false;iniciarInterface();return;}
 const {data:{session},error}=await supabase.auth.getSession();
 if(error||!session){mostrarAcesso();return;}
 usuarioAtual=session.user;
 try{await validarAcessoDaConta();}
 catch(err){mostrarAcesso();const m=document.getElementById("bd-auth-message");if(m)m.textContent="Erro ao validar o acesso: "+err.message;}
}
inicializarArmazenamento().then(iniciarAutenticado).catch(error=>{console.error("BLAST DESIGN: não foi possível inicializar o armazenamento local.",error);mostrarAcesso();const m=document.getElementById("bd-auth-message");if(m)m.textContent="Não foi possível preparar o armazenamento deste aparelho: "+error.message;});
if(!DEMO_MODE)supabase.auth.onAuthStateChange((event)=>{if(event==="SIGNED_OUT"){usuarioAtual=null;document.body.classList.remove("bd-client-only");mostrarAcesso();}});