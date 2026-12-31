import {bounds,fmtVol} from "./volumetry.js";
const ramp=t=>{
 const stops=[[26,65,112],[24,133,149],[74,164,129],[220,184,66],[248,231,155]];
 const v=Math.max(0,Math.min(1,t))*(stops.length-1),i=Math.min(stops.length-2,Math.floor(v)),f=v-i;
 return stops[i].map((n,k)=>Math.round(n+(stops[i+1][k]-n)*f));
};
const rgb=(v,f=1)=>"rgb("+v.map(x=>Math.round(x*f)).join(",")+")";
const elevationCache=new WeakMap();
function cachedElevation(grid){
 const cached=elevationCache.get(grid);if(cached)return cached;
 const ic=document.createElement("canvas");ic.width=Math.min(700,grid.cols);ic.height=Math.min(700,grid.rows);
 const c=ic.getContext("2d"),im=c.createImageData(ic.width,ic.height);let min=Infinity,max=-Infinity;
 for(const z of grid.z)if(Number.isFinite(z)){min=Math.min(min,z);max=Math.max(max,z);}
 for(let r=0;r<ic.height;r++)for(let col=0;col<ic.width;col++){
  const v=grid.z[Math.min(grid.rows-1,Math.floor(r*grid.rows/ic.height))*grid.cols+Math.min(grid.cols-1,Math.floor(col*grid.cols/ic.width))],i=(r*ic.width+col)*4;
  const color=Number.isFinite(v)?ramp((v-min)/(max-min||1)):[37,42,45];im.data[i]=color[0];im.data[i+1]=color[1];im.data[i+2]=color[2];im.data[i+3]=255;
 }
 c.putImageData(im,0,0);
 const result={ic,min,max};elevationCache.set(grid,result);return result;
}
export function drawElevationMap(canvas,grid,polygon=[]){
 const ctx=canvas.getContext("2d"),w=canvas.width,h=canvas.height;ctx.fillStyle="#10191f";ctx.fillRect(0,0,w,h);
 if(!grid)return null;
 const b=bounds(grid),width=b.east-b.west,height=b.north-b.south,k=Math.min((w-50)/width,(h-40)/height),dw=width*k,dh=height*k,ox=(w-dw)/2,oy=(h-dh)/2;
 const {ic,min,max}=cachedElevation(grid);ctx.drawImage(ic,ox,oy,dw,dh);ctx.strokeStyle="#d1dee0";ctx.lineWidth=1;ctx.strokeRect(ox,oy,dw,dh);
 const point=v=>[ox+(v[0]-b.west)*k,oy+(b.north-v[1])*k];
 if(polygon.length){ctx.beginPath();for(let i=0;i<polygon.length;i++){const [x,y]=point(polygon[i]);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);}if(polygon.length>2){ctx.closePath();ctx.fillStyle="#f2c94c38";ctx.fill();}ctx.strokeStyle="#fff0ae";ctx.lineWidth=2.5;ctx.stroke();for(const v of polygon){const [x,y]=point(v);ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fillStyle="#fff3bd";ctx.fill();}}
 ctx.fillStyle="#f0f4f4";ctx.font="13px sans-serif";ctx.fillText("N ↑",10,17);ctx.fillText("Cota original: "+fmtVol(min,2)+" – "+fmtVol(max,2)+" m",10,h-6);
 // Metric scale bar refers to the imported grid before any optional scale correction.
 const maxBar=Math.min(120,dw*.4)/k;
 if(Number.isFinite(maxBar)&&maxBar>0){
  const power=10**Math.floor(Math.log10(maxBar)),length=([5,2,1].find(v=>v*power<=maxBar)||1)*power,pixels=length*k;
  const x=w-pixels-16,y=18;ctx.fillStyle="#10191f";ctx.fillRect(x-8,y-14,pixels+16,38);ctx.strokeStyle="#f0f4f4";ctx.lineWidth=2;
  ctx.beginPath();ctx.moveTo(x,y-4);ctx.lineTo(x,y+4);ctx.moveTo(x,y);ctx.lineTo(x+pixels,y);ctx.moveTo(x+pixels,y-4);ctx.lineTo(x+pixels,y+4);ctx.stroke();
  ctx.fillStyle="#f0f4f4";ctx.font="12px sans-serif";const label=fmtVol(length,length<1?3:0)+" m";ctx.fillText(label,w-16-ctx.measureText(label).width,y+17);
 }
 return (x,y)=>x<ox||x>ox+dw||y<oy||y>oy+dh?null:[b.west+(x-ox)/k,b.north-(y-oy)/k];
}
// Render metric height differences above the declared base; all cells are from a
// weighted aggregation of the measured surface, never invented terrain.
export function drawVolumeModel(canvas,mesh,{azimuth=40,tilt=35,zoom=1,light=false}={}){
 const ctx=canvas.getContext("2d"),w=canvas.width,h=canvas.height;
 ctx.fillStyle=light?"#ffffff":"#0e181d";ctx.fillRect(0,0,w,h);
 if(!mesh?.values?.length)return;
 const a=azimuth*Math.PI/180,t=tilt*Math.PI/180,cos=Math.cos(a),sin=Math.sin(a),st=Math.sin(t),ct=Math.cos(t);
 const valid=[...mesh.values,...(mesh.floors||[])].filter(Number.isFinite);if(!valid.length)return;
 const low=Math.min(0,...valid),high=Math.max(0,...valid),range=high-low||1;
 const project=(x,y,z)=>{const X=x-mesh.width/2,Y=y-mesh.height/2,u=X*cos-Y*sin,v=X*sin+Y*cos;return [u,v*st-z*ct,v*ct+z*st];};
 const corners=[];for(const x of [0,mesh.width])for(const y of [0,mesh.height])for(const z of [low,high])corners.push(project(x,y,z));
 const minX=Math.min(...corners.map(p=>p[0])),maxX=Math.max(...corners.map(p=>p[0])),minY=Math.min(...corners.map(p=>p[1])),maxY=Math.max(...corners.map(p=>p[1]));
 const scale=Math.min((w-70)/(maxX-minX||1),(h-86)/(maxY-minY||1))*zoom,cx=w/2-(minX+maxX)*scale/2,cy=(h-32)/2-(minY+maxY)*scale/2;
 const xy=p=>[cx+p[0]*scale,cy+p[1]*scale];
 function shape(ps,fill,stroke){ctx.beginPath();ps.forEach((p,i)=>{const [x,y]=xy(p);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});ctx.closePath();ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=.35;ctx.stroke();}}
 const surfaces=[];
 for(let r=0;r<mesh.rows;r++)for(let c=0;c<mesh.cols;c++){
  const z=mesh.values[r*mesh.cols+c];if(!Number.isFinite(z))continue;
  const x=c*mesh.dx,y=r*mesh.dy,x2=Math.min(mesh.width,x+mesh.dx),y2=Math.min(mesh.height,y+mesh.dy);
  const p=[[x,y],[x2,y],[x2,y2],[x,y2]],color=ramp((z-low)/range),top=p.map(v=>project(v[0],v[1],z)),bottom=p.map(v=>project(v[0],v[1],mesh.floors?.[r*mesh.cols+c]??0));surfaces.push({ps:top,color:rgb(color),depth:top.reduce((s,q)=>s+q[2],0)/4,z});
  // Render only exposed risers to neighbours or declared datum, not unseen texture.
  const neighbours=[[r-1,c],[r,c+1],[r+1,c],[r,c-1]];
  neighbours.forEach(([nr,nc],i)=>{const other=nr>=0&&nr<mesh.rows&&nc>=0&&nc<mesh.cols?mesh.values[nr*mesh.cols+nc]:null;
   const base=Number.isFinite(other)?other:mesh.floors?.[r*mesh.cols+c]??0;if(z===base||Number.isFinite(other)&&z<base)return;
   const j=(i+1)%4,ps=[top[i],top[j],project(p[j][0],p[j][1],base),project(p[i][0],p[i][1],base)];
   surfaces.push({ps,color:rgb(color,.58+i*.06),depth:ps.reduce((s,q)=>s+q[2],0)/4,z:0});
  });
 }
 surfaces.sort((a,b)=>a.depth-b.depth||a.z-b.z);
 for(const s of surfaces)shape(s.ps,s.color,light?"#ffffff30":"#00000024");
 ctx.font="bold 15px sans-serif";ctx.fillStyle=light?"#233943":"#d7e4e8";ctx.fillText("Superfície medida · escala vertical 1:1",14,20);
 const lx=14,ly=h-35,lw=Math.min(w-28,270);for(let i=0;i<lw;i++){ctx.fillStyle=rgb(ramp(i/lw));ctx.fillRect(lx+i,ly,1,8);}
 ctx.font="12px sans-serif";ctx.fillStyle=light?"#233943":"#e2ebed";ctx.fillText(fmtVol(low,2)+" m (cota local)",lx,ly+23);const label=fmtVol(high,2)+" m";ctx.fillText(label,lx+lw-ctx.measureText(label).width,ly+23);
}
export function reportModelImage(mesh){
 const canvas=document.createElement("canvas");canvas.width=1000;canvas.height=620;drawVolumeModel(canvas,mesh,{light:true});return canvas.toDataURL("image/jpeg",.86);
}
