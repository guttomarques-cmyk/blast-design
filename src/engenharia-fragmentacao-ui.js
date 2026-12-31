import { validateCalibration, analyzeFragments, classifyFragment, equivalentDiameterCm, FRAGMENTATION_ENGINE_VERSION } from "./engenharia-fragmentacao-engine.js";
import { preparePhotoEvidence, storedPhotoEvidence, loadPhotoImage, resolveReportPhoto } from "./fragmentation-photo-evidence.js";
import { checkFragmentationAI, segmentRockFragments, FragmentationAIUnavailableError } from "./fragmentation-ai-provider.js";
import { evaluatePhotoValidation, storedPhotoValidation, validationReportLines } from "./fragmentation-validation.js";
import { mountFragmentationValidation } from "./fragmentation-validation-ui.js";
import { MAX_FRAGMENTATION_PHOTOS, photoEligibility, analyzePhotoBatch, summarizePhotoRecords } from "./fragmentation-batch.js";

// about:srcdoc mantém a origem efetiva do documento pai, mas location.origin
// é "null". Use a origem efetiva para a ponte e nunca "*" no postMessage.
const MESSAGE_ORIGIN = window.origin;
const $ = id => document.getElementById(id);
const canvas = $("canvas");
const ctx = canvas.getContext("2d");
let image = null, imageFile = null, imageName = "", mode = null, firstPoint = null, annotations = [], spherePixels = null;
let originalWidth = 0, originalHeight = 0, scaleFactor = 1;
let photos = [], activePhoto = -1, busy = false, loadingPhotos = false;
const MAX_PHOTOS = MAX_FRAGMENTATION_PHOTOS;
let batchController = null;
const photoInput = $("image");
photoInput.multiple = true;
photoInput.parentElement.firstChild.textContent = "Adicionar fotografias da pilha";
const photoControls = document.createElement("div");
photoControls.innerHTML = '<label class="field">Fotografia em revisão<select id="photoSelect"></select></label><div class="actions"><button class="btn secondary" id="removePhoto" type="button">Remover foto selecionada</button><label class="hint"><input id="fillColors" type="checkbox" checked> Preencher contornos com cor</label></div><p class="hint" id="photoSummary" role="status"></p><label class="field">Tipo de fotografia<select id="photoKind"><option value="amostra">Amostra / detalhe</option><option value="panoramica">Panorâmica / documentação</option></select></label><div id="batchOverview" class="batch-overview" aria-label="Situação das fotografias"></div>';
photoInput.parentElement.after(photoControls);
const report = document.createElement("section");
report.id = "multiPhotoReport";
document.body.append(report);
const printStyle = document.createElement("style");
printStyle.textContent = '#multiPhotoReport{display:none} @page{size:A4;margin:12mm} @media print{html:has(body.multi-report){color-scheme:light;background:white}body.multi-report{background:white;color:#111}body.multi-report main.wrap{display:none!important}body.multi-report #multiPhotoReport{display:block;color:#111;background:white;padding:0;font:12px Arial,sans-serif}#multiPhotoReport article{margin-top:12px;break-inside:auto}#multiPhotoReport article + article{break-before:page;page-break-before:always}#multiPhotoReport h2,#multiPhotoReport h3{break-after:avoid;page-break-after:avoid}#multiPhotoReport img{display:block;max-width:100%;max-height:95mm;object-fit:contain;margin:5px auto;break-inside:avoid}#multiPhotoReport h2{font-size:16px}#multiPhotoReport p{line-height:1.5;overflow-wrap:anywhere}}';
document.head.append(printStyle);
let validationPanel = null;
function snapshotPhoto() {
  if (activePhoto < 0 || !photos[activePhoto]) return;
  Object.assign(photos[activePhoto], { image, imageFile, imageName, originalWidth, originalHeight, scaleFactor,
    width: canvas.width, height: canvas.height, annotations, spherePixels,
    sphereCm: $("sphereCm").value, spherePx: $("spherePx").value, aiStatus: $("aiStatus").textContent,
    kind: $("photoKind").value, validationDraft: validationPanel?.read(), validationReview: validationPanel?.getReview() });
}
function refreshPhotoControls() {
  const select = $("photoSelect");
  select.replaceChildren();
  photos.forEach((p,i) => { const option = document.createElement("option"); option.value = String(i); option.textContent = (i+1)+". "+p.imageName; select.append(option); });
  select.value = String(activePhoto);
  select.disabled = busy || loadingPhotos || !photos.length;
  photoInput.disabled = busy || loadingPhotos || photos.length >= MAX_PHOTOS;
  $("removePhoto").disabled = busy || loadingPhotos || activePhoto < 0;
  $("runAI").disabled = busy || loadingPhotos || !photos.length;
  $("runSingleAI").disabled = busy || loadingPhotos || activePhoto < 0;
  $("cancelAI").hidden = !batchController;
  for(const id of ["sphere","fragment","undo","clear","photoKind","sphereCm","spherePx","green","yellow"]) $(id).disabled=busy||loadingPhotos;
  $("batchOverview").replaceChildren();
  const batchRows = photos.map((p,i)=>{
    const fragments=(p.annotations||[]).filter(x=>x.kind==="fragment");
    const calibration=validateCalibration({sphereDiameterCm:p.sphereCm,sphereDiameterPx:p.spherePx});
    const state=p.kind==="panoramica"?"Documentação":({processing:"Processando",success:"IA concluída",failed:"Falha na IA",skipped:"Não analisada",cancelled:"Cancelada"}[p.batchState]||(fragments.length?"Medições registradas":"Pendente"));
    const row=document.createElement("div");row.className="batch-photo-row";
    const name=document.createElement("button");name.type="button";name.className="btn secondary";name.disabled=busy||loadingPhotos;
    name.textContent=(i+1)+". "+p.imageName;name.onclick=()=>{snapshotPhoto();activatePhoto(i);};
    const detail=document.createElement("span");detail.textContent=state+(p.kind!=="panoramica"?(fragments.length?" · "+fragments.length+" contornos":"")+(calibration.valid?" · Calibrada":" · Sem escala"):"");
    if(p.aiStatus)detail.title=p.aiStatus;
    row.append(name,detail);return row;
  });
  $("batchOverview").append(...batchRows);
  $("saveAnalysis").disabled = busy || loadingPhotos;
  $("print").disabled = busy || loadingPhotos;
  $("export").disabled = busy || loadingPhotos;
  $("photoSummary").textContent = photos.length + " de " + MAX_PHOTOS + " fotografias nesta operação. Cada imagem tem escala e medições próprias. Panorâmicas podem ser incluídas só como documentação.";
}
function activatePhoto(index) {
  activePhoto = index;
  const p = photos[index];
  image = p?.image || null; imageFile = p?.imageFile || null; imageName = p?.imageName || "";
  originalWidth = p?.originalWidth || 0; originalHeight = p?.originalHeight || 0; scaleFactor = p?.scaleFactor || 1;
  canvas.width = p?.width || 900; canvas.height = p?.height || 500;
  annotations = p?.annotations || []; spherePixels = p?.spherePixels || null;
  $("sphereCm").value = p?.sphereCm ?? "20"; $("spherePx").value = p?.spherePx ?? "";
  $("photoKind").value = p?.kind || "amostra";
  $("aiStatus").textContent = p?.aiStatus || "Selecione uma fotografia.";
  mode = null; firstPoint = null; $("mode").textContent = "Selecione a medição ou a análise automática desta fotografia.";
  refreshPhotoControls(); validationPanel?.load(p?.validationDraft,p?.validationReview); update();
}
$("photoSelect").onchange = () => { if (busy || loadingPhotos) return; const n = Number($("photoSelect").value); snapshotPhoto(); activatePhoto(n); };
$("removePhoto").onclick = () => { if (busy || loadingPhotos || activePhoto < 0) return; if (!confirm("Remover esta fotografia e suas medições da operação atual?")) return; photos.splice(activePhoto,1); activatePhoto(Math.min(activePhoto, photos.length-1)); };
$("fillColors").onchange = () => draw();
$("photoKind").onchange = () => { update(); };

