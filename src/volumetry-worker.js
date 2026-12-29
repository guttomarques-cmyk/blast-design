import {calculateVolume} from "./volumetry.js";
self.onmessage=e=>{
 try{self.postMessage({result:calculateVolume(e.data.grid,e.data.polygon,e.data.base,e.data.options)});}
 catch(error){self.postMessage({error:error.message||"Falha no cálculo geométrico."});}
};
