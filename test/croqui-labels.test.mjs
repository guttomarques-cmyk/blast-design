import test from "node:test";
import assert from "node:assert/strict";
import {layoutCroquiLabels,zoomForCroquiLabels} from "../src/croqui-labels.js";
const box={x:0,y:0,w:800,h:600};
const points=Array.from({length:415},(_,i)=>({id:i+1,x:180+(i%30)*15,y:160+Math.floor(i/30)*14}));
const rotated=points.map(p=>({id:p.id,x:400+(p.x-400)*.8-(p.y-250)*.6,y:300+((p.x-400)*.6+(p.y-250)*.8)*.72}));
function check(labels){
 for(let i=0;i<labels.length;i++){
  const a=labels[i].rect;
  for(let j=i+1;j<labels.length;j++){
   const b=labels[j].rect;
   assert(a.x+a.w+4.99<=b.x||b.x+b.w+4.99<=a.x||a.y+a.h+4.99<=b.y||b.y+b.h+4.99<=a.y,"overlapping labels "+labels[i].id+" and "+labels[j].id);
  }
 }
}
test("415 display markers are preserved; overview never overlays labels and requested ID is prioritized",()=>{
 const original=JSON.stringify(points);
 for(const source of [points,rotated]){
  for(const scale of [.4,1,2,5]){
   const labels=layoutCroquiLabels(source,box,scale,415);
   check(labels);
   assert(labels.some(l=>l.id==="415"&&l.selected));
   assert.equal(new Set(labels.map(l=>l.id)).size,labels.length);
  }
 }
 assert.equal(JSON.stringify(points),original);
});
test("complete-number zoom makes 415 independent labels readable on desktop and mobile-sized surfaces",()=>{
 for(const source of [points,rotated])for(const base of [.4,1]){
  const z=zoomForCroquiLabels(source,box,base,1,12);
  assert(z<=12);
  const labels=layoutCroquiLabels(source,box,base*z);
  assert.equal(labels.length,415);
  check(labels);
 }
});
test("coincident points remain discoverable individually instead of displaying contradictory overlapping numbers",()=>{
 const coincident=[{id:1,x:300,y:250},{id:2,x:300,y:250}];
 const labels=layoutCroquiLabels(coincident,box,.5,2);
 check(labels);assert(labels.some(l=>l.id==="2"&&l.selected));
});
