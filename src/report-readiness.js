// Wait for report assets for a bounded period. Unavailable images are visible
// omissions instead of silently generating a blank or indefinitely waiting PDF.
export async function prepareReportAssets(doc, {timeoutMs=10000}={}) {
  const images=Array.from(doc.images||[]);
  const cleanups=[];
  let timer;
  const pending=images.map(img=>{
    if(img.complete)return Promise.resolve();
    return new Promise(resolve=>{
      const finish=()=>{cleanup();resolve();};
      const cleanup=()=>{
        img.removeEventListener("load",finish);
        img.removeEventListener("error",finish);
      };
      cleanups.push(cleanup);
      img.addEventListener("load",finish,{once:true});
      img.addEventListener("error",finish,{once:true});
      if(img.complete)finish();
    });
  });
  if(doc.fonts?.ready)pending.push(Promise.resolve(doc.fonts.ready).catch(()=>{}));
  try {
    await Promise.race([Promise.all(pending),new Promise(resolve=>{timer=setTimeout(resolve,timeoutMs);})]);
  } finally {
    clearTimeout(timer);
    cleanups.forEach(fn=>fn());
  }
  return images.filter(img=>!img.complete||!img.naturalWidth);
}
