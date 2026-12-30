// Presentation-only layout in CSS pixels. Never changes stored marker positions.
const CELL = 48;
const FONT = 12;
const HEIGHT = 20;
const GAP = 5;
const MARK = 4;
function intersects(a,b,gap=0){
 return a.x < b.x+b.w+gap && a.x+a.w+gap > b.x &&
        a.y < b.y+b.h+gap && a.y+a.h+gap > b.y;
}
function index(){
 const grid=new Map();
 function keys(r,pad=0){
  const out=[];
  for(let x=Math.floor((r.x-pad)/CELL);x<=Math.floor((r.x+r.w+pad)/CELL);x++)
   for(let y=Math.floor((r.y-pad)/CELL);y<=Math.floor((r.y+r.h+pad)/CELL);y++)out.push(x+":"+y);
  return out;
 }
 return {
  add(r){for(const k of keys(r)){if(!grid.has(k))grid.set(k,[]);grid.get(k).push(r);}},
  overlaps(r,gap=0,except=null){
   for(const k of keys(r,gap))for(const other of grid.get(k)||[])
    if(other.id!==except&&intersects(r,other,gap))return true;
   return false;
  }
 };
}
export function layoutCroquiLabels(anchors,box,scale,preferred=null){
 const s=Math.max(.001,scale),w=box.w*s,h=box.h*s;
 const points=anchors.filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)).map(p=>({
  ...p,id:String(p.id),px:(p.x-box.x)*s,py:(p.y-box.y)*s
 }));
 const markers=index(),labels=index(),placed=[];
 for(const p of points)markers.add({id:p.id,x:p.px-MARK,y:p.py-MARK,w:MARK*2,h:MARK*2});
 const sorted=[...points].sort((a,b)=>Number(b.id===String(preferred))-Number(a.id===String(preferred))||a.py-b.py||a.px-b.px||a.id.localeCompare(b.id));
 for(const p of sorted){
  const width=Math.max(25,p.id.length*9+12),d=MARK+6;
  const options=[
   {x:p.px-width/2,y:p.py-d-HEIGHT,w:width,h:HEIGHT},
   {x:p.px-width/2,y:p.py+d,w:width,h:HEIGHT},
   {x:p.px+d,y:p.py-HEIGHT/2,w:width,h:HEIGHT},
   {x:p.px-d-width,y:p.py-HEIGHT/2,w:width,h:HEIGHT}
  ];
  const fits=r=>r.x>=3&&r.y>=3&&r.x+r.w<=w-3&&r.y+r.h<=h-3;
  let r=options.find(r=>fits(r)&&!labels.overlaps(r,GAP)&&!markers.overlaps(r,2,p.id));
  // Explicitly requested ID takes priority even if other markers are very close.
  if(!r&&p.id===String(preferred))r=options.find(r=>fits(r)&&!labels.overlaps(r,GAP));
  if(!r)continue;
  labels.add({...r,id:p.id});
  const ex=Math.max(r.x,Math.min(r.x+r.w,p.px)),ey=Math.max(r.y,Math.min(r.y+r.h,p.py));
  placed.push({id:p.id,rect:r,anchorX:p.px,anchorY:p.py,endX:ex,endY:ey,font:FONT,selected:p.id===String(preferred)});
 }
 return placed;
}
export function zoomForCroquiLabels(anchors,box,baseScale,current,maxZoom,preferred=null){
 let z=Math.max(current,1);
 const count=anchors.length;
 while(z<maxZoom&&layoutCroquiLabels(anchors,box,baseScale*z,preferred).length<count){
  z=Math.min(maxZoom,z*1.4);
 }
 return z;
}
