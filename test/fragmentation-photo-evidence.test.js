import test from "node:test";
import assert from "node:assert/strict";
import { MAX_EVIDENCE_CHARS,isPhotoEvidence,preparePhotoEvidence,storedPhotoEvidence,loadPhotoImage } from "../src/fragmentation-photo-evidence.js";
const jpeg="data:image/jpeg;base64,QUJD";
test("validates bounded JPEG evidence, rejects other types and excessive payloads",()=>{
 assert.equal(isPhotoEvidence(jpeg),true);
 assert.equal(isPhotoEvidence("data:image/png;base64,QUJD"),false);
 assert.equal(isPhotoEvidence("data:image/jpeg;base64,"+"A".repeat(MAX_EVIDENCE_CHARS)),false);
 assert.equal(isPhotoEvidence("data:image/jpeg;base64,!"),false);
});
test("reduces evidence without changing source dimensions, trying compression first",()=>{
 const source={naturalWidth:2400,naturalHeight:1800};
 const calls=[];
 const canvas={getContext:()=>({drawImage:(image,x,y,w,h)=>calls.push([w,h])}),toDataURL:(type,q)=>q===0.78?"data:image/jpeg;base64,"+"A".repeat(MAX_EVIDENCE_CHARS):jpeg};
 assert.equal(preparePhotoEvidence(source,()=>canvas),jpeg);
 assert.deepEqual(calls,[[1200,900]]);
 assert.deepEqual(source,{naturalWidth:2400,naturalHeight:1800});
});
test("reports legacy evidence as absent, preserves the valid photo through JSON round trip",()=>{
 assert.deepEqual(storedPhotoEvidence({}),{imageAttachmentStatus:"original_photo_not_stored"});
 const evidence=storedPhotoEvidence({imageData:jpeg});
 assert.deepEqual(storedPhotoEvidence(JSON.parse(JSON.stringify(evidence))),evidence);
 assert.equal(storedPhotoEvidence({imageData:"bad"}).imageAttachmentStatus,"stored_photo_unavailable");
});
test("fails explicitly instead of storing an empty or invalid canvas encoding",()=>{
 const canvas={getContext:()=>({drawImage(){}}),toDataURL:()=>"data:,"};
 assert.throws(()=>preparePhotoEvidence({naturalWidth:100,naturalHeight:200},()=>canvas),/cópia reduzida/);
});
test("waits for photo decoding and rejects failed or timed-out images",async()=>{
 const createImage=()=>({naturalWidth:10,naturalHeight:10,set src(s){queueMicrotask(()=>s===jpeg?this.onload?.():this.onerror?.());}});
 assert.equal((await loadPhotoImage(jpeg,{createImage})).naturalHeight,10);
 await assert.rejects(loadPhotoImage("bad",{createImage}),/abrir fotografia/);
 await assert.rejects(loadPhotoImage(jpeg,{createImage:()=>({set src(s){}}),timeoutMs:5}),/Tempo excedido/);
});
