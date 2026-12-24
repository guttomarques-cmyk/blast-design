import test from "node:test";
import assert from "node:assert/strict";
import {prepareReportAssets} from "../src/report-readiness.js";
class ImageStub extends EventTarget {
  constructor(complete=false,width=0){super();this.complete=complete;this.naturalWidth=width;}
  finish(width){this.naturalWidth=width;this.complete=true;this.dispatchEvent(new Event(width?"load":"error"));}
}
test("preparação de relatório preserva imagem pronta e evidencia a que falhou",async()=>{
  const ok=new ImageStub(true,200),bad=new ImageStub(true,0),later=new ImageStub();
  const result=prepareReportAssets({images:[ok,bad,later]},{timeoutMs:100});
  later.finish(300);
  assert.deepEqual(await result,[bad]);
});
test("imagem e fontes travadas não bloqueiam a emissão",async()=>{
  const stalled=new ImageStub(),ready=new ImageStub(true,100);
  const missing=await prepareReportAssets({images:[stalled,ready],fonts:{ready:new Promise(()=>{})}},{timeoutMs:5});
  assert.deepEqual(missing,[stalled]);
});
test("erro de carregamento é identificado sem descartar as demais imagens",async()=>{
  const failed=new ImageStub(),ok=new ImageStub(true,100);
  const result=prepareReportAssets({images:[failed,ok]},{timeoutMs:100});
  failed.finish(0);
  assert.deepEqual(await result,[failed]);
});
