import { COST_FIELDS } from "./engenharia-inteligente-calculos.js";
import { storedPhotoValidation, validationStatusLabel } from "./fragmentation-validation.js";

const str = value => typeof value === "string" ? value.trim() : "";
const numeric = value => (typeof value === "number" || str(value)) && Number.isFinite(Number(value)) ? Number(value) : null;
const positive = value => numeric(value) > 0 ? numeric(value) : null;

// Only compact, recorded measurements are copied; never raw masks, photos,
// predictions or a combined curve inferred from several photographs.
export function fragmentationEvidence(records = [], projectId = null) {
  const result = [];
  if (!projectId) return result;
  for (const record of records) {
    if (record?._projectId !== projectId || !str(record._id)) continue;
    const photos = Array.isArray(record.photos) ? record.photos : [record];
    photos.forEach((photo, index) => {
      const a = photo?.analysis;
      const p = a?.percentilesAreaProxy;
      const count = positive(a?.count);
      const percentiles = [p?.P20, p?.P50, p?.P80, p?.P90].map(positive);
      if (!Number.isInteger(count) || percentiles.some(v => v === null) ||
          percentiles.some((v,i) => i > 0 && v < percentiles[i-1])) return;
      result.push({
        key: JSON.stringify([record._id,index]), recordId: record._id, photoIndex:index,
        projectId, bench:str(record.metadata?.bench), date:str(record.metadata?.date),
        imageName:str(photo.imageName), count, percentilesCm:percentiles,
        basis:"Área projetada aparente, por fotografia; não equivale a distribuição mássica.",
        status:photo.validation ? validationStatusLabel(storedPhotoValidation(photo,record)) : "Preliminar — requer revisão técnica", engineVersion:str(a.engineVersion || record.engineVersion)
      });
    });
  }
  return result;
}

// Historic reports are displayed in selection order, never ranked and never
// treated as operational designs or validated results.
export function recordedAnalyses(records = [], projectId = null) {
  if (!projectId) return [];
  return records.filter(r => r?._projectId === projectId && str(r._id) && str(r.malhaAtual) && r.modo === "bancada")
    .map(r => {
      if(r.economiaAuditada?.version===2){
        const current=r.economiaAuditada.current||{};
        const total=typeof current.total==="number"&&Number.isFinite(current.total)&&current.total>=0?current.total:null;
        const tons=positive(current.tons);
        const basis=[str(current.period),str(current.criterion)].filter(Boolean).join(" · ");
        const perTon=current.complete===true&&total!==null&&tons&&str(current.period)&&str(current.criterion)&&Number.isFinite(total/tons)?total/tons:null;
        return {id:r._id,bench:str(r.bancada),lithology:str(r.litologia),date:str(r.dataAnalise),label:str(r.malhaAtual),basis,tons,total,costPerTon:perTon};
      }
      const values = COST_FIELDS.map(k => numeric(r[k]));
      const complete = values.every(v => v !== null && v >= 0);
      const tons = positive(r.producaoCusto);
      const total = complete ? values.reduce((a,b)=>a+b,0) : null;
      const basis = str(r.premissasCustos);
      return {
        id:r._id, bench:str(r.bancada), lithology:str(r.litologia),
        date:str(r.dataAnalise), label:str(r.malhaAtual),
        basis, tons, total: Number.isFinite(total) ? total : null,
        costPerTon:complete && tons && basis && Number.isFinite(total/tons) ? total/tons : null
      };
    });
}

export function selectRecordedAnalyses(records, ids) {
  return [...new Set(ids.filter(Boolean))].map(id=>records.find(r=>r.id===id)).filter(Boolean);
}

