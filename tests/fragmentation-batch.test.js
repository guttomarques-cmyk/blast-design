import {test} from "node:test";
import assert from "node:assert/strict";
import {analyzePhotoBatch,photoEligibility,MAX_FRAGMENTATION_PHOTOS,summarizePhotoRecords} from "../src/fragmentation-batch.js";
const photo=(i,extra={})=>({image:{},imageFile:{name:"photo-"+i+".png",type:"image/png",size:50000},originalWidth:800,originalHeight:800,scaleFactor:i===0?.5:1,sphereCm:20,spherePx:i===0?40:"",annotations:[],kind:"amostra",...extra});
const response=i=>({modelName:"fixture",modelVersion:"1",inferenceId:"test-"+i,imageQuality:{flags:[]},instances:[{polygon:[{x:10,y:10},{x:40+i,y:10},{x:10,y:40}],confidence:.9}]});
test("one command processes ten independent photographs and preserves the calibrated scale",async()=>{
  assert.equal(MAX_FRAGMENTATION_PHOTOS,10);
  const photos=Array.from({length:10},(_,i)=>photo(i));
  const seen=[];let inflight=0,maxInflight=0;
  const result=await analyzePhotoBatch(photos,{segment:async(file,metadata)=>{
    assert.equal(metadata.imageWidth,800);assert.equal(metadata.imageHeight,800);
    maxInflight=Math.max(maxInflight,++inflight);
    seen.push(file.name);await Promise.resolve();inflight--;
    return response(seen.length);
  }});
  assert.deepEqual(result,{total:10,completed:10,failed:0,skipped:0,cancelled:0});
  assert.equal(maxInflight,1);
  assert.equal(new Set(seen).size,10);
  assert.equal(photos[0].annotations[0].polygonCanvas[0].x,5);
  assert.equal(photos[1].annotations[0].polygonCanvas[0].x,10);
  assert.equal(photos[0].spherePx,40);assert.equal(photos[1].spherePx,"");
  assert.match(photos[1].aiStatus,/Calibre a esfera/);
});
test("failure and non-sample photographs do not discard prior measurements or interrupt remaining images",async()=>{
  const old={kind:"fragment",diameterPx:30};
  const images=[photo(0),photo(1,{annotations:[old]}),photo(2,{kind:"panoramica"}),photo(3,{imageFile:null}),photo(4)];
  const seen=[];
  const result=await analyzePhotoBatch(images,{segment:async(file)=>{
    seen.push(file.name);if(file.name==="photo-1.png")throw Error("fixture failure");return response(0);
  }});
  assert.deepEqual(seen,["photo-0.png","photo-1.png","photo-4.png"]);
  assert.deepEqual(result,{total:5,completed:2,failed:1,skipped:2,cancelled:0});
  assert.deepEqual(images[1].annotations,[old]);assert.equal(images[1].batchState,"failed");
  assert.equal(photoEligibility(images[2]).eligible,false);
});
test("cancel preserves completed photos and does not automatically retry",async()=>{
  const images=[photo(0),photo(1),photo(2)];const control=new AbortController();
  let requests=0;
  const result=await analyzePhotoBatch(images,{signal:control.signal,segment:async()=>{
    if(++requests===2)control.abort();
    return response(requests);
  }});
  assert.equal(result.completed,1);assert.equal(result.cancelled,2);assert.equal(requests,2);
  assert.equal(images[0].annotations.length,1);assert.equal(images[1].annotations.length,0);
});
test("summary counts samples independently without mixing the granulometric distributions",()=>{
  const result=summarizePhotoRecords([{kind:"amostra",analysis:{count:2},annotations:[{kind:"fragment"}]},{kind:"amostra",batchState:"failed"},{kind:"panoramica"}]);
  assert.deepEqual(result,{total:3,samples:2,panoramic:1,measured:1,detected:1,failed:1});
});
