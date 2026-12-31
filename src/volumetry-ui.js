import "./volumetry.css";
import {VOLUME_MODULE,VOLUME_VERSION,fullPolygon,validatePolygon,calibrationFactor,sourceMetadata,fmtVol,compatibleVolumeRecords,validVolumeRecord,normalizeAsciiCrs} from "./volumetry.js";
import {drawElevationMap,drawVolumeModel,reportModelImage} from "./volumetry-view.js";
import {submitOdm,odmStatus,downloadOdm,ODM_PHOTO_ACCEPT,validateOdmPhotos} from "./volumetry-odm.js";
import {SURVEY_METHODS,VERTICAL_TYPES,buildSurveyQuality,surveyQualityRows,surveyQualityText,hasDocumentedVertical} from "./survey-quality.js";
import {volumeHistoryCsv} from "./volumetry-export.js";
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const localDate=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};
const number=(v,label,optional=false)=>{if(String(v).trim()===""){if(optional)return null;throw Error("Informe "+label+".");}const n=Number(v);if(!Number.isFinite(n))throw Error(label+" inválida.");return n;};
const dateOk=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
const action=(label,handler)=>{const b=el("button",label,"app-btn secondary");b.type="button";b.onclick=handler;return b;};
function runVolumeWorker(data,signal){
 return new Promise((resolve,reject)=>{
  if(signal?.aborted){reject(Error("Processamento interrompido."));return;}
  const worker=new Worker(new URL("./volumetry-worker.js",import.meta.url),{type:"module"});
  let finished=false;
  const end=(error,result)=>{if(finished)return;finished=true;worker.terminate();signal?.removeEventListener("abort",abort);if(error)reject(error);else resolve(result);};
  const abort=()=>end(Error("Processamento interrompido."));
  signal?.addEventListener("abort",abort,{once:true});
  worker.onmessage=e=>end(e.data.error?Error(e.data.error):null,e.data.result);
  worker.onerror=()=>end(Error("O processamento não pôde ser concluído. Confira o arquivo."));
  worker.onmessageerror=()=>end(Error("Falha ao receber os dados processados."));
  try{worker.postMessage(data);}catch(error){end(error);}
 });
}
export function mountVolumetry({host,projectName,projectId,responsible="",getRecords,save,print,canWrite=true}){
 const root=el("div",undefined,"volume-workspace");host.append(root);
 root.innerHTML=`
 <section class="app-panel volume-intro"><div class="app-section-heading"><div><h2>Novo levantamento</h2><p>Calcule volumes reais a partir de uma superfície métrica, não de uma estimativa visual.</p></div></div><div class="volume-project"></div>
 <details class="volume-details volume-capture-guide" id="volume-capture-guide"><summary>Guia de campo — como tirar as fotos</summary>
 <p>Aprenda a obter imagens para reconstruir uma superfície 3D e medir volumes. Serve para drones de qualquer marca; não programa o voo automaticamente.</p>
 <div class="volume-guide-grid">
  <section><h3>1. Prepare o levantamento</h3><p>Planeje a área, a precisão necessária, a base de referência e a cobertura. Obtenha as autorizações de voo aplicáveis e a liberação da área pela empresa. Não voe durante operações que possam colocar pessoas ou equipamentos em risco. Evite chuva, vento excessivo, poeira e baixa visibilidade.</p></section>
  <section><h3>2. Fotografe com cobertura contínua</h3><p>Comece com passadas paralelas, alternando o sentido, com a câmera voltada para baixo. Use como referência inicial 80% de sobreposição frontal e 70% lateral. Inclua toda a pilha e uma faixa de terreno estável ao redor. Para laterais íngremes, complemente com fotos inclinadas (cerca de 45°) de diferentes direções, quando seguro.</p><p>Se o voo for manual, avance cerca de 20% da extensão que a foto cobre no terreno na direção de voo antes do próximo disparo; entre passadas, desloque cerca de 30% da largura coberta. Ajuste pela cobertura real também no topo da pilha. A altura depende do relevo, da câmera, da resolução desejada e das restrições de voo. Não existe uma altura ou quantidade de fotos universal.</p></section>
  <section><h3>3. Preserve os originais</h3><p>Use imagens nítidas, com exposição uniforme e resolução original. Mantenha a mesma câmera, lente e zoom durante o conjunto. Evite filtros, panoramas, recortes e capturas de tela. Revise a nitidez e as falhas de cobertura antes de sair da área; repita imagens inadequadas se a operação permitir.</p></section>
  <section><h3>4. Confira a escala e a base</h3><p>Sem RTK, preserve a geolocalização disponível e utilize alvos estáveis e visíveis, medidos por método apropriado. Distribua pontos de controle (GCP) pela área e mantenha pontos independentes para verificar o resultado. Uma distância conhecida pode conferir a escala, mas não comprova a precisão de toda a superfície. Não entre em áreas instáveis para posicionar alvos.</p><p>Para estoque, registre a superfície original do piso ou uma cota de base conhecida. Para comparação, use levantamentos compatíveis no mesmo referencial. Sem verificação independente, a medição é preliminar.</p></section>
  <section><h3>5. Processe e meça</h3><p>Transfira os arquivos originais. Processe o conjunto de imagens em um motor de fotogrametria e obtenha um DSM métrico. Use a importação de fotos se houver servidor NodeODM autorizado, ou importe o DSM de outro software. Confira a escala, o contorno, a base e a ausência de lacunas antes de calcular e gerar o PDF 3D.</p><p>O limite de 100 fotos/100 MB do envio é técnico; não reduza a cobertura de campo para caber nele. Para conjuntos maiores, processe fora do aplicativo e importe o DSM recortado.</p></section>
 </div>
 <div class="volume-guide-checklist" aria-label="Conferência antes de processar">
  <h3>Checklist de campo</h3><p>Marque o que já conferiu. Os itens declarados serão registrados com o levantamento; não substituem a validação técnica.</p>
  <label class="volume-check"><input type="checkbox" data-capture-check> Área liberada e condições de voo verificadas.</label>
  <label class="volume-check"><input type="checkbox" data-capture-check> Cobertura de toda a pilha e terreno ao redor, com sobreposição suficiente.</label>
  <label class="volume-check"><input type="checkbox" data-capture-check> Fotos originais e nítidas, sem lacunas visíveis.</label>
  <label class="volume-check"><input type="checkbox" data-capture-check> Referência de escala, localização e base documentadas.</label>
  <label class="volume-check"><input type="checkbox" data-capture-check> Arquivos preservados e verificação independente planejada.</label>
  <p id="volume-capture-progress" class="app-feedback" role="status">0 de 5 itens conferidos.</p>
 </div>
 <p class="volume-guide-sources">Referências: <a href="https://docs.opendronemap.org/flying/" target="_blank" rel="noopener noreferrer">OpenDroneMap — captura de imagens</a> · <a href="https://docs.opendronemap.org/gcp/" target="_blank" rel="noopener noreferrer">pontos de controle</a> · <a href="https://www.gov.br/pt-br/servicos/solicitar-autorizacao-para-voo-de-aeronaves-remotamente-pilotadas" target="_blank" rel="noopener noreferrer">DECEA / SARPAS</a>. Consulte os requisitos atuais da ANAC, ANATEL e DECEA.</p>
 </details>
 <form id="volume-form">
 <div class="app-grid">
 <label class="app-field"><span>Identificação do levantamento *</span><input name="nome" maxlength="160" placeholder="Estoque de brita 1 · levantamento mensal" required></label>
 <label class="app-field"><span>Código da área / estoque *</span><input name="estoque" maxlength="80" placeholder="EST-01" required></label>
 <label class="app-field"><span>Data do levantamento *</span><input name="data" type="date" required></label>
 <label class="app-field"><span>Material *</span><input name="material" maxlength="100" placeholder="Brita 1, pó de pedra…" required></label>
 <label class="app-field"><span>Finalidade</span><select name="tipo"><option value="stockpile">Estoque / material acumulado</option><option value="comparison">Comparação de superfícies</option></select></label>
 <label class="app-field"><span>Responsável *</span><input name="responsavel" maxlength="160" required></label>
 </div>
 <details class="volume-details" id="volume-survey"><summary>Dados técnicos do levantamento e referencial</summary>
 <p>Registre os dados reais de aquisição e processamento. A resolução da grade e o GSD não comprovam a exatidão. Os campos adicionais são opcionais; informações ausentes ficam identificadas como não informadas.</p>
 <div class="app-grid">
 <label class="app-field"><span>Método de aquisição</span><select name="surveyMethod">${Object.entries(SURVEY_METHODS).map(([v,label])=>`<option value="${v}">${label}</option>`).join("")}</select></label>
 <label class="app-field"><span>Equipamento / instrumento</span><input name="surveyEquipment" maxlength="160" placeholder="Fabricante, modelo e método de posicionamento"></label>
 <label class="app-field"><span>Software de processamento / versão</span><input name="surveyProcessor" maxlength="160"></label>
 <label class="app-field"><span>GSD informado (cm/pixel) · se aplicável</span><input name="surveyGsd" type="number" min="0.000001" step="any" inputmode="decimal"><small>Informe o valor documentado; não confunda com precisão.</small></label>
 <label class="app-field"><span>Pontos de apoio utilizados (GCP)</span><input name="surveyControlCount" type="number" min="0" max="100000" step="1" inputmode="numeric"></label>
 <label class="app-field"><span>Referencial vertical das cotas</span><select name="surveyVerticalType">${Object.entries(VERTICAL_TYPES).map(([v,label])=>`<option value="${v}">${label}</option>`).join("")}</select></label>
 <label class="app-field"><span>Datum vertical / modelo de conversão / referência local</span><input name="surveyVerticalNote" maxlength="240" placeholder="Referência documentada no relatório do levantamento"></label>
 </div><p>Confira as unidades e os referenciais no arquivo original. Altitudes geométricas GNSS não são automaticamente equivalentes às altitudes físicas. O aplicativo não converte referenciais verticais.</p>
 <p class="volume-guide-sources">Referências: <a href="https://www.ibge.gov.br/geociencias/informacoes-sobre-posicionamento-geodesico/sirgas/16691-projeto-mudanca-do-referencial-geodesico-pmrg.html" target="_blank" rel="noopener noreferrer">IBGE / SIRGAS2000</a> · <a href="https://www.ibge.gov.br/geociencias/modelos-digitais-de-superficie/modelos-digitais-de-superficie/31283-hgeohnor2020-modeloconversaoaltitudesgeometricasgnss-datumverticalsgb.html" target="_blank" rel="noopener noreferrer">IBGE / conversão de altitudes</a> · <a href="https://gdal.org/en/stable/tutorials/geotransforms_tut.html" target="_blank" rel="noopener noreferrer">GDAL / georreferenciamento raster</a>.</p>
 </details>
 <details class="volume-details" id="volume-processor"><summary>Importar fotos de drones e câmeras</summary>
 <p>Importe fotografias de qualquer marca ou modelo de drone ou câmera, desde que adequadas à fotogrametria. Preserve os originais, a resolução, os metadados e a sobreposição entre imagens. Para outras extensões, converta para JPEG ou TIFF preservando esses dados. A leitura de DNG depende da versão do processador.</p>
 <p>Para processar as fotos, informe um servidor NodeODM próprio ou autorizado, com HTTPS, token e CORS. O Blast 360 ainda não fornece esse servidor. Também é possível importar abaixo um DSM GeoTIFF produzido por outro software de fotogrametria.</p>
 <div class="app-grid">
 <label class="app-field"><span>Endereço HTTPS do processador</span><input id="odm-url" type="url" placeholder="https://processador.suaempresa.com"></label>
 <label class="app-field"><span>Token do processador (não salvo)</span><input id="odm-token" type="password" autocomplete="off"></label>
 <label class="app-field"><span>Fotografias originais (JPG, JPEG, TIF, TIFF, DNG)</span><input id="odm-photos" type="file" accept="${ODM_PHOTO_ACCEPT}" multiple aria-describedby="odm-photo-info"><small id="odm-photo-info" role="status">5–100 fotos; até 100 MB no conjunto.</small></label>
 <label class="app-field"><span>Pontos de controle do solo (TXT, opcional)</span><input id="odm-gcp" type="file" accept=".txt,text/plain"></label>
 <label class="app-field"><span>Geolocalização das fotos (geo.txt, opcional)</span><input id="odm-geo" type="file" accept=".txt,text/plain"><small>Coordenadas externas no formato NodeODM, associadas aos nomes originais das fotos.</small></label>
 <label class="app-field"><span>ID da tarefa (também permite retomar)</span><input id="odm-id" autocomplete="off"></label>
 </div>
 <div class="app-actions"><button type="button" class="app-btn secondary" id="odm-send">Enviar e processar fotos</button><button type="button" class="app-btn secondary" id="odm-check">Consultar andamento</button><button type="button" class="app-btn secondary" id="odm-download">Importar DSM concluído</button><button type="button" class="app-btn secondary" id="odm-cancel" hidden>Interromper conexão</button></div>
 <p id="odm-feedback" role="status" class="app-feedback"></p></details>
 <div class="volume-step"><h3>Superfície medida</h3><p>Importe o DSM de banda única em GeoTIFF projetado em metros ou grade ESRI ASCII. Até 64 MB e 2 milhões de células por arquivo; recorte áreas maiores sem alterar a resolução.</p>
 <label class="app-field"><span>Modelo digital de superfície (DSM) *</span><input id="volume-surface" type="file" accept=".tif,.tiff,.asc,.grd"></label>
 <p id="volume-source-info" role="status" class="app-feedback">Nenhuma superfície importada.</p>
 <label class="app-field" id="volume-crs-wrap" hidden><span>Sistema de coordenadas métricas do ASCII *</span><input name="crs" maxlength="80" placeholder="EPSG:31982 ou LOCAL: nome da grade métrica"></label>
 <label class="volume-check"><input name="units" type="checkbox"> Confirmo que as coordenadas horizontais e as cotas verticais estão em metros.</label>
 </div>
 <div class="volume-step"><h3>Base de referência</h3><p>O volume é a diferença entre cotas da superfície e da base. A base não pode ser escolhida somente para ajustar o resultado esperado.</p>
 <label class="app-field"><span>Método da base *</span><select name="base"><option value="">Selecione</option><option value="flat">Cota conhecida de base plana</option><option value="reference">Superfície de referência alinhada</option></select></label>
 <label class="app-field" id="volume-flat" hidden><span>Cota da base (m, no mesmo datum) *</span><input name="elevation" type="number" step="any" inputmode="decimal"></label>
 <label class="app-field" id="volume-ref" hidden><span>DSM anterior / superfície do terreno conhecida *</span><input id="volume-reference" type="file" accept=".tif,.tiff,.asc,.grd"></label>
 <p id="volume-base-info" class="app-feedback" role="status"></p>
 <label class="app-field"><span>Origem / justificativa da base *</span><textarea name="baseNote" rows="2" maxlength="800" placeholder="Cota levantada antes da formação da pilha; ou referência de terreno validada"></textarea></label>
 <label class="volume-check"><input name="baseConfirmed" type="checkbox"> A base representa o terreno adotado e está no mesmo referencial de cotas da superfície.</label>
 </div>
 <div class="volume-step"><h3>Delimitação da área</h3><p>Toque no mapa para marcar os vértices em ordem, sem cruzar o contorno. A grade inteira só deve ser usada quando já estiver recortada para o objeto.</p>
 <canvas id="volume-map" width="800" height="480" aria-label="Mapa de elevação, toque para delimitar a área"></canvas>
 <div class="app-actions"><button type="button" class="app-btn secondary" id="volume-full">Usar toda a grade</button><button type="button" class="app-btn secondary" id="volume-undo">Desfazer vértice</button><button type="button" class="app-btn secondary" id="volume-clear">Limpar contorno</button></div>
 <details class="volume-details"><summary>Editar coordenadas do contorno</summary><label class="app-field"><span>Um vértice por linha: X Y (metros)</span><textarea rows="4" id="volume-coordinates" placeholder="500000 7800000"></textarea></label><button type="button" class="app-btn secondary" id="volume-apply-coords">Aplicar coordenadas</button></details>
 <p id="volume-polygon-info" class="app-feedback">Sem contorno selecionado.</p></div>
 <div class="volume-step"><h3>Calibração e conferência</h3>
 <div class="app-grid">
 <label class="app-field"><span>Escala *</span><select name="calibration"><option value="">Selecione</option><option value="native">Modelo já em metros (sem fator adicional)</option><option value="distance">Corrigir por distância conhecida</option></select></label>
 <label class="app-field"><span>Verificação independente</span><select name="verification"><option value="unverified">Não realizada / não informada</option><option value="gcp">Pontos de controle e verificação documentados</option><option value="distance">Conferência dimensional independente</option></select></label>
 <label class="app-field volume-distance" hidden><span>Distância no modelo (m)</span><input name="observed" type="number" min="0" step="any"></label>
 <label class="app-field volume-distance" hidden><span>Distância medida em campo (m)</span><input name="known" type="number" min="0" step="any"></label>
 <label class="app-field"><span>Referência / resultado da verificação</span><input name="verificationNote" maxlength="400" placeholder="Método, data, ponto de controle, desvio medido"></label>
 <label class="app-field"><span>Densidade aparente do material (t/m³) · opcional</span><input name="density" type="number" min="0.001" max="10" step="any" placeholder="Sem valor estimado automático"></label>
 <label class="app-field"><span>Origem da densidade aparente</span><input name="surveyDensityNote" maxlength="240" placeholder="Ensaio, medição, documento ou valor declarado"></label>
 </div>
 <details class="volume-details" id="volume-independent-checks"><summary>Controle de qualidade — pontos independentes e metas</summary>
 <p>Use diferenças medidas no relatório de conferência, com sinal modelo menos campo. Não utilize os pontos que participaram do ajuste como evidência independente.</p>
 <label class="app-field"><span>Pontos de verificação (m) · um por linha</span><textarea name="surveyResiduals" maxlength="24000" rows="5" placeholder="Ponto;dE;dN;dZ"></textarea><small>Separador: ponto e vírgula. Pode usar vírgula decimal. Deixe ΔE e ΔN juntos em branco para um ponto apenas altimétrico; não informe zero quando não houver medida.</small></label>
 <label class="app-field"><span>Documento / data / origem da conferência</span><input name="surveyCheckRef" maxlength="400" placeholder="Identificação do relatório ou registro de campo"></label>
 <label class="volume-check"><input name="surveyIndependent" type="checkbox"> Confirmo que os pontos informados não participaram do ajuste da superfície e estão no mesmo referencial.</label>
 <div class="app-grid"><label class="app-field"><span>Meta de RMSE horizontal (m) · opcional</span><input name="surveyHorizontalTarget" type="number" min="0.000001" step="any" inputmode="decimal"></label><label class="app-field"><span>Meta de RMSE vertical (m) · opcional</span><input name="surveyVerticalTarget" type="number" min="0.000001" step="any" inputmode="decimal"></label></div>
 <p>O sistema calcula RMSE, desvios máximos e viés vertical apenas dos pontos registrados que você informou. As metas são definidas pelo responsável. Uma amostra isolada não comprova precisão global nem incerteza do volume.</p>
 <p class="volume-guide-sources"><a href="https://www.asprs.org/Main/Main/Standards/Positional-Accuracy-Standards.aspx" target="_blank" rel="noopener noreferrer">ASPRS — padrões de exatidão posicional</a> · <a href="https://docs.opendronemap.org/gcp/" target="_blank" rel="noopener noreferrer">OpenDroneMap — pontos de apoio</a>.</p>
 </details>
 <label class="app-field"><span>Observações e limitações</span><textarea name="observacoes" maxlength="1500" rows="3"></textarea></label>
 <p>Sem verificação independente, o relatório identifica uma medição preliminar. Uma referência dimensional não elimina possíveis deformações do modelo.</p>
 </div>
 <div class="app-actions"><button type="submit" class="app-btn" id="volume-calc">Calcular volume</button></div>
 <p id="volume-feedback" class="app-feedback" role="status"></p>
 </form></section>
 <section class="app-panel volume-results" id="volume-results" hidden><div class="app-section-heading"><div><h2>Reconstrução e resultado</h2><p id="volume-result-title"></p></div></div>
 <canvas id="volume-model" width="1000" height="620" aria-label="Modelo tridimensional da superfície medida"></canvas>
 <div class="volume-controls"><label>Rotação <input id="volume-rotation" type="range" min="0" max="360" value="40"></label><label>Inclinação <input id="volume-tilt" type="range" min="15" max="80" value="35"></label><label>Zoom <input id="volume-zoom" type="range" min="0.7" max="1.3" step="0.05" value="1"></label></div>
 <div id="volume-metrics"></div><p id="volume-quality" class="app-feedback" role="status"></p><details class="volume-details" id="volume-quality-details" hidden><summary>Dados técnicos e controle de qualidade</summary><div id="volume-quality-summary" class="volume-qa-list"></div></details><p>Modelo de visualização agregado a partir da grade. O cálculo utiliza as células da resolução original e áreas proporcionais no contorno, sem interpolar lacunas.</p>
 <div class="app-actions"><button type="button" class="app-btn" id="volume-save">Salvar levantamento</button><button type="button" class="app-btn secondary" id="volume-download">Exportar memória de cálculo (JSON)</button><button type="button" class="app-btn secondary" id="volume-print">Emitir PDF do registro salvo</button></div>
 <p id="volume-save-feedback" class="app-feedback" role="status"></p></section>
 <section class="app-panel"><div class="app-section-heading"><div><h2>Histórico de levantamentos</h2><p>Consulte registros deste projeto e compare levantamentos da mesma área, escala e base de referência.</p></div></div><label class="app-field"><span>Pesquisar histórico</span><input type="search" id="volume-search" placeholder="Código, material, nome…"></label><div class="app-actions"><button type="button" class="app-btn secondary" id="volume-history-csv">Exportar histórico (CSV)</button></div><div id="volume-history" class="volume-history"></div>
 <div class="volume-step"><h3>Comparar levantamentos</h3><div class="app-grid"><label class="app-field"><span>Levantamento anterior</span><select id="volume-old"></select></label><label class="app-field"><span>Levantamento atual</span><select id="volume-new"></select></label></div><button type="button" class="app-btn secondary" id="volume-compare">Comparar</button><p id="volume-compare-result" class="app-feedback" role="status"></p></div></section>`;
 root.querySelector(".volume-project").textContent=projectName;
 const $=s=>root.querySelector(s),form=$("#volume-form"),field=n=>form.elements.namedItem(n),feedback=$("#volume-feedback"),resultPanel=$("#volume-results");
 field("data").value=localDate();field("responsavel").value=responsible;
 let grid=null,baseGrid=null,polygon=[],mapPoint=null,computed=null,displayed=null,saved=null,revision=0,busy=false,readSeq=0,baseSeq=0,odmBusy=false,coordinateDirty=false,surfaceController=null,baseController=null,calcController=null,odmController=null;
 const isLive=()=>root.isConnected;
 const stopAll=()=>{surfaceController?.abort();baseController?.abort();calcController?.abort();odmController?.abort();observer.disconnect();window.removeEventListener("pagehide",stopAll);};
 const observer=new MutationObserver(()=>{if(!isLive())stopAll();});
 observer.observe(document.body,{childList:true,subtree:true});window.addEventListener("pagehide",stopAll,{once:true});
 function invalidate(){revision++;calcController?.abort();computed=null;saved=null;displayed=null;resultPanel.hidden=true;}
 function showError(e){feedback.textContent=e.message||"Não foi possível concluir.";}
 function toggle(){
  $("#volume-flat").hidden=field("base").value!=="flat";$("#volume-ref").hidden=field("base").value!=="reference";
  for(const f of root.querySelectorAll(".volume-distance"))f.hidden=field("calibration").value!=="distance";
 }
 function map(){coordinateDirty=false;mapPoint=drawElevationMap($("#volume-map"),grid,polygon);$("#volume-coordinates").value=polygon.map(v=>v.map(n=>String(Number(n.toFixed(9)))).join(" ")).join("\n");
  const status=$("#volume-polygon-info");status.textContent=polygon.length?polygon.length+" vértice(s) definidos.":"Sem contorno selecionado.";
  if(grid&&polygon.length>=3){try{const a=validatePolygon(grid,polygon),perimeter=polygon.reduce((sum,v,i)=>{const next=polygon[(i+1)%polygon.length];return sum+Math.hypot(v[0]-next[0],v[1]-next[1]);},0);status.textContent+=" Área na grade original: "+fmtVol(a)+" m² · Perímetro: "+fmtVol(perimeter)+" m (antes de eventual calibração).";}catch(error){status.textContent+=" "+error.message;}}}
 function changePolygon(p){if(busy)return;polygon=p;invalidate();map();}
 function clearSurface(){
  surfaceController?.abort();baseController?.abort();readSeq++;baseSeq++;grid=null;baseGrid=null;polygon=[];invalidate();map();
  $("#volume-reference").value="";$("#volume-base-info").textContent="";$("#volume-source-info").textContent="Nenhuma superfície importada.";
  field("units").checked=false;field("baseConfirmed").checked=false;field("crs").value="";$("#volume-crs-wrap").hidden=true;
 }
 async function loadSurface(file){
  clearSurface();const seq=readSeq,controller=new AbortController();surfaceController=controller;$("#volume-source-info").textContent="Importando superfície…";
  try{const g=await runVolumeWorker({type:"import",file},controller.signal);if(!isLive()||seq!==readSeq)return;grid=g;$("#volume-crs-wrap").hidden=!!g.crs;field("crs").value=g.crs||"";field("units").checked=false;field("baseConfirmed").checked=false;$("#volume-source-info").textContent=g.source.name+" · "+g.cols+" × "+g.rows+" células · "+fmtVol(g.dx,3)+" × "+fmtVol(g.dy,3)+" m (unidades a confirmar)"+(g.crs?" · "+g.crs:"")+" · Referência vertical: "+(g.verticalCrs||"não identificada no arquivo");map();}
  catch(e){if(seq!==readSeq||!isLive())return;$("#volume-source-info").textContent=e.message;showError(e);}
 }
 $("#volume-surface").onchange=()=>{const f=$("#volume-surface").files[0];if(f)void loadSurface(f);else clearSurface();}; 
 $("#volume-reference").onchange=async()=>{const f=$("#volume-reference").files[0],seq=++baseSeq;baseController?.abort();const controller=new AbortController();baseController=controller;baseGrid=null;invalidate();field("baseConfirmed").checked=false;if(!f){$("#volume-base-info").textContent="Sem referência importada.";return;}$("#volume-base-info").textContent="Importando referência…";try{const g=await runVolumeWorker({type:"import",file:f},controller.signal);if(seq!==baseSeq||!isLive())return;baseGrid=g;$("#volume-base-info").textContent=g.source.name+" · "+g.cols+" × "+g.rows+" células · "+(g.crs||"sistema a declarar")+" · Referência vertical: "+(g.verticalCrs||"não identificada no arquivo");}catch(e){if(seq===baseSeq&&isLive())$("#volume-base-info").textContent=e.message;}};
 $("#volume-map").addEventListener("click",e=>{if(!grid||busy||!mapPoint)return;const b=e.currentTarget.getBoundingClientRect(),p=mapPoint((e.clientX-b.left)/b.width*e.currentTarget.width,(e.clientY-b.top)/b.height*e.currentTarget.height);if(!p)return;if(polygon.length>=64){showError(Error("Limite de 64 vértices."));return;}changePolygon([...polygon,p]);});
 $("#volume-full").onclick=()=>grid&&changePolygon(fullPolygon(grid));
 $("#volume-undo").onclick=()=>changePolygon(polygon.slice(0,-1));
 $("#volume-clear").onclick=()=>changePolygon([]);
 $("#volume-coordinates").oninput=()=>{coordinateDirty=true;invalidate();$("#volume-polygon-info").textContent="Coordenadas editadas: aplique o contorno antes de calcular.";};
 $("#volume-apply-coords").onclick=()=>{try{if(busy)return;if(!grid)throw Error("Importe uma superfície primeiro.");const p=$("#volume-coordinates").value.trim().split(/\r?\n/).map(l=>l.trim().split(/\s+/).map(Number));validatePolygon(grid,p);changePolygon(p);}catch(e){showError(e);}};
 form.addEventListener("input",e=>{if(e.target.name){if(["base","elevation","baseNote"].includes(e.target.name))field("baseConfirmed").checked=false;invalidate();}});
 form.addEventListener("change",e=>{if(e.target.name){if(["base","elevation","baseNote"].includes(e.target.name))field("baseConfirmed").checked=false;toggle();invalidate();}});
 function renderModel(){if(displayed)drawVolumeModel($("#volume-model"),displayed.preview,{azimuth:Number($("#volume-rotation").value),tilt:Number($("#volume-tilt").value),zoom:Number($("#volume-zoom").value)});}
 for(const id of ["rotation","tilt","zoom"])$("#volume-"+id).oninput=renderModel;
 function renderResult(record,isSaved=false){
  displayed=record;saved=isSaved?record:null;resultPanel.hidden=false;$("#volume-result-title").textContent=record.nome+" · "+record.estoque;
  const m=record.metrics,wrap=$("#volume-metrics");wrap.replaceChildren();
  const main=el("div",undefined,"volume-total");main.append(el("small",m.complete?(record.tipo==="comparison"?"VOLUME LÍQUIDO · ACRÉSCIMO − REDUÇÃO":"VOLUME TOTAL ACIMA DA BASE"):"VOLUME PARCIAL · LACUNAS NA SUPERFÍCIE"),el("strong",fmtVol(record.tipo==="comparison"?m.net:m.positive)+" m³"));wrap.append(main);
  const metrics=el("div",undefined,"volume-metrics-grid");
  for(const [label,value] of [["Área delimitada",fmtVol(m.area)+" m²"],["Área em hectares",fmtVol(m.area/10000,4)+" ha"],...(Number.isFinite(m.perimeter)?[["Perímetro",fmtVol(m.perimeter)+" m"]]:[]),["Área medida válida",fmtVol(m.validArea)+" m²"],["Volume acima da base",fmtVol(m.positive)+" m³"],["Volume abaixo da base",fmtVol(m.negative)+" m³"],["Altura máxima relativa à base",fmtVol(m.maxHeight)+" m"],["Altura mínima relativa à base",fmtVol(m.minHeight)+" m"],...(Number.isFinite(m.meanRelativeHeight)?[["Diferença média de cotas",fmtVol(m.meanRelativeHeight)+" m"]]:[]),...(Number.isFinite(m.zMin)&&Number.isFinite(m.zMax)?[["Cotas mínima / máxima originais",fmtVol(m.zMin,3)+" / "+fmtVol(m.zMax,3)+" m"]]:[]),["Massa acima da base",m.mass===null?"Não determinada":fmtVol(m.mass)+" t"],["Cobertura de dados",fmtVol(m.coverage*100,3)+"%"],["Resolução da grade",fmtVol(m.resolutionX,3)+" × "+fmtVol(m.resolutionY,3)+" m"]]){const tile=el("div",undefined,"volume-metric");tile.append(el("small",label),el("strong",value));metrics.append(tile);}wrap.append(metrics);
  $("#volume-quality").textContent=!m.complete?"Há "+fmtVol(m.missingArea,4)+" m² sem cotas válidas. Resultado parcial: salvamento e PDF técnico bloqueados. Corrija o modelo ou o contorno.":["gcp","distance"].includes(record.verification)&&String(record.verificationNote||"").trim()?"Verificação informada pelo responsável; incerteza volumétrica não determinada pelo sistema.":"Medição preliminar, sem verificação independente documentada. Incerteza volumétrica não determinada.";
  const qualityRows=surveyQualityRows(record),qualityMessage=surveyQualityText(record),qualitySummary=$("#volume-quality-summary");qualitySummary.replaceChildren();$("#volume-quality-details").hidden=!qualityRows;
  if(qualityRows){for(const [label,value] of qualityRows){const row=el("div",undefined,"volume-qa-row");row.append(el("span",label),el("strong",value));qualitySummary.append(row);}}
  if(qualityMessage&&m.complete)$("#volume-quality").textContent=qualityMessage;
  if(!hasDocumentedVertical(record))$("#volume-quality").textContent+=" Referencial vertical não identificado; confirme documentalmente antes de utilizar o resultado.";
  if(m.density!==null&&!record.surveyQuality?.densityNote)$("#volume-quality").textContent+=" Origem da densidade não informada; a massa é derivada do valor declarado.";
  if(record.tipo==="stockpile"&&m.negative>Math.max(.001,m.positive*.001))$("#volume-quality").textContent+=" Há volume abaixo da base; confira a cota adotada.";
  $("#volume-save").disabled=isSaved||!m.complete||!canWrite;$("#volume-print").disabled=!isSaved;$("#volume-download").disabled=!m.complete;$("#volume-save-feedback").textContent=isSaved?"Registro salvo. Visualização disponível no histórico.":"Confira o resultado antes de salvar.";
  renderModel();
 }
 form.onsubmit=async e=>{
  e.preventDefault();if(busy||!canWrite)return;invalidate();const started=revision,controller=new AbortController();calcController=controller;busy=true;$("#volume-calc").disabled=true;feedback.textContent="Calculando a superfície métrica…";
  try{
   if(coordinateDirty)throw Error("Aplique as coordenadas editadas ou redefina o contorno no mapa.");
   if(!grid||!field("units").checked)throw Error("Importe a superfície e confirme unidades horizontais e verticais em metros.");
   const name=field("nome").value.trim(),stock=field("estoque").value.trim(),material=field("material").value.trim(),date=field("data").value,person=field("responsavel").value.trim();
   if(!name||!stock||!material||!person||!dateOk(date))throw Error("Complete a identificação e a data do levantamento.");
   const crs=grid.crs||normalizeAsciiCrs(field("crs").value);
   const sourceGrid={...grid,crs};validatePolygon(sourceGrid,polygon);
   const type=field("base").value,note=field("baseNote").value.trim();if(!note||!field("baseConfirmed").checked)throw Error("Documente e confirme o referencial e a origem da base.");
   if(field("tipo").value==="comparison"&&type!=="reference")throw Error("Para comparar levantamentos, utilize a superfície de referência alinhada.");
   let base,baseMeta;
   if(type==="flat"){const elevation=number(field("elevation").value,"a cota da base");base={type,elevation};baseMeta={type,elevation,note};}
   else if(type==="reference"&&baseGrid){const ref={...baseGrid,crs:baseGrid.crs||(!grid.crs?crs:"")};if(!ref.crs)throw Error("A referência ASCII sem CRS só pode ser utilizada junto de uma grade ASCII no mesmo sistema documentado.");base={type,grid:ref};baseMeta={type,source:sourceMetadata(ref),note};}
   else throw Error("Defina e importe a base de referência.");
   const mode=field("calibration").value,observed=mode==="distance"?number(field("observed").value,"a distância do modelo"):null,known=mode==="distance"?number(field("known").value,"a distância conhecida"):null;
   const scale=calibrationFactor(mode,observed,known),density=number(field("density").value,"a densidade",true),verification=field("verification").value,verificationNote=field("verificationNote").value.trim();
   if(verification!=="unverified"&&!verificationNote)throw Error("Documente a verificação independente declarada.");
   const surveyQuality=buildSurveyQuality({method:field("surveyMethod").value,equipment:field("surveyEquipment").value,processor:field("surveyProcessor").value,gsdCm:field("surveyGsd").value,controlCount:field("surveyControlCount").value,verticalType:field("surveyVerticalType").value,verticalNote:field("surveyVerticalNote").value,densityNote:field("surveyDensityNote").value,residualText:field("surveyResiduals").value,checkpointsReference:field("surveyCheckRef").value,independentConfirmed:field("surveyIndependent").checked,horizontalTarget:field("surveyHorizontalTarget").value,verticalTarget:field("surveyVerticalTarget").value,captureChecks:captureChecks.map(c=>c.checked)});
   const identity={nome:name,estoque:stock,material,data:date,responsavel:person,tipo:field("tipo").value,observacoes:field("observacoes").value.trim()};
   const vertices=polygon.map(v=>[...v]),source=sourceMetadata(sourceGrid);
   const {metrics,preview}=await runVolumeWorker({grid:sourceGrid,polygon:vertices,base,options:{density,scale}},controller.signal);
   if(!isLive()||revision!==started)return;
   computed={...identity,versaoVolumetria:VOLUME_VERSION,_projectId:projectId,source,base:baseMeta,polygon:vertices,surveyQuality,calibration:{mode,observed,known,scale},verification,verificationNote,metrics,preview,calculadoEm:new Date().toISOString()};
   renderResult(computed);feedback.textContent=metrics.complete?"Cálculo concluído. Confira o modelo e salve.":"Cálculo parcial; revise as áreas sem cobertura.";resultPanel.scrollIntoView({block:"start"});
  }catch(e){if(isLive()&&revision===started)showError(e);}finally{if(calcController===controller)calcController=null;busy=false;if(isLive())$("#volume-calc").disabled=false;}
 };
 $("#volume-save").onclick=async()=>{
  if(busy||!computed||!computed.metrics.complete||!canWrite)return;const current=computed,started=revision;busy=true;$("#volume-save").disabled=true;$("#volume-save-feedback").textContent="Salvando…";
  try{
   const record={...current,_id:crypto.randomUUID(),modelo3dImagem:reportModelImage(current.preview)};
   await save(record);
   if(!isLive())return;renderHistory();if(revision!==started)return;
   computed=null;renderResult(record,true);$("#volume-save-feedback").textContent="Levantamento salvo. Consulte a sincronização da conta.";
  }catch(e){if(isLive()){$("#volume-save-feedback").textContent=e.message;$("#volume-save").disabled=false;}}finally{busy=false;}
 };
 $("#volume-download").onclick=()=>{if(!displayed?.metrics.complete)return;const {modelo3dImagem,preview,...manifest}=displayed;
  const a=el("a");a.href=URL.createObjectURL(new Blob([JSON.stringify({...manifest,method:"Integração raster por área de interseção; mantenha os arquivos-fonte identificados pelo SHA-256."},null,2)],{type:"application/json"}));a.download="memoria-volumetria.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);};
 $("#volume-print").onclick=()=>{if(saved)print(saved);};
 const scopedRows=()=>getRecords().filter(r=>r?.versaoVolumetria===VOLUME_VERSION&&r._projectId===projectId);
 const rows=()=>scopedRows().filter(r=>validVolumeRecord(r,{requirePreview:true}));
 function renderHistory(){
  if(!isLive())return;const list=$("#volume-history"),q=$("#volume-search").value.toLowerCase(),all=[...rows()].sort((a,b)=>String(b.data).localeCompare(String(a.data))||String(b.calculadoEm).localeCompare(String(a.calculadoEm)));list.replaceChildren();
  const matches=all.filter(r=>[r.nome,r.estoque,r.material,r.data].join(" ").toLowerCase().includes(q));$("#volume-history-csv").disabled=!all.length;
  if(!matches.length)list.append(el("p","Nenhum levantamento encontrado.","app-empty"));
  for(const r of matches.slice(0,30)){const card=el("article",undefined,"volume-history-card");card.append(el("h3",r.nome),el("p",r.estoque+" · "+r.material+" · "+r.data),el("strong",fmtVol(r.tipo==="comparison"?r.metrics.net:r.metrics.positive)+" m³"));
   const actions=el("div",undefined,"app-actions");actions.append(action("Visualizar 3D",()=>{if(!busy){computed=null;renderResult(r,true);resultPanel.scrollIntoView({block:"start"});}}),action("PDF",()=>print(r)));card.append(actions);list.append(card);}
  const invalid=scopedRows().length-all.length;if(invalid)list.append(el("p",invalid+" registro(s) incompatível(is) preservado(s). Consulte a administração para recuperar os dados originais.","app-feedback"));
  if(matches.length>30)list.append(el("p","Exibindo os 30 registros mais recentes. Use a busca para localizar os anteriores."));
  for(const id of ["volume-old","volume-new"]){const select=$("#"+id),previous=select.value;select.replaceChildren(new Option("Selecione…",""));for(const r of all)select.append(new Option(r.estoque+" · "+r.data+" · "+r.nome,r._id));if(all.some(r=>r._id===previous))select.value=previous;}
 }
 $("#volume-search").oninput=renderHistory;
 $("#volume-history-csv").onclick=()=>{const data=volumeHistoryCsv(rows(),projectName,projectId),a=el("a");a.href=URL.createObjectURL(new Blob([data],{type:"text/csv;charset=utf-8"}));a.download="historico-topografia.csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);};
 for(const id of ["volume-old","volume-new"])$("#"+id).onchange=()=>{$("#volume-compare-result").textContent="";};
 $("#volume-compare").onclick=()=>{const a=rows().find(r=>r._id===$("#volume-old").value),b=rows().find(r=>r._id===$("#volume-new").value),out=$("#volume-compare-result");
  if(!compatibleVolumeRecords(a,b)||a.data>b.data){out.textContent="Selecione levantamentos em ordem de data, do mesmo estoque, material, finalidade, contorno, referencial, escala e base documentada.";return;}const key=a.tipo==="comparison"?"net":"positive",delta=b.metrics[key]-a.metrics[key];out.textContent="Anterior: "+fmtVol(a.metrics[key])+" m³ · Atual: "+fmtVol(b.metrics[key])+" m³ · Variação: "+(delta>0?"+":"")+fmtVol(delta)+" m³"+(a.tipo==="stockpile"&&a.metrics.positive>0?" ("+(delta>0?"+":"")+fmtVol(100*delta/a.metrics.positive)+"%)":"")+". A comparabilidade deve ser conferida pelo responsável."+(hasDocumentedVertical(a)&&hasDocumentedVertical(b)?"":" Referencial vertical insuficientemente documentado em um ou ambos os registros.");};
 // Optional private processor. Only sends photos after explicit confirmation;
 // token is held in the form, never persisted or included in reports.
 const odmParams=()=>({signal:odmController?.signal,endpoint:$("#odm-url").value,token:$("#odm-token").value,id:$("#odm-id").value.trim()});
 const odmAction=async(work)=>{if(odmBusy||busy||!canWrite)return;odmBusy=true;const controller=new AbortController();odmController=controller;$("#odm-cancel").hidden=false;for(const id of ["send","check","download"])$("#odm-"+id).disabled=true;try{await work();}catch(e){if(isLive())$("#odm-feedback").textContent=e.message;}finally{odmBusy=false;if(odmController===controller)odmController=null;if(isLive()){$("#odm-cancel").hidden=true;for(const id of ["send","check","download"])$("#odm-"+id).disabled=false;}}};
 $("#odm-cancel").onclick=()=>odmController?.abort();
 const captureChecks=[...root.querySelectorAll("[data-capture-check]")];
 for(const check of captureChecks)check.addEventListener("change",()=>{$("#volume-capture-progress").textContent=captureChecks.filter(c=>c.checked).length+" de "+captureChecks.length+" itens conferidos.";invalidate();});
 const odmFiles=()=>({photos:[...$("#odm-photos").files],gcp:$("#odm-gcp").files[0]||null,geo:$("#odm-geo").files[0]||null});
 let photoSeq=0;
 const showPhotoInfo=async()=>{const seq=++photoSeq,{photos,gcp,geo}=odmFiles(),info=$("#odm-photo-info");
  if(!photos.length){info.textContent="5–100 fotos; até 100 MB no conjunto.";return;}
  try{const data=await validateOdmPhotos(photos,{gcp,geo});if(seq===photoSeq&&isLive())info.textContent=data.count+" fotos · "+fmtVol(data.bytes/1024/1024,2)+" MB · "+Object.entries(data.counts).filter(([,n])=>n).map(([format,n])=>n+" "+format).join(" · ");}
  catch(e){if(seq===photoSeq&&isLive())info.textContent=e.message;}
 };
 for(const id of ["photos","gcp","geo"])$("#odm-"+id).onchange=showPhotoInfo;
 $("#odm-send").onclick=()=>odmAction(async()=>{const params=odmParams(),files=odmFiles();await validateOdmPhotos(files.photos,files);if(!isLive()||!confirm("Enviar as fotografias e arquivos de controle selecionados para o servidor NodeODM informado? Use apenas um processador próprio ou autorizado para os dados deste projeto."))return;$("#odm-feedback").textContent="Enviando arquivos ao servidor…";const id=await submitOdm({...params,...files});if(!isLive())return;$("#odm-id").value=id;$("#odm-feedback").textContent="Tarefa criada. Guarde o ID e consulte o andamento. O processamento ocorre no servidor.";});
 $("#odm-check").onclick=()=>odmAction(async()=>{const s=await odmStatus(odmParams());if(isLive())$("#odm-feedback").textContent=s.label+(s.progress===null?"":" · "+fmtVol(s.progress,0)+"%");});
 $("#odm-download").onclick=()=>odmAction(async()=>{const seq=readSeq,file=await downloadOdm(odmParams());if(!isLive())return;if(seq!==readSeq){$("#odm-feedback").textContent="Você importou outra superfície durante o download. O modelo atual foi preservado; importe a tarefa novamente se desejar substituí-lo.";return;}$("#volume-surface").value="";$("#odm-feedback").textContent="DSM recebido. Confira a projeção, unidades e a base.";await loadSurface(file);});
 if(!canWrite){for(const c of form.querySelectorAll("input,select,textarea,button"))c.disabled=true;$("#volume-calc").disabled=true;feedback.textContent="Acesso somente para consulta.";}
 toggle();map();renderHistory();
}
