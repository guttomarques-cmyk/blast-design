// Apresentação e escopo documental: não altera dados de origem ou cálculos técnicos.
export function reportScopeRecords(items, project, projects, module) {
  const records = Array.isArray(items) ? items : [];
  if (!project) return records;
  const uniqueLegacyName = project.nome && (projects || []).filter(p => p.nome === project.nome).length === 1;
  return records.filter(record =>
    record && (record._projectId === project._id ||
      (module === "Bancadas" && uniqueLegacyName && !record._projectId && record.projeto === project.nome)));
}

export function reportPhotos(list, title, escape) {
  if (!Array.isArray(list) || !list.length) return "";
  const valid = list.filter(photo => photo && typeof photo.data === "string" &&
    /^data:image\/(?:jpeg|jpg|png|webp|gif|bmp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(photo.data));
  const gallery = valid.length ? '<div class="photos">' + valid.map((photo, i) =>
    '<figure><img src="' + escape(photo.data) + '" alt="Fotografia anexada"><figcaption>' +
    escape(photo.nome || title + " " + (i + 1)) + '</figcaption></figure>').join("") + '</div>' : "";
  const missing = list.length - valid.length;
  return gallery + (missing ? '<p class="empty">' + missing + ' anexo(s) não disponível(is) para impressão.</p>' : "");
}

export function hasCroquiEvidence(croqui) {
  if (!croqui || typeof croqui !== "object") return false;
  return Boolean(croqui.svg2d || croqui.svg3d || croqui.fotoBancada ||
    ["furos", "itensExplosivos", "fotosCarregamento"].some(key => Array.isArray(croqui[key]) && croqui[key].length) ||
    Object.values(croqui.campos || {}).some(value => value !== "" && value !== null && value !== undefined));
}

export const REPORT_PRINT_CSS = "@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font:11px Arial,sans-serif;color:#20282e;margin:0}header{border-bottom:3px solid #d1a900;padding-bottom:12px;margin-bottom:16px}header .brand{font-size:12px;font-weight:bold;letter-spacing:2px;color:#8b6d00}h1{font-size:22px;margin:6px 0}h2{font-size:16px;border-bottom:1px solid #c5ccd0;padding-bottom:6px;margin:18px 0 10px;color:#20282e}h3{font-size:12px;margin:10px 0 6px}h2,h3{break-after:avoid-page;page-break-after:avoid}.record{border-top:1px solid #cbd1d5;padding:8px 0;margin:10px 0;break-inside:auto}.data-table{width:100%;border-collapse:collapse;margin:6px 0 12px;table-layout:fixed}.data-table thead{display:table-header-group}.data-table tr{break-inside:avoid;page-break-inside:avoid}.data-table th,.data-table td{border:1px solid #d0d6d9;padding:5px;text-align:left;vertical-align:top;overflow-wrap:anywhere}.data-table th{width:32%;background:#eef1f2}.data-table thead th{background:#e1e6e8}.photos{display:block;margin:10px 0}.photos figure{display:inline-block;vertical-align:top;width:48%;margin:0 1% 10px 0;break-inside:avoid;page-break-inside:avoid}.photos img{width:100%;height:auto;max-height:92mm;object-fit:contain;border:1px solid #cbd1d5}.photos figcaption{font-size:8px;color:#58636a;margin-top:4px}.drawing{border:1px solid #bbc2c7;background:#171c20;padding:5px;margin:10px 0;break-inside:avoid}.drawing svg{width:100%;max-height:125mm}.holes{font-size:7px}.holes th,.holes td{padding:3px}.empty{color:#69747a;font-style:italic}.conclusion{border:1px solid #cbd1d5;padding:12px;line-height:1.6}.signature{margin-top:18px;page-break-inside:avoid}.footer{margin-top:20px;border-top:1px solid #ccd2d5;padding-top:8px;font-size:8px;color:#657078}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}";
