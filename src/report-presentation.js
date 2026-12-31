import {isStoredPhoto} from "./record-media.js";
import { scopedRecords } from "./workspace-navigation.js";
import { storedPhotoValidation, validationReportLines } from "./fragmentation-validation.js";
// Apresentação e escopo documental: não altera dados de origem ou cálculos técnicos.
export function reportScopeRecords(items, project, projects, module) {
  return scopedRecords(items,project?._id||null,projects,module);
}

export function reportPhotos(list, title, escape) {
  if (!Array.isArray(list) || !list.length) return "";
  const valid = list.filter(photo => photo && isStoredPhoto(photo.data));
  const gallery = valid.length ? '<div class="photos">' + valid.map((photo, i) =>
    '<figure><img src="' + escape(photo.data) + '" alt="Fotografia anexada"><figcaption>' +
    escape(photo.nome || title + " " + (i + 1)) + '</figcaption></figure>').join("") + '</div>' : "";
  const missing = list.length - valid.length;
  return gallery + (missing ? '<p class="empty">' + missing + ' anexo(s) não disponível(is) para impressão.</p>' : "");
}

// Registros de fragmentação contêm imagens e máscaras; nunca despejar JSON/base64 na tabela.
export function reportFragmentationRecord(record,escape) {
  const m=record?.metadata||{};
  const photos=Array.isArray(record?.photos)&&record.photos.length?record.photos:[record];
  const safe=v=>escape(String(v??"—"));
  const fmt=v=>typeof v==="number"&&Number.isFinite(v)?v.toLocaleString("pt-BR",{maximumFractionDigits:2})+" cm":"—";
  const metadata='<p>Projeto: '+safe(m.project)+' · Bancada: '+safe(m.bench)+' · Data: '+safe(m.date)+' · Litologia: '+safe(m.lithology)+'</p><p>Equipamento: '+safe(m.crusher)+' · Abertura registrada (cm): '+safe(m.feed)+' · Observações: '+safe(m.notes)+'</p>'+
    '<p>Resultados por fotografia, ponderados por área aparente. Não constituem distribuição mássica, certificação de precisão ou liberação operacional.</p>';
  return metadata+photos.map((p,i)=>{
    const q=p?.analysis?.percentilesAreaProxy||{};
    const metrics=p?.analysis?.count?'<p>Fragmentos medidos: '+safe(p.analysis.count)+' · '+["P20","P50","P80","P90"].map(k=>k+": "+fmt(q[k])).join(" · ")+'</p>':'<p>Sem medição quantitativa registrada.</p>';
    const validation=storedPhotoValidation(p,record);
    const evidence=p?.imageData?reportPhotos([{nome:p.imageName||"Fotografia",data:p.imageData}],"Fragmentação",escape):'<p class="empty">Cópia da fotografia não disponível.</p>';
    const provenance='<p>Escala registrada: '+safe(p?.calibration?.sphereDiameterCm)+' cm / '+safe(p?.calibration?.sphereDiameterPx)+' px · Dimensões originais: '+safe(p?.imageDimensions?.width)+' × '+safe(p?.imageDimensions?.height)+' px · Máximo observado: '+fmt(p?.analysis?.xMaxObservedCm)+'</p>'+
      (/^[a-f0-9]{64}$/i.test(p?.originalImageSha256||"")?'<p>SHA-256 do arquivo original: '+safe(p.originalImageSha256)+'</p>':'');
    return '<h3>Fotografia '+(i+1)+' · '+safe(p?.imageName)+'</h3>'+metrics+provenance+evidence+
      validationReportLines(validation).map(line=>'<p>'+safe(line)+'</p>').join("");
  }).join("");
}

export function hasCroquiEvidence(croqui) {
  if (!croqui || typeof croqui !== "object") return false;
  return Boolean((!croqui.croquiLimpo && (croqui.svg2d || croqui.svg3d)) || croqui.fotoBancada ||
    ["furos", "desenho", "itensExplosivos", "fotosCarregamento"].some(key => Array.isArray(croqui[key]) && croqui[key].length) ||
    Object.values(croqui.campos || {}).some(value => value !== "" && value !== null && value !== undefined));
}

export const REPORT_PRINT_CSS = "@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font:11px Arial,sans-serif;color:#20282e;margin:0}header{border-bottom:3px solid #d1a900;padding-bottom:12px;margin-bottom:16px}header .brand{font-size:12px;font-weight:bold;letter-spacing:2px;color:#8b6d00}h1{font-size:22px;margin:6px 0}h2{font-size:16px;border-bottom:1px solid #c5ccd0;padding-bottom:6px;margin:18px 0 10px;color:#20282e}h3{font-size:12px;margin:10px 0 6px}h2,h3{break-after:avoid-page;page-break-after:avoid}.record{border-top:1px solid #cbd1d5;padding:8px 0;margin:10px 0;break-inside:auto}.data-table{width:100%;border-collapse:collapse;margin:6px 0 12px;table-layout:fixed}.data-table thead{display:table-header-group}.data-table tr{break-inside:avoid;page-break-inside:avoid}.data-table th,.data-table td{border:1px solid #d0d6d9;padding:5px;text-align:left;vertical-align:top;overflow-wrap:anywhere}.data-table th{width:32%;background:#eef1f2}.data-table thead th{background:#e1e6e8}.photos{display:block;margin:10px 0}.photos figure{display:inline-block;vertical-align:top;width:48%;margin:0 1% 10px 0;break-inside:avoid;page-break-inside:avoid}.photos img{width:100%;height:auto;max-height:92mm;object-fit:contain;border:1px solid #cbd1d5}.photos figcaption{font-size:10px;color:#434d53;margin-top:5px;overflow-wrap:anywhere}.drawing{border:1px solid #bbc2c7;background:#171c20;padding:5px;margin:10px 0;break-inside:avoid}.drawing .report-drawing-image{display:block;width:100%;height:auto;max-height:125mm;object-fit:contain}.drawing-unavailable{color:#e5e7eb;padding:12px}.holes{font-size:7px}.holes th,.holes td{padding:3px}.empty{color:#69747a;font-style:italic}.conclusion{border:1px solid #cbd1d5;padding:12px;line-height:1.6}.signature{margin-top:18px;page-break-inside:avoid}.footer{margin-top:20px;border-top:1px solid #ccd2d5;padding-top:8px;font-size:8px;color:#657078}@media screen{body{max-width:210mm;margin:0 auto;padding:16px}}.photos figure:only-child{width:100%;margin-right:0}.photos figure:only-child img{max-height:120mm}p,li{orphans:3;widows:3;overflow-wrap:anywhere}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}} .report-print-toolbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;background:#f4f6f7;border:1px solid #c5ccd0;border-radius:6px;margin:0 0 14px}.report-print-toolbar p{font-size:12px;margin:0;flex:1;min-width:180px}.report-print-toolbar button{font:600 13px Arial,sans-serif;background:#d1a900;color:#161b20;border:0;border-radius:4px;padding:10px 14px;cursor:pointer}.report-print-toolbar button:disabled{opacity:.55;cursor:wait}@media print{.report-print-toolbar{display:none!important}}";
