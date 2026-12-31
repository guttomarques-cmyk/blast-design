import {readSurveyQuality,hasDocumentedVertical} from "./survey-quality.js";
const cell=v=>{
 if(v===null||v===undefined)return '""';
 let s=typeof v==="number"?(Number.isFinite(v)?String(v).replace(".",","):""):String(v);
 // Text beginning with a spreadsheet formula marker must stay text.
 if(typeof v!=="number"&&/^[\s\u0000-\u001f]*[=+\-@\t\r]/.test(s))s="'"+s;
 return '"'+s.replace(/"/g,'""')+'"';
};
export function volumeHistoryCsv(rows,projectName,projectId){
 const header=["Projeto","Código da área","Levantamento","Data","Material","Finalidade","Área (m²)","Perímetro (m)","Volume acima (m³)","Volume abaixo (m³)","Variação líquida (m³)","Massa acima (t)","Densidade (t/m³)","CRS horizontal","Referencial vertical","Cobertura (%)","RMSE horizontal (m)","RMSE vertical (m)","Pontos independentes","SHA-256 da superfície"];
 const lines=[header];
 for(const r of rows){
  if(r?._projectId!==projectId||!r.metrics?.complete)continue;
  const q=readSurveyQuality(r),m=r.metrics;
  lines.push([projectName,r.estoque,r.nome,r.data,r.material,r.tipo==="comparison"?"Comparação":"Estoque",m.area,m.perimeter,m.positive,m.negative,m.net,m.mass,m.density,r.source?.crs,hasDocumentedVertical(r)?[r.source?.verticalCrs,q?.verticalNote].filter(Boolean).join(" / "):"Não identificado",m.coverage*100,q?.stats.rmseHorizontal,q?.stats.rmseVertical,q?.stats.count,r.source?.sha256]);
 }
 return "\uFEFF"+lines.map(row=>row.map(cell).join(";")).join("\r\n")+"\r\n";
}
