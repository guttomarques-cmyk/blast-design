// Fotografia documental reduzida, guardada junto às medições; não substitui o arquivo original.
export const MAX_EVIDENCE_CHARS = 240000;
export function isPhotoEvidence(value) {
  return typeof value === "string" && value.length <= MAX_EVIDENCE_CHARS &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}
export function preparePhotoEvidence(image, createCanvas = () => document.createElement("canvas")) {
  const w = image.naturalWidth, h = image.naturalHeight;
  if (!w || !h) throw new Error("Fotografia sem dimensões válidas.");
  const canvas = createCanvas();
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Não foi possível preparar a cópia da fotografia.");
  const initial = Math.min(1, 1200/w, 900/h);
  for (const factor of [1, 0.8, 0.6, 0.4]) {
    canvas.width = Math.max(1, Math.round(w*initial*factor));
    canvas.height = Math.max(1, Math.round(h*initial*factor));
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.78, 0.64, 0.48]) {
      const data = canvas.toDataURL("image/jpeg", quality);
      if (isPhotoEvidence(data)) return data;
    }
  }
  throw new Error("Não foi possível criar uma cópia reduzida válida da fotografia.");
}
export function storedPhotoEvidence(photo) {
  if (isPhotoEvidence(photo?.imageData)) return {imageData:photo.imageData,imageAttachmentStatus:"reduced_photo_stored"};
  return {imageAttachmentStatus:photo?.imageData ? "stored_photo_unavailable" : "original_photo_not_stored"};
}
export function loadPhotoImage(source, {createImage = () => new Image(), timeoutMs=10000} = {}) {
  return new Promise((resolve,reject)=>{
    const img=createImage();
    const finish=(error)=>{
      clearTimeout(timer);img.onload=null;img.onerror=null;
      if(error)reject(error);else resolve(img);
    };
    const timer=setTimeout(()=>finish(new Error("Tempo excedido ao abrir fotografia.")),timeoutMs);
    img.onload=()=>img.naturalWidth&&img.naturalHeight?finish():finish(new Error("Fotografia sem dimensões válidas."));
    img.onerror=()=>finish(new Error("Não foi possível abrir fotografia."));
    try{img.src=source;}catch(error){finish(error);}
  });
}

// Uma fotografia indisponível não torna as demais evidências ou medições inutilizáveis.
// O relatório deve exibir explicitamente a falta de imagem, não imprimi-la em branco.
export async function resolveReportPhoto(source, load=loadPhotoImage) {
  if (!source) return {image:null,available:false};
  try {
    const image=await load(source);
    return image?.naturalWidth && image?.naturalHeight ? {image,available:true} : {image:null,available:false};
  } catch {
    return {image:null,available:false};
  }
}
