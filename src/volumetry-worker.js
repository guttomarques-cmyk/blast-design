import {calculateVolume} from "./volumetry.js";
self.onmessage=async e=>{
 try{
  if(e.data.type==="import"){
   const {importElevation}=await import("./volumetry-import.js");
   const grid=await importElevation(e.data.file);
   self.postMessage({result:grid},[grid.z.buffer]);return;
  }
  self.postMessage({result:calculateVolume(e.data.grid,e.data.polygon,e.data.base,e.data.options)});
 }
 catch(error){self.postMessage({error:error.message||"Falha no processamento."});}
};
