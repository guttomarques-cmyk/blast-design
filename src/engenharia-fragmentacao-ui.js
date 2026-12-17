import { validateCalibration, analyzeFragments, classifyFragment, equivalentDiameterCm, FRAGMENTATION_ENGINE_VERSION } from "./engenharia-fragmentacao-engine.js";
import { assessImageForInference, checkFragmentationAI, segmentRockFragments, FragmentationAIUnavailableError } from "./fragmentation-ai-provider.js";

const $ = id => document.getElementById(id);
const canvas = $("canvas");
const ctx = canvas.getContext("2d");
let image = null, imageFile = null, imageName = "", mode = null, firstPoint = null, annotations = [], spherePixels = null;
let originalWidth = 0, originalHeight = 0, scaleFactor = 1;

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
    const source = item.source === "ai_instance_segmentation" ? `IA · ${Math.round((item.confidence ?? 0) * 100)}% confiança` : "Assistida";
    return `<div class="item"><span>Fragmento ${i + 1}<br><small>${source}${item.reviewRequired ? " · revisar" : ""}</small></span><b>${cm == null ? "Aguardando escala" : fmt(cm)}</b></div>`;
  }).join("") : '<p class="hint">Nenhuma medição registrada.</p>';
  $("feedback").textContent = analysis ? `${analysis.count} fragmento(s) analisado(s). Motor ${FRAGMENTATION_ENGINE_VERSION}. Base estatística: área projetada aparente.` : "Conclua a calibração para visualizar os indicadores.";
  draw();
}
function distance(a, b) { return Math.hypot(b.x - a.x, b.y - a.y); }
function pointFromEvent(event) {
  const rect = canvas.getBoundingClientRect();
  return { x: (event.clientX - rect.left) * canvas.width / rect.width, y: (event.clientY - rect.top) * canvas.height / rect.height };
}
$("image").addEventListener("change", event => {
  const file = event.target.files?.[0]; if (!file) return;
  imageFile = file; imageName = file.name;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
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
  $("runAI").disabled = true;
  $("aiStatus").textContent = "Verificando disponibilidade do serviço de IA…";
  try {
    const health = await checkFragmentationAI();
    if (!health.available) throw new FragmentationAIUnavailableError(health.reason || "Modelo de IA indisponível.");
    $("aiStatus").textContent = `Modelo ${health.modelName || "identificado"} disponível. Processando imagem…`;
    const result = await segmentRockFragments(imageFile, { metadata: { lithology: $("lithology").value, project: $("project").value, bench: $("bench").value } });
    const mapped = result.instances.map(instance => {
      const polygonCanvas = instance.polygon.map(p => ({ x: p.x * scaleFactor, y: p.y * scaleFactor }));
      const areaPx2 = polygonArea(polygonCanvas);
      const midX = polygonCanvas.reduce((s,p)=>s+p.x,0)/polygonCanvas.length;
      const midY = polygonCanvas.reduce((s,p)=>s+p.y,0)/polygonCanvas.length;
      return { kind:"fragment", polygonCanvas, areaPx2, midX, midY, source:"ai_instance_segmentation", confidence:instance.confidence, reviewRequired:instance.reviewRequired, category:"unclassified" };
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
