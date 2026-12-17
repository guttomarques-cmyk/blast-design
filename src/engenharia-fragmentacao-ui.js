import { validateCalibration, analyzeFragments, classifyFragment, equivalentDiameterCm, FRAGMENTATION_ENGINE_VERSION } from "./engenharia-fragmentacao-engine.js";
import { assessImageForInference, checkFragmentationAI, segmentRockFragments, FragmentationAIUnavailableError } from "./fragmentation-ai-provider.js";

const $ = id => document.getElementById(id);
const canvas = $("canvas");
const ctx = canvas.getContext("2d");
let image = null, imageFile = null, imageName = "", mode = null, firstPoint = null, annotations = [], spherePixels = null;
let originalWidth = 0, originalHeight = 0, scaleFactor = 1;
let projectContext = { projectId: null, projectName: "", records: [] };
const pendingParentRequests = new Map();

function polygonArea(points) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) / 2;
}
function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (image) {
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    annotations.forEach((item, index) => {
      const color = item.kind === "sphere" ? "#ffffff" : ({ target: "#35c46a", near_limit: "#f0c541", oversize: "#f05b5b" }[item.category] || "#fff");
      ctx.strokeStyle = color; ctx.lineWidth = 3;
      if (Array.isArray(item.polygonCanvas) && item.polygonCanvas.length >= 3) {
        ctx.beginPath(); ctx.moveTo(item.polygonCanvas[0].x, item.polygonCanvas[0].y);
        item.polygonCanvas.slice(1).forEach(p => ctx.lineTo(p.x, p.y)); ctx.closePath(); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.moveTo(item.x1, item.y1); ctx.lineTo(item.x2, item.y2); ctx.stroke();
      }
      const labelX = item.midX ?? item.polygonCanvas?.[0]?.x ?? 0;
      const labelY = item.midY ?? item.polygonCanvas?.[0]?.y ?? 0;
      ctx.fillStyle = color; ctx.font = "bold 13px Arial";
      ctx.fillText(item.kind === "sphere" ? "REF" : String(index + 1), labelX + 6, labelY - 6);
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
  if (calibration.valid) fragments.forEach(item => { item.category = classifyFragment(getApparentDiameter(item, calibration), getLimits()); });
  const analysis = calibration.valid ? analyzeFragments(fragments, calibration.pixelsPerCm, getLimits()) : null;
  const fmt = value => value == null ? "—" : value.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " cm";
  const metrics = analysis ? [
    ["Fragmentos medidos", analysis.count], ["P50 aparente", fmt(analysis.percentilesAreaProxy.P50)],
    ["P80 aparente", fmt(analysis.percentilesAreaProxy.P80)], ["P90 aparente", fmt(analysis.percentilesAreaProxy.P90)],
    ["Xmáx observado", fmt(analysis.xMaxObservedCm)], ["Escala", calibration.pixelsPerCm.toFixed(2) + " px/cm"]
  ] : [["Fragmentos medidos", fragments.length], ["P50 aparente", "—"], ["P80 aparente", "—"], ["P90 aparente", "—"], ["Xmáx observado", "—"], ["Escala", "—"]];
  $("metrics").innerHTML = metrics.map(([label, value]) => `<div class="metric"><small>${label}</small><strong>${value}</strong></div>`).join("");
  $("annotations").innerHTML = fragments.length ? fragments.map((item, i) => {
    const cm = getApparentDiameter(item, calibration);
    const source = item.source === "ai_instance_segmentation" ? (item.confidence == null ? "IA · confiança não informada" : `IA · ${Math.round(item.confidence * 100)}% confiança`) : "Assistida";
    return `<div class="item"><span>Fragmento ${i + 1}<br><small>${source}${item.reviewRequired ? " · revisar" : ""}</small></span><b>${cm == null ? "Aguardando escala" : fmt(cm)}</b></div>`;
  }).join("") : '<p class="hint">Nenhuma medição registrada.</p>';
  $("feedback").textContent = analysis ? `${analysis.count} fragmento(s) analisado(s). Motor ${FRAGMENTATION_ENGINE_VERSION}. Base estatística: área projetada aparente.` : "Conclua a calibração para visualizar os indicadores.";
  draw();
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
    return `<div class="item"><span><strong>${escapeHtml(project)} · ${escapeHtml(bench)}</strong><br><small>${escapeHtml(date)} · ${Number(record.analysis?.count)||0} fragmentos · P80 aparente: ${p80 == null ? "—" : Number(p80).toFixed(1)+" cm"}</small></span><button class="btn secondary" type="button" data-open-record="${index}">Abrir</button></div>`;
  }).join("") : '<p class="hint">Nenhuma análise salva neste escopo.</p>';
  target.querySelectorAll("[data-open-record]").forEach(button => button.addEventListener("click", () => loadSavedRecord(records[Number(button.dataset.openRecord)])));
}
function loadSavedRecord(record) {
  if (!record) return;
  const metadata = record.metadata || {};
  ["project","bench","date","crusher","feed","notes"].forEach(key => { if ($(key)) $(key).value = metadata[key] ?? ""; });
  if ($("lithology")) $("lithology").value = metadata.lithology || "Basalto";
  if ($("green")) $("green").value = record.limits?.greenMaxCm ?? 40;
  if ($("yellow")) $("yellow").value = record.limits?.yellowMaxCm ?? 80;
  if ($("sphereCm")) $("sphereCm").value = record.calibration?.sphereDiameterCm ?? 20;
  if ($("spherePx")) $("spherePx").value = record.calibration?.sphereDiameterPx ?? "";
  image = null; imageFile = null; imageName = record.imageName || "";
  originalWidth = 0; originalHeight = 0; scaleFactor = 1;
  annotations = Array.isArray(record.annotations) ? record.annotations : [];
  $("image").value = "";
  $("aiStatus").textContent = "Análise recuperada do histórico. A fotografia original não está anexada nesta versão; selecione novamente a imagem para visualizar os contornos.";
  update();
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
    window.parent.postMessage({ type, requestId, ...payload }, location.origin);
  });
}
window.addEventListener("message", event => {
  if (event.origin !== location.origin || event.source !== window.parent) return;
  const message = event.data;
  if (!message || typeof message !== "object") return;
  if (message.type === "fragmentation:init") {
    projectContext = { projectId: message.projectId || null, projectName: message.projectName || "", records: Array.isArray(message.records) ? message.records : [] };
    if (projectContext.projectName) {
      $("project").value = projectContext.projectName;
      $("project").readOnly = true;
    }
    renderHistory();
    return;
  }
  if (message.type === "fragmentation:response" && message.requestId && pendingParentRequests.has(message.requestId)) {
    const resolve = pendingParentRequests.get(message.requestId);
    pendingParentRequests.delete(message.requestId);
    resolve(message);
  }
});
window.parent.postMessage({ type: "fragmentation:ready" }, location.origin);
function saveAnalysis() {
  const calibration = currentCalibration();
  if (!calibration.valid) { $("feedback").textContent = calibration.errors.join(" "); return; }
  const fragments = annotations.filter(item => item.kind === "fragment");
  if (!fragments.length) { $("feedback").textContent = "Registre ou segmente ao menos um fragmento antes de salvar."; return; }
  const analysis = analyzeFragments(fragments, calibration.pixelsPerCm, getLimits());
  const record = {
    createdAt: new Date().toISOString(),
    metadata: { project: $("project").value, bench: $("bench").value, date: $("date").value, lithology: $("lithology").value, crusher: $("crusher").value, feed: $("feed").value, notes: $("notes").value },
    imageName,
    imageAttachmentStatus: "original_photo_not_stored",
    imageDimensions: { width: originalWidth || null, height: originalHeight || null },
    calibration: { sphereDiameterCm: Number($("sphereCm").value), sphereDiameterPx: Number($("spherePx").value), pixelsPerCm: calibration.pixelsPerCm },
    limits: getLimits(), annotations: fragments, analysis,
    validationStatus: "preliminary_unvalidated"
  };
  const button = $("saveAnalysis");
  button.disabled = true;
  $("feedback").textContent = "Salvando análise no histórico do projeto…";
  requestParent("fragmentation:save", { record }).then(result => {
    if (!result.ok) throw new Error(result.error || "Falha ao salvar.");
    const saved = result.record;
    const records = projectContext.records.filter(item => item._id !== saved._id);
    projectContext.records = [saved, ...records];
    renderHistory();
    $("feedback").textContent = result.localOnly ? "Análise salva somente no armazenamento local do ambiente demonstrativo." : result.syncQueued ? "Análise salva neste aparelho; aguardando sincronização com a nuvem." : "Análise salva no histórico do projeto e sincronizada com a nuvem.";
  }).catch(error => {
    $("feedback").textContent = error.message;
  }).finally(() => { button.disabled = false; });
}
function distance(a, b) { return Math.hypot(b.x - a.x, b.y - a.y); }
function pointFromEvent(event) {
  const rect = canvas.getBoundingClientRect();
  return { x: (event.clientX - rect.left) * canvas.width / rect.width, y: (event.clientY - rect.top) * canvas.height / rect.height };
}
$("image").addEventListener("change", event => {
  const file = event.target.files?.[0]; if (!file) return;
  imageFile = file; imageName = file.name; image = null;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    if (imageFile !== file) { URL.revokeObjectURL(url); return; }
    image = img; originalWidth = img.naturalWidth; originalHeight = img.naturalHeight;
    scaleFactor = Math.min(1, 1200 / originalWidth, 900 / originalHeight);
    canvas.width = Math.max(1, Math.round(originalWidth * scaleFactor));
    canvas.height = Math.max(1, Math.round(originalHeight * scaleFactor));
    annotations = []; spherePixels = null; $("spherePx").value = "";
    $("aiStatus").textContent = `Imagem carregada: ${originalWidth} × ${originalHeight} px. Calibre a esfera antes de analisar.`;
    draw(); update(); URL.revokeObjectURL(url);
  };
  img.onerror = () => { $("feedback").textContent = "Não foi possível abrir a imagem."; URL.revokeObjectURL(url); };
  img.src = url;
});
$("runAI").onclick = async () => {
  if (!imageFile || !image) { $("aiStatus").textContent = "Selecione uma fotografia antes de iniciar a análise."; return; }
  const calibration = currentCalibration();
  if (!calibration.valid) { $("aiStatus").textContent = "Calibre primeiro a esfera de referência para converter pixels em centímetros."; return; }
  const quality = assessImageForInference({ type: imageFile.type, size: imageFile.size, width: originalWidth, height: originalHeight });
  if (!quality.eligible) { $("aiStatus").textContent = quality.errors.join(" "); return; }
  const currentFile = imageFile;
  const dimensions = { imageWidth: originalWidth, imageHeight: originalHeight };
  $("runAI").disabled = true;
  $("aiStatus").textContent = "Verificando disponibilidade do serviço de IA…";
  try {
    const auth = await requestParent("fragmentation:auth");
    if (!auth?.ok || !auth.accessToken) throw new FragmentationAIUnavailableError(auth?.error || "Abra o módulo pelo BLAST DESIGN e entre com uma conta administrativa.");
    const health = await checkFragmentationAI({ accessToken: auth.accessToken });
    if (!health.available) throw new FragmentationAIUnavailableError(health.reason || "Modelo de IA indisponível.");
    $("aiStatus").textContent = `Configuração ${health.modelName || "do SAM 3"} detectada. Testando conexão e processando imagem…`;
    const result = await segmentRockFragments(currentFile, { accessToken: auth.accessToken, metadata: dimensions });
    if (imageFile !== currentFile || !image) {
      $("aiStatus").textContent = "A fotografia mudou durante a análise. Execute a IA novamente.";
      return;
    }
    if (!result.instances.length) {
      $("aiStatus").textContent = `O modelo ${result.modelName} respondeu, mas não retornou fragmentos válidos. As medições existentes foram preservadas. ${result.imageQuality.flags.join(" ")}`;
      return;
    }
    const mapped = result.instances.map(instance => {
      const polygonCanvas = instance.polygon.map(p => ({ x: p.x * scaleFactor, y: p.y * scaleFactor }));
      const areaPx2 = polygonArea(polygonCanvas);
      const midX = polygonCanvas.reduce((s,p)=>s+p.x,0)/polygonCanvas.length;
      const midY = polygonCanvas.reduce((s,p)=>s+p.y,0)/polygonCanvas.length;
      return { kind:"fragment", polygonCanvas, areaPx2, midX, midY, source:"ai_instance_segmentation", modelName:result.modelName, modelVersion:result.modelVersion, inferenceId:result.inferenceId, confidence:instance.confidence, reviewRequired:instance.reviewRequired, category:"unclassified" };
    });
    annotations = annotations.filter(x => x.kind === "sphere").concat(mapped);
    update();
    $("aiStatus").textContent = `Análise preliminar concluída com ${result.modelName} v${result.modelVersion}: ${result.summary.detectedCount} fragmentos identificados; ${result.summary.reviewCount} precisam de revisão. ${result.imageQuality.flags.join(" ")}`;
  } catch (error) {
    $("aiStatus").textContent = error instanceof FragmentationAIUnavailableError
      ? `${error.message} A medição assistida está disponível abaixo.`
      : `Não foi possível concluir a análise automática: ${error.message}`;
  } finally {
    $("runAI").disabled = false;
  }
};
$("sphere").onclick = () => { mode = "sphere"; firstPoint = null; $("mode").textContent = "Modo esfera: clique nas duas extremidades do diâmetro aparente da esfera."; };
$("fragment").onclick = () => { mode = "fragment"; firstPoint = null; $("mode").textContent = "Medição assistida: clique nas duas extremidades do eixo medido de cada fragmento."; };
canvas.addEventListener("click", event => {
  if (!image || !mode) return;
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
$("undo").onclick = () => { annotations.pop(); firstPoint = null; update(); };
$("clear").onclick = () => { annotations = []; firstPoint = null; $("spherePx").value = ""; update(); };
["sphereCm", "spherePx", "green", "yellow"].forEach(id => $(id).addEventListener("input", update));
$("saveAnalysis").onclick = saveAnalysis;
$("export").onclick = () => {
  const calibration = currentCalibration();
  if (!calibration.valid) { $("feedback").textContent = calibration.errors.join(" "); return; }
  const analysis = analyzeFragments(annotations.filter(x => x.kind === "fragment"), calibration.pixelsPerCm, getLimits());
  const record = {
    engineVersion: FRAGMENTATION_ENGINE_VERSION, createdAt: new Date().toISOString(),
    metadata: { project: $("project").value, bench: $("bench").value, date: $("date").value, lithology: $("lithology").value, crusher: $("crusher").value, feedOpeningCm: $("feed").value, notes: $("notes").value },
    imageName, calibration: { sphereDiameterCm: Number($("sphereCm").value), sphereDiameterPx: Number($("spherePx").value), pixelsPerCm: calibration.pixelsPerCm },
    limits: getLimits(), annotations: annotations.filter(x => x.kind === "fragment"), analysis,
    validationStatus: "preliminary_unvalidated"
  };
  const blob = new Blob([JSON.stringify(record, null, 2)], { type: "application/json" });
  const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = "analise-fragmentacao.json"; link.click(); URL.revokeObjectURL(link.href);
  $("feedback").textContent = "Análise JSON exportada. Preserve também a fotografia original.";
};
$("print").onclick = () => window.print();
draw(); update();

