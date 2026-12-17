import { validateCalibration, analyzeFragments, classifyFragment, FRAGMENTATION_ENGINE_VERSION } from "./engenharia-fragmentacao-engine.js";

const $ = id => document.getElementById(id);
const canvas = $("canvas");
const ctx = canvas.getContext("2d");
let image = null, imageName = "", mode = null, firstPoint = null, annotations = [], spherePixels = null;
let originalWidth = 0, originalHeight = 0, scaleFactor = 1;

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (image) {
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    annotations.forEach((item, index) => {
      const color = item.kind === "sphere" ? "#ffffff" : ({ target: "#35c46a", near_limit: "#f0c541", oversize: "#f05b5b" }[item.category] || "#fff");
      ctx.strokeStyle = color; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(item.x1, item.y1); ctx.lineTo(item.x2, item.y2); ctx.stroke();
      ctx.fillStyle = color; ctx.font = "bold 13px Arial"; ctx.fillText(item.kind === "sphere" ? "REF" : String(index), item.midX + 6, item.midY - 6);
    });
  } else {
    ctx.fillStyle = "#9eabb2"; ctx.font = "16px Arial"; ctx.fillText("Selecione uma fotografia para iniciar", 24, 42);
  }
  if (firstPoint) { ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(firstPoint.x, firstPoint.y, 5, 0, Math.PI * 2); ctx.fill(); }
}
function getLimits() { return { greenMaxCm: Number($("green").value), yellowMaxCm: Number($("yellow").value) }; }
function currentCalibration() { return validateCalibration({ sphereDiameterCm: $("sphereCm").value, sphereDiameterPx: $("spherePx").value }); }
function update() {
  const calibration = currentCalibration();
  $("calibration").textContent = calibration.valid ? `Escala calculada: ${calibration.pixelsPerCm.toFixed(3)} px/cm.` : calibration.errors.join(" ");
  const analysis = calibration.valid ? analyzeFragments(annotations.filter(x => x.kind === "fragment"), calibration.pixelsPerCm, getLimits()) : null;
  if (calibration.valid) annotations.filter(x => x.kind === "fragment").forEach(item => { item.category = classifyFragment(item.diameterPx / calibration.pixelsPerCm, getLimits()); });
  const fmt = value => value == null ? "—" : value.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " cm";
  const metrics = analysis ? [
    ["Fragmentos medidos", analysis.count], ["P50 aparente", fmt(analysis.percentilesAreaProxy.P50)],
    ["P80 aparente", fmt(analysis.percentilesAreaProxy.P80)], ["P90 aparente", fmt(analysis.percentilesAreaProxy.P90)],
    ["Xmáx observado", fmt(analysis.xMaxObservedCm)], ["Escala", calibration.pixelsPerCm.toFixed(2) + " px/cm"]
  ] : [["Fragmentos medidos", annotations.filter(x => x.kind === "fragment").length], ["P50 aparente", "—"], ["P80 aparente", "—"], ["P90 aparente", "—"], ["Xmáx observado", "—"], ["Escala", "—"]];
  $("metrics").innerHTML = metrics.map(([label, value]) => `<div class="metric"><small>${label}</small><strong>${value}</strong></div>`).join("");
  $("annotations").innerHTML = annotations.filter(x => x.kind === "fragment").length ? annotations.filter(x => x.kind === "fragment").map((item, i) => {
    const cm = calibration.valid ? item.diameterPx / calibration.pixelsPerCm : null;
    return `<div class="item"><span>Fragmento ${i + 1}</span><b>${cm == null ? item.diameterPx.toFixed(1) + " px" : fmt(cm)}</b></div>`;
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
  imageName = file.name;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    image = img; originalWidth = img.naturalWidth; originalHeight = img.naturalHeight;
    scaleFactor = Math.min(1, 1200 / originalWidth, 900 / originalHeight);
    canvas.width = Math.max(1, Math.round(originalWidth * scaleFactor));
    canvas.height = Math.max(1, Math.round(originalHeight * scaleFactor));
    annotations = []; spherePixels = null; $("spherePx").value = ""; draw(); update(); URL.revokeObjectURL(url);
  };
  img.onerror = () => { $("feedback").textContent = "Não foi possível abrir a imagem."; URL.revokeObjectURL(url); };
  img.src = url;
});
$("sphere").onclick = () => { mode = "sphere"; firstPoint = null; $("mode").textContent = "Modo esfera: clique nas duas extremidades do diâmetro aparente da esfera."; };
$("fragment").onclick = () => { mode = "fragment"; firstPoint = null; $("mode").textContent = "Modo fragmentos: clique nas duas extremidades do eixo medido de cada fragmento."; };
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
    annotations.push({ kind: "fragment", diameterPx, midX, midY, x1: firstPoint.x, y1: firstPoint.y, x2: point.x, y2: point.y, category });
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