let projectContext = { projectId: null, projectName: "", records: [] };
const pendingParentRequests = new Map();

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (image) {
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    annotations.forEach((item, index) => {
      const color = item.kind === "sphere" ? "#ffffff" : ({ target: "#35c46a", near_limit: "#f0c541", oversize: "#f05b5b" }[item.category] || "#fff");
      ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.lineJoin = "round";
      if (Array.isArray(item.polygonCanvas) && item.polygonCanvas.length >= 3) {
        ctx.beginPath(); ctx.moveTo(item.polygonCanvas[0].x, item.polygonCanvas[0].y);
        item.polygonCanvas.slice(1).forEach(p => ctx.lineTo(p.x, p.y)); ctx.closePath(); if ($("fillColors").checked && ["target","near_limit","oversize"].includes(item.category) && currentCalibration().valid) { ctx.save(); ctx.globalAlpha = 0.32; ctx.fillStyle = color; ctx.fill(); ctx.restore(); } ctx.save(); ctx.strokeStyle="#101518"; ctx.lineWidth=6; ctx.stroke(); ctx.restore(); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.moveTo(item.x1, item.y1); ctx.lineTo(item.x2, item.y2); ctx.save(); ctx.strokeStyle="#101518"; ctx.lineWidth=6; ctx.stroke(); ctx.restore(); ctx.stroke();
      }
      const labelX = item.midX ?? item.polygonCanvas?.[0]?.x ?? 0;
      const labelY = item.midY ?? item.polygonCanvas?.[0]?.y ?? 0;
      ctx.fillStyle = color; ctx.font = "bold 13px Arial";
      const label=item.kind==="sphere"?"REF":String(index+1);
      ctx.save(); ctx.strokeStyle="#101518"; ctx.lineWidth=4; ctx.strokeText(label,labelX+6,labelY-6); ctx.restore();
      ctx.fillText(label,labelX+6,labelY-6);
    });
  } else {
    ctx.fillStyle = "#9eabb2"; ctx.font = "16px Arial"; ctx.fillText("Selecione uma fotografia para iniciar", 24, 42);
  }
  if (firstPoint) { ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(firstPoint.x, firstPoint.y, 5, 0, Math.PI * 2); ctx.fill(); }
}
function getLimits() { return { greenMaxCm: Number($("green").value), yellowMaxCm: Number($("yellow").value) }; }
function currentCalibration() { return validateCalibration({ sphereDiameterCm: $("sphereCm").value, sphereDiameterPx: $("spherePx").value }); }
function getApparentDiameter(item, calibration) {
  if (!calibration.valid) return null;
  if (Number.isFinite(item.diameterPx)) return item.diameterPx / calibration.pixelsPerCm;
  if (Number.isFinite(item.areaPx2)) return equivalentDiameterCm(item.areaPx2, calibration.pixelsPerCm);
  return null;
}
function update() {
  const calibration = currentCalibration();
  $("calibration").textContent = calibration.valid ? `Escala calculada: ${calibration.pixelsPerCm.toFixed(3)} px/cm.` : calibration.errors.join(" ");
  const fragments = annotations.filter(x => x.kind === "fragment");
  fragments.forEach(item => { item.category = calibration.valid ? classifyFragment(getApparentDiameter(item, calibration), getLimits()) : "unclassified"; });
  const analysis = calibration.valid ? analyzeFragments(fragments, calibration.pixelsPerCm, getLimits()) : null;
  const fmt = value => value == null ? "—" : value.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " cm";
  const metrics = analysis ? [
    ["Fragmentos medidos", analysis.count], ["P50 aparente", fmt(analysis.percentilesAreaProxy.P50)],
    ["P80 aparente", fmt(analysis.percentilesAreaProxy.P80)], ["P90 aparente", fmt(analysis.percentilesAreaProxy.P90)],
    ["Xmáx observado", fmt(analysis.xMaxObservedCm)], ["Escala", calibration.pixelsPerCm.toFixed(2) + " px/cm"]
  ] : [["Fragmentos identificados", fragments.length], ["P50 aparente", "—"], ["P80 aparente", "—"], ["P90 aparente", "—"], ["Xmáx observado", "—"], ["Escala", "—"]];
  $("metrics").innerHTML = metrics.map(([label, value]) => `<div class="metric"><small>${label}</small><strong>${value}</strong></div>`).join("");
  $("annotations").innerHTML = fragments.length ? fragments.map((item, i) => {
    const cm = getApparentDiameter(item, calibration);
    const source = item.source === "ai_instance_segmentation" ? (item.confidence == null ? "IA · confiança não informada" : `IA · ${Math.round(item.confidence * 100)}% confiança`) : "Assistida";
    return `<div class="item"><span>Fragmento ${i + 1}<br><small>${source}${item.reviewRequired ? " · revisar" : ""}</small></span><b>${cm == null ? "Aguardando escala" : fmt(cm)}</b></div>`;
  }).join("") : '<p class="hint">Nenhuma medição registrada.</p>';
  $("feedback").textContent = analysis ? `${analysis.count} fragmento(s) analisado(s). Motor ${FRAGMENTATION_ENGINE_VERSION}. Base estatística: área projetada aparente.` : "Conclua a calibração para visualizar os indicadores.";
  draw(); validationPanel?.refresh();
  snapshotPhoto(); refreshPhotoControls();
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[char]));
}
function renderHistory() {
  const target = $("historyList");
  if (!target) return;
  const records = Array.isArray(projectContext.records) ? projectContext.records : [];
  target.innerHTML = records.length ? records.map((record, index) => {
    const date = record.metadata?.date || record.createdAt?.slice(0, 10) || "Data não informada";
    const project = record.metadata?.project || projectContext.projectName || "Análise independente";
    const bench = record.metadata?.bench || "Bancada não informada";
    const p80 = record.analysis?.percentilesAreaProxy?.P80;
    const measured=(Array.isArray(record.photos)?record.photos:[record]).filter(p=>p.analysis?.count);
    const reviewed=measured.filter(p=>storedPhotoValidation(p,record)?.status==="documentary_reviewed").length;
    return `<div class="item"><span><strong>${escapeHtml(project)} · ${escapeHtml(bench)}</strong><br><small>${escapeHtml(record.metadata?.lithology||"Litologia não informada")} · ${reviewed}/${measured.length} foto(s) medidas com revisão documental<br>${escapeHtml(date)} · ${Array.isArray(record.photos) ? record.photos.length+" fotografias · resultados individuais" : (Number(record.analysis?.count)||0)+" fragmentos · P80 aparente: "+(p80 == null ? "—" : Number(p80).toFixed(1)+" cm")}</small></span><button class="btn secondary" type="button" data-open-record="${index}">Abrir</button></div>`;
  }).join("") : '<p class="hint">Nenhuma análise salva neste escopo.</p>';
  target.querySelectorAll("[data-open-record]").forEach(button => button.addEventListener("click", () => loadSavedRecord(records[Number(button.dataset.openRecord)])));
}
async function loadSavedRecord(record) {
  if (!record || busy || loadingPhotos) return;
  if (photos.length && !confirm("Abrir análise salva e substituir a operação atual?")) return;
  loadingPhotos = true; refreshPhotoControls();
  const metadata = record.metadata || {};
  try {
    ["project","bench","date","crusher","feed","notes"].forEach(key => { if ($(key)) $(key).value = metadata[key] ?? ""; });
    if ($("lithology")) $("lithology").value = metadata.lithology || "Basalto";
    if ($("green")) $("green").value = record.limits?.greenMaxCm ?? 40;
    if ($("yellow")) $("yellow").value = record.limits?.yellowMaxCm ?? 80;
    const stored = Array.isArray(record.photos) && record.photos.length ? record.photos : [record];
    let missing = 0;
    photos = await Promise.all(stored.map(async p => {
      const evidence=storedPhotoEvidence(p);
      let restoredImage=null;
      if (evidence.imageData) {
        try { restoredImage = await loadPhotoImage(evidence.imageData); } catch { /* preserva a cópia */ }
      }
      if (!restoredImage) missing++;
      return {
        ...evidence,image:restoredImage,imageName:p.imageName || "Fotografia sem nome",originalImageSha256:p.originalImageSha256||"",providerQualityFlags:p.providerQualityFlags||[],validationDraft:p.validation?.draft,validationReview:p.validation?.review,
        originalWidth:p.imageDimensions?.width || 0, originalHeight:p.imageDimensions?.height || 0,
        width:p.canvasDimensions?.width || 900,height:p.canvasDimensions?.height || 500,
        annotations:[...(p.referenceAnnotation?.kind==="sphere"?[p.referenceAnnotation]:[]),...(Array.isArray(p.annotations)?p.annotations:[])],
        sphereCm:p.calibration?.sphereDiameterCm ?? 20,spherePx:p.calibration?.sphereDiameterPx ?? "",kind:p.kind || "amostra",
        batchState:p.batchState||null,
        aiStatus:restoredImage ? "Cópia reduzida e medições recuperadas. A reanálise automática requer uma fotografia original." : "Medições recuperadas. A fotografia está indisponível neste registro."
      };
    }));
    photoInput.value = ""; activatePhoto(0);
    $("feedback").textContent = missing ? missing+" fotografia(s) indisponível(is) no histórico. As medições foram preservadas." : "Fotografias e medições recuperadas do histórico.";
  } finally { loadingPhotos=false; refreshPhotoControls(); }
}
function requestParent(type, payload = {}) {
  if (window.parent === window) return Promise.resolve({ ok: false, error: "Abra a Engenharia de Fragmentação por dentro do BLAST DESIGN para acessar o histórico e salvar no projeto." });
  const requestId = "fragmentation-" + Date.now() + "-" + Math.random().toString(36).slice(2);
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      pendingParentRequests.delete(requestId);
      resolve({ ok: false, error: "O aplicativo não respondeu à solicitação. Reabra o módulo e tente novamente." });
    }, 10000);
    pendingParentRequests.set(requestId, message => { clearTimeout(timer); resolve(message); });
    window.parent.postMessage({ type, requestId, ...payload }, MESSAGE_ORIGIN);
  });
}
window.addEventListener("message", event => {
  if (event.origin !== MESSAGE_ORIGIN || event.source !== window.parent) return;
  const message = event.data;
  if (!message || typeof message !== "object") return;
  if (message.type === "fragmentation:init") {
    projectContext = { projectId: message.projectId || null, projectName: message.projectName || "", records: Array.isArray(message.records) ? message.records : [] };
    if (projectContext.projectName) {
      $("project").value = projectContext.projectName;
      $("project").readOnly = true;
    }
    renderHistory(); validationPanel?.refresh();
    return;
  }
  if (message.type === "fragmentation:response" && message.requestId && pendingParentRequests.has(message.requestId)) {
    const resolve = pendingParentRequests.get(message.requestId);
    pendingParentRequests.delete(message.requestId);
    resolve(message);
  }
});
if (window.parent !== window) window.parent.postMessage({ type: "fragmentation:ready" }, MESSAGE_ORIGIN);
else $("historyList").textContent="Abra este módulo por dentro do BLAST DESIGN para consultar e salvar o histórico. É possível analisar, exportar e imprimir nesta página.";
function validationContext() {
  return Object.fromEntries(["project","bench","date","lithology"].map(key=>[key,$(key).value]));
}
function photoRecord(p,limits=getLimits()) {
  const calibration=validateCalibration({sphereDiameterCm:p.sphereCm,sphereDiameterPx:p.spherePx});
  const fragments=(p.annotations||[]).filter(x=>x.kind==="fragment");
  return {imageName:p.imageName,kind:p.kind,batchState:p.batchState||null,...storedPhotoEvidence(p),originalImageSha256:p.originalImageSha256||"",providerQualityFlags:p.providerQualityFlags||[],
    referenceAnnotation:(p.annotations||[]).find(x=>x.kind==="sphere")||null,
    imageDimensions:{width:p.originalWidth,height:p.originalHeight},canvasDimensions:{width:p.width,height:p.height},
    calibration:{sphereDiameterCm:Number(p.sphereCm),sphereDiameterPx:Number(p.spherePx),pixelsPerCm:calibration.pixelsPerCm},
    annotations:fragments,analysis:calibration.valid&&fragments.length?analyzeFragments(fragments,calibration.pixelsPerCm,limits):null};
}
function currentValidationInput() {
  const p=photos[activePhoto];
  if(!p)return null;
  const current={...p,imageName,originalWidth,originalHeight,width:canvas.width,height:canvas.height,annotations,
    sphereCm:$("sphereCm").value,spherePx:$("spherePx").value,kind:$("photoKind").value};
  return {photo:photoRecord(current),limits:getLimits(),context:validationContext()};
}
function buildPhotoRecords() {
  snapshotPhoto();
  const limits=getLimits(), context=validationContext();
  return photos.map(p=>{
    const photo=photoRecord(p,limits);
    return {...photo,validation:evaluatePhotoValidation({photo,limits,context,draft:p.validationDraft,review:p.validationReview})};
  });
}
function buildOperationRecord() {
  const records=buildPhotoRecords();
  const first=records.find(p=>p.analysis?.count) || records[0];
  if (!first) return null;
  const { imageData: _primaryPhotoData, ...primary } = first; // evita duplicar a fotografia no JSON
  return {...primary,createdAt:new Date().toISOString(),engineVersion:FRAGMENTATION_ENGINE_VERSION,
    metadata:{project:$("project").value,bench:$("bench").value,date:$("date").value,lithology:$("lithology").value,crusher:$("crusher").value,feed:$("feed").value,notes:$("notes").value},
    limits:getLimits(),photos:records,validationStatus:"preliminary_unvalidated",
    documentaryReviewStatus:records.filter(p=>p.analysis?.count).length && records.filter(p=>p.analysis?.count).every(p=>p.validation.status==="documentary_reviewed")?"documentary_reviewed":"preliminary_unvalidated",
    batchSummary:summarizePhotoRecords(records),analysisScope:"individual_photo_only_no_combined_curve"};
}
let pendingSaveId = null;
function saveAnalysis() {
  if (busy || loadingPhotos) return;
  const record=buildOperationRecord();
  if (!record?.photos.some(p=>p.analysis?.count)) { $("feedback").textContent="Calibre e registre pelo menos um fragmento em uma fotografia antes de salvar."; return; }
  // Uma resposta tardia não deve criar um segundo registro ao repetir o envio.
  pendingSaveId ||= "frag-" + (globalThis.crypto?.randomUUID?.() || Date.now()+"-"+Math.random().toString(36).slice(2));
  record._id = pendingSaveId;
  busy = true; refreshPhotoControls();
  $("feedback").textContent = "Salvando análise no histórico do projeto…";
  requestParent("fragmentation:save", { record }).then(result => {
    if (!result.ok) throw new Error(result.error || "Falha ao salvar.");
    const saved = result.record;
    pendingSaveId = null;
    const records = projectContext.records.filter(item => item._id !== saved._id);
    projectContext.records = [saved, ...records];
    renderHistory();
    $("feedback").textContent = result.localOnly ? "Análise salva somente no armazenamento local do ambiente demonstrativo." : result.syncQueued ? "Análise salva neste aparelho; aguardando sincronização com a nuvem." : "Análise salva no histórico do projeto e sincronizada com a nuvem.";
  }).catch(error => {
    $("feedback").textContent = error.message;
  }).finally(() => { busy = false; refreshPhotoControls(); });
}
function distance(a, b) { return Math.hypot(b.x - a.x, b.y - a.y); }
function pointFromEvent(event) {
  const rect = canvas.getBoundingClientRect();
  return { x: (event.clientX - rect.left) * canvas.width / rect.width, y: (event.clientY - rect.top) * canvas.height / rect.height };
}
photoInput.addEventListener("change", async event => {
  if (busy || loadingPhotos) return;
  const files = Array.from(event.target.files || []);
  if (!files.length) return;
  snapshotPhoto(); loadingPhotos = true; refreshPhotoControls();
  const errors = [];
  try {
    for (const file of files) {
      if (photos.length >= MAX_PHOTOS) { errors.push("Limite de "+MAX_PHOTOS+" fotografias alcançado. As primeiras "+MAX_PHOTOS+" foram mantidas; as demais não foram incluídas."); break; }
      if (photos.some(p => p.imageFile && p.imageFile.name === file.name && p.imageFile.size === file.size && p.imageFile.lastModified === file.lastModified)) { errors.push(file.name + ": já adicionada."); continue; }
      const url = URL.createObjectURL(file);
      try {
        let img;
        try { img=await loadPhotoImage(url); }
        catch { img=await loadPhotoImage(await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.onabort=()=>reject(new Error("Leitura cancelada."));reader.readAsDataURL(file);})); }
        const imageData=preparePhotoEvidence(img);
        let originalImageSha256="";
        if(globalThis.crypto?.subtle && file.size<=20*1024*1024) try{originalImageSha256=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer())),b=>b.toString(16).padStart(2,"0")).join("");}catch{/* original continua disponível no aparelho */}
        const w = img.naturalWidth, h = img.naturalHeight;
        const factor = Math.min(1,1200/w,900/h);
        photos.push({image:img,imageData,imageFile:file,imageName:file.name,originalImageSha256,originalWidth:w,originalHeight:h,scaleFactor:factor,
          width:Math.max(1,Math.round(w*factor)),height:Math.max(1,Math.round(h*factor)),annotations:[],sphereCm:"20",spherePx:"",
          kind:"amostra",validationDraft:{source:"unknown",sourceRef:file.name},aiStatus:"Imagem carregada: "+w+" × "+h+" px. A IA pode detectar contornos; os tamanhos dependem da calibração desta foto."});
      } catch { errors.push(file.name + ": não foi possível abrir."); } finally { URL.revokeObjectURL(url); }
    }
  } finally {
    photoInput.value = "";
    loadingPhotos = false;
    activatePhoto(activePhoto >= 0 ? activePhoto : (photos.length ? 0 : -1));
    if (errors.length) $("feedback").textContent = errors.join(" ");
  }
});
async function runAIForPhotos(targets) {
  if (busy || loadingPhotos || !targets.length) return;
  snapshotPhoto();
  const eligible=targets.filter(p=>photoEligibility(p).eligible);
  if(!eligible.length){
    $("batchStatus").textContent="Nenhuma fotografia original adequada para a IA. Confira o formato, tamanho, resolução e tipo de cada imagem.";
    for(const p of targets){p.batchState="skipped";p.aiStatus=photoEligibility(p).reason;}
    activatePhoto(activePhoto);return;
  }
  if(eligible.some(p=>p.annotations?.some(x=>x.kind==="fragment")) &&
    !confirm("A IA será executada em "+eligible.length+" foto(s). Medições existentes serão substituídas somente se a respectiva foto retornar fragmentos válidos. Continuar?"))return;
  busy=true;batchController=new AbortController();const signal=batchController.signal;
  const original=activePhoto;
  refreshPhotoControls();
  $("batchStatus").textContent="Verificando acesso e disponibilidade da IA para "+eligible.length+" fotografia(s)…";
  try{
    const auth=await requestParent("fragmentation:auth");
    if(signal.aborted)return;
    if(!auth?.ok||!auth.accessToken)throw new FragmentationAIUnavailableError(auth?.error||"Entre no BLAST DESIGN para acessar a IA.");
    const health=await checkFragmentationAI({accessToken:auth.accessToken,commercialScope:auth.commercialScope});
    if(signal.aborted)return;
    if(!health.available)throw new FragmentationAIUnavailableError(health.reason||"Modelo de IA indisponível.");
    const summary=await analyzePhotoBatch(targets,{
      signal,
      segment:(file,metadata,signal)=>segmentRockFragments(file,{accessToken:auth.accessToken,commercialScope:auth.commercialScope,metadata,signal}),
      onProgress:progress=>{
        $("batchStatus").textContent="Lote: "+(progress.completed+progress.failed+progress.skipped)+" de "+progress.total+" finalizadas · "+progress.completed+" concluídas · "+progress.failed+" falhas · "+progress.skipped+" não processadas"+(progress.photo?.batchState==="processing"?" · Analisando "+progress.photo.imageName:"");
        refreshPhotoControls();
      }
    });
    $("batchStatus").textContent="Lote finalizado: "+summary.completed+" de "+summary.total+" foto(s) analisada(s) pela IA, "+summary.failed+" falha(s), "+summary.skipped+" não processada(s) e "+summary.cancelled+" cancelada(s). Confira os contornos e a escala individual; fotos com falha podem ser analisadas novamente.";
  }catch(error){
    $("batchStatus").textContent="Não foi possível iniciar a IA: "+String(error?.message||error)+". Nenhuma medição foi descartada.";
  }finally{
    if(signal.aborted && !$("batchStatus").textContent.startsWith("Lote finalizado"))$("batchStatus").textContent="Análise cancelada. Resultados já concluídos foram preservados.";
    busy=false;batchController=null;activatePhoto(original);
  }
}
$("runAI").onclick=()=>runAIForPhotos([...photos]);
$("runSingleAI").onclick=()=>runAIForPhotos(photos[activePhoto]?[photos[activePhoto]]:[]);
$("cancelAI").onclick=()=>batchController?.abort();
$("sphere").onclick = () => { mode = "sphere"; firstPoint = null; $("mode").textContent = "Modo esfera: clique nas duas extremidades do diâmetro aparente da esfera."; };
$("fragment").onclick = () => { mode = "fragment"; firstPoint = null; $("mode").textContent = "Medição assistida: clique nas duas extremidades do eixo medido de cada fragmento."; };
canvas.addEventListener("click", event => {
  if (!image || !mode || busy || loadingPhotos) return;
  const point = pointFromEvent(event);
  if (!firstPoint) { firstPoint = point; draw(); return; }
  const diameterPx = distance(firstPoint, point);
  const midX = (firstPoint.x + point.x) / 2, midY = (firstPoint.y + point.y) / 2;
  if (mode === "sphere") {
    spherePixels = diameterPx; $("spherePx").value = diameterPx.toFixed(2);
    annotations = annotations.filter(item => item.kind !== "sphere");
    annotations.unshift({ kind: "sphere", diameterPx, midX, midY, x1: firstPoint.x, y1: firstPoint.y, x2: point.x, y2: point.y });
    $("mode").textContent = `Esfera medida: ${diameterPx.toFixed(1)} px. Confira se a referência está no mesmo plano aproximado da pilha.`;
  } else {
    const calibration = currentCalibration();
    const cm = calibration.valid ? diameterPx / calibration.pixelsPerCm : null;
    const category = cm == null ? "unclassified" : classifyFragment(cm, getLimits());
    annotations.push({ kind: "fragment", diameterPx, midX, midY, x1: firstPoint.x, y1: firstPoint.y, x2: point.x, y2: point.y, category, source: "manual_assisted" });
    $("mode").textContent = `Fragmento registrado: ${cm == null ? diameterPx.toFixed(1) + " px" : cm.toFixed(1) + " cm"}.`;
  }
  firstPoint = null; update();
});
$("undo").onclick = () => { if (busy || loadingPhotos) return; annotations.pop(); firstPoint = null; update(); };
$("clear").onclick = () => { if (busy || loadingPhotos) return; annotations = []; firstPoint = null; $("spherePx").value = ""; if(photos[activePhoto]){photos[activePhoto].batchState=null; $("aiStatus").textContent="Medições limpas. Fotografia disponível para nova análise.";} update(); };
["sphereCm", "spherePx", "green", "yellow"].forEach(id => $(id).addEventListener("input", update));
$("saveAnalysis").onclick = saveAnalysis;
$("export").onclick = () => {
  if (busy || loadingPhotos) return;
  const record=buildOperationRecord();
  if (!record) { $("feedback").textContent="Adicione fotografias antes de exportar."; return; }
  const blob=new Blob([JSON.stringify(record,null,2)],{type:"application/json"});
  const link=document.createElement("a"); link.href=URL.createObjectURL(blob); link.download="analise-fragmentacao.json"; link.click(); setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  $("feedback").textContent="Análise JSON exportada com as cópias disponíveis. Preserve também os arquivos originais.";
};
function reportText(parent,tag,value) { const el=document.createElement(tag);el.textContent=value;parent.append(el);return el; }
$("print").onclick = async () => {
  if (busy || loadingPhotos) return;
  const record=buildOperationRecord();
  if (!record) { $("fragmentation-report-feedback").textContent="Adicione ou abra uma análise antes de imprimir.";return; }
  busy=true; refreshPhotoControls();
  report.replaceChildren();
  reportText(report,"h1","BLAST DESIGN · Relatório de fragmentação");
  reportText(report,"p",["Cliente / projeto: "+record.metadata.project,"Bancada: "+record.metadata.bench,"Data: "+record.metadata.date,"Litologia: "+record.metadata.lithology,"Britador: "+record.metadata.crusher,"Observações: "+record.metadata.notes].join(" | "));
  reportText(report,"p","Fotografias: "+record.photos.length+" · Verde: até "+record.limits.greenMaxCm+" cm; amarelo: acima do desejado até "+record.limits.yellowMaxCm+" cm; vermelho: acima desse limite.");
  reportText(report,"p","Resumo do lote: "+record.batchSummary.measured+" amostra(s) com medidas calibradas de "+record.batchSummary.samples+" amostra(s); "+record.batchSummary.panoramic+" panorâmica(s) documentais; "+record.batchSummary.failed+" falha(s) na IA. As fotos são avaliadas individualmente.");
  reportText(report,"p","Resultados preliminares por imagem, ponderados pela área aparente. Não representam distribuição mássica ou a totalidade da pilha. Não foram somados entre imagens devido ao risco de sobreposição e diferenças de escala.");
  const old=activePhoto;
  const fmt=v=>v==null?"—":Number(v).toFixed(1)+" cm";
  const pendingImages=[];
  try {
  record.photos.forEach((p,i)=>{
    const section=document.createElement("article");report.append(section);
    reportText(section,"h2","Fotografia "+(i+1)+" · "+p.imageName+" · "+(p.kind==="panoramica"?"Panorâmica":"Amostra / detalhe"));
    if (photos[i].image) {
      activatePhoto(i);
      let overlay=null;
      try { overlay=canvas.toDataURL("image/jpeg",0.85); } catch { /* indica indisponibilidade somente deste anexo */ }
      for(const [label,src] of [["Fotografia de referência (cópia reduzida)",p.imageData],["Segmentada / medições",overlay]]) {
        reportText(section,"h3",label);
        const slot=document.createElement("div");section.append(slot);
        pendingImages.push(resolveReportPhoto(src).then(({image,available})=>{
          if(available){image.alt=label;slot.append(image);}
          else reportText(slot,"p","Imagem indisponível para impressão. As medições e os demais anexos foram preservados.");
        }));
      }
    } else reportText(section,"p","Fotografia indisponível no histórico; as medições registradas foram preservadas.");
    if (p.analysis?.count) {
      const q=p.analysis.percentilesAreaProxy;
      reportText(section,"p","Fragmentos medidos: "+p.analysis.count+" | P20: "+fmt(q.P20)+" | P50: "+fmt(q.P50)+" | P80: "+fmt(q.P80)+" | P90: "+fmt(q.P90)+" | Máximo: "+fmt(p.analysis.xMaxObservedCm));
      reportText(section,"p",p.analysis.byClass.map(c=>({target:"Verde",near_limit:"Amarelo",oversize:"Vermelho"}[c.category])+": "+c.count+" fragmentos; "+(c.areaProxyPercent==null?"—":c.areaProxyPercent.toFixed(1)+"%")+" da área aparente").join(" | "));
    } else reportText(section,"p","Sem medição quantitativa validamente calibrada. "+(p.annotations?.length||0)+" contorno(s) registrado(s); confira a escala ou utilize como registro fotográfico.");
    reportText(section,"h3","Validação documental por fotografia");
    if(p.originalImageSha256) reportText(section,"p","SHA-256 do arquivo original: "+p.originalImageSha256+" (identificação do arquivo, não certificação).");
    for(const line of validationReportLines(p.validation)) reportText(section,"p",line);
  });
  activatePhoto(old);
  await Promise.all(pendingImages);
  document.body.classList.add("multi-report");
  window.print();
  } catch(error) {
    activatePhoto(old);report.replaceChildren();document.body.classList.remove("multi-report");
    $("fragmentation-report-feedback").textContent="Não foi possível preparar todas as imagens do PDF: "+error.message+". Tente novamente.";
  } finally { busy=false;refreshPhotoControls(); }
};
window.addEventListener("afterprint",()=>{document.body.classList.remove("multi-report");report.replaceChildren();});
validationPanel=mountFragmentationValidation($("fragmentation-validation"),{getInput:currentValidationInput});
["project","bench","date","lithology"].forEach(id=>$(id).addEventListener("input",()=>validationPanel?.refresh()));
refreshPhotoControls();draw();update();


