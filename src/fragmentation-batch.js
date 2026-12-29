// Independent samples: never reuse the scale or contours of another photograph.
import { assessImageForInference } from "./fragmentation-ai-provider.js";
import { validateCalibration } from "./engenharia-fragmentacao-engine.js";

export const MAX_FRAGMENTATION_PHOTOS = 10;

export function photoEligibility(photo) {
  if (photo?.kind === "panoramica") return {eligible:false,reason:"Panorâmica — somente documentação."};
  if (!photo?.imageFile || !photo.image) return {eligible:false,reason:"Arquivo original indisponível. Adicione a fotografia original para reanalisar."};
  const {type,size}=photo.imageFile;
  const quality=assessImageForInference({type,size,width:photo.originalWidth,height:photo.originalHeight});
  return {eligible:quality.eligible,reason:quality.errors.join(" ")};
}

function polygonArea(points) {
  // Translation-independent area for polygons with a valid positive area.
  return Math.abs(points.reduce((sum,p,i)=>{
    const q=points[(i+1)%points.length];
    return sum+p.x*q.y-q.x*p.y;
  },0))/2;
}

export function applySegmentation(photo,result) {
  const factor=Number(photo.scaleFactor);
  if (!(factor>0 && Number.isFinite(factor))) throw Error("Escala da visualização inválida.");
  const mapped=result.instances.map(instance=>{
    const polygonCanvas=instance.polygon.map(p=>({x:p.x*factor,y:p.y*factor}));
    const areaPx2=polygonArea(polygonCanvas);
    if (!(areaPx2>0 && Number.isFinite(areaPx2))) return null;
    const midX=polygonCanvas.reduce((s,p)=>s+p.x,0)/polygonCanvas.length;
    const midY=polygonCanvas.reduce((s,p)=>s+p.y,0)/polygonCanvas.length;
    return {kind:"fragment",polygonCanvas,areaPx2,midX,midY,source:"ai_instance_segmentation",modelName:result.modelName,modelVersion:result.modelVersion,inferenceId:result.inferenceId,confidence:instance.confidence,reviewRequired:instance.reviewRequired,category:"unclassified"};
  }).filter(Boolean);
  if (!mapped.length) throw Error("O modelo não retornou fragmentos válidos. As medições existentes foram preservadas.");
  photo.annotations=(photo.annotations||[]).filter(x=>x.kind==="sphere").concat(mapped);
  photo.providerQualityFlags=(result.imageQuality?.flags||[]).slice(0,12).map(flag=>String(flag).slice(0,200));
  photo.validationReview=null; // novos contornos exigem nova revisão
  return mapped.length;
}

// One user action, one authenticated connection check, individual bounded requests.
// No automatic retries (the model may charge per request). A failure does not
// discard other photos or overwrite the previous measurements of the failed one.
export async function analyzePhotoBatch(photos,{segment,signal,onProgress=()=>{}}) {
  const summary={total:photos.length,completed:0,failed:0,skipped:0,cancelled:0};
  for (let i=0;i<photos.length;i++){
    const photo=photos[i];
    if(signal?.aborted){summary.cancelled=photos.length-i;break;}
    const eligibility=photoEligibility(photo);
    if (!eligibility.eligible){
      photo.batchState="skipped";photo.aiStatus=eligibility.reason;summary.skipped++;
      onProgress({...summary,index:i,photo});continue;
    }
    photo.batchState="processing";photo.aiStatus="Analisando fotografia…";
    onProgress({...summary,index:i,photo});
    try{
      const result=await segment(photo.imageFile,{imageWidth:photo.originalWidth,imageHeight:photo.originalHeight},signal);
      if(signal?.aborted){photo.batchState="cancelled";photo.aiStatus="Análise cancelada. Medições anteriores preservadas.";summary.cancelled=photos.length-i;break;}
      const count=applySegmentation(photo,result);
      photo.batchState="success";
      const calibrated=validateCalibration({sphereDiameterCm:photo.sphereCm,sphereDiameterPx:photo.spherePx}).valid;
      photo.aiStatus="IA: "+count+" fragmento(s) identificado(s) com "+result.modelName+". "+(calibrated?"Escala registrada; confira os resultados.":"Calibre a esfera desta fotografia para obter os tamanhos em centímetros.")+" "+(result.imageQuality?.flags||[]).join(" ");
      summary.completed++;
    }catch(error){
      if(signal?.aborted){photo.batchState="cancelled";photo.aiStatus="Análise cancelada. Medições anteriores preservadas.";summary.cancelled=photos.length-i;break;}
      photo.batchState="failed";photo.aiStatus=String(error?.message||error)+" Medições anteriores preservadas.";summary.failed++;
    }
    onProgress({...summary,index:i,photo});
  }
  onProgress({...summary,index:-1});
  return summary;
}

export function summarizePhotoRecords(records) {
  const samples=records.filter(p=>p.kind!=="panoramica");
  const measured=samples.filter(p=>p.analysis?.count>0);
  return {total:records.length,samples:samples.length,panoramic:records.length-samples.length,measured:measured.length,
    detected:samples.filter(p=>p.annotations?.some(x=>x.kind==="fragment")||p.annotations?.some(x=>x.source)).length,
    failed:records.filter(p=>p.batchState==="failed").length};
}
