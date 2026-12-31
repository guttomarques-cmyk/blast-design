// Metric raster integration, independent of photo processing or display mesh.
import {compatibleDeclaredVertical} from "./survey-quality.js";
export const VOLUME_MODULE="Topografia e Volumetria 3D";
export const VOLUME_VERSION="volumetria-raster-v1";
export const MAX_CELLS=2_000_000,MAX_FILE=64*1024*1024;
export const VOLUME_FIELDS=[["nome","Identificação do levantamento"],["estoque","Código da área / estoque"],["data","Data do levantamento"],["material","Material"],["responsavel","Responsável pelo levantamento"],["observacoes","Observações e limitações"]];
const fail=m=>{throw Error(m)};
const finite=(v,name)=>{if(typeof v!=="number"||!Number.isFinite(v))fail(name+" inválido.");return v;};
export function gridDimensions(cols,rows){
 if(!Number.isSafeInteger(cols)||!Number.isSafeInteger(rows)||cols<1||rows<1||cols*rows>MAX_CELLS)fail("Grade acima do limite de 2 milhões de células ou inválida. Recorte a área mantendo a resolução original e importe novamente.");
}
export function makeGrid({cols,rows,x0,y0,dx,dy,values,crs="",verticalCrs=null,format="",source=null}){
 gridDimensions(cols,rows);
 for(const [v,n] of [[x0,"Origem X"],[y0,"Origem Y"],[dx,"Resolução X"],[dy,"Resolução Y"]])finite(v,n);
 if(dx<=0||dy<=0||dx>1000||dy>1000||Math.max(Math.abs(x0),Math.abs(y0))>1e9||!Number.isFinite(x0+dx*cols)||!Number.isFinite(y0-dy*rows)||x0+dx===x0||y0-dy===y0)fail("Geometria da grade inválida. Use coordenadas métricas.");
 if(!values||values.length!==cols*rows)fail("Quantidade de células diferente do cabeçalho.");
 const z=values instanceof Float64Array?values:Float64Array.from(values);
 let valid=0;for(const v of z){if(Number.isFinite(v)){if(Math.abs(v)>1e7)fail("Cota fora do intervalo suportado.");valid++;}else if(!Number.isNaN(v))fail("Cota inválida.");}
 if(!valid)fail("A grade não contém cotas válidas.");
 return {cols,rows,x0,y0,dx,dy,z,crs,verticalCrs,format,source};
}
// ESRI ASCII grid: rows run north → south, origin header is bottom left.
export function parseAsciiGrid(text){
 const lines=String(text).replace(/^\uFEFF/,"").trim().split(/\r?\n/),h={};let i=0;
 for(;i<lines.length;i++){const m=/^\s*(ncols|nrows|xllcorner|yllcorner|xllcenter|yllcenter|cellsize|nodata_value)\s+(\S+)\s*$/i.exec(lines[i]);if(!m)break;const key=m[1].toLowerCase();if(Object.hasOwn(h,key))fail("Cabeçalho ASCII duplicado.");if(key==="nodata_value"&&!/^(?:nan|[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)$/i.test(m[2]))fail("NoData ASCII inválido.");h[key]=Number(m[2]);}
 const cols=h.ncols,rows=h.nrows;gridDimensions(cols,rows);
 const d=finite(h.cellsize,"Cellsize"),corner=Object.hasOwn(h,"xllcorner")&&Object.hasOwn(h,"yllcorner"),center=Object.hasOwn(h,"xllcenter")&&Object.hasOwn(h,"yllcenter");
 if(corner===center||(corner&&(Object.hasOwn(h,"xllcenter")||Object.hasOwn(h,"yllcenter")))||(center&&(Object.hasOwn(h,"xllcorner")||Object.hasOwn(h,"yllcorner"))))fail("Origem ASCII inconsistente.");
 const x0=corner?h.xllcorner:h.xllcenter-d/2, y0=(corner?h.yllcorner:h.yllcenter-d/2)+rows*d;
 const tokens=lines.slice(i).join(" ").trim().split(/\s+/);if(tokens.length!==cols*rows)fail("Número de células ASCII incorreto.");
 const nodata=Object.hasOwn(h,"nodata_value")?h.nodata_value:-9999;
 if(!Number.isFinite(nodata)&&!Number.isNaN(nodata))fail("NoData ASCII inválido.");
 const values=Float64Array.from(tokens,s=>{const n=Number(s);if(n===nodata||/^nan$/i.test(s)&&Number.isNaN(nodata))return NaN;if(!Number.isFinite(n))fail("Cota ASCII inválida.");return n;});
 return makeGrid({cols,rows,x0,y0,dx:d,dy:d,values,format:"ESRI ASCII"});
}
export function bounds(g){return {west:g.x0,east:g.x0+g.cols*g.dx,south:g.y0-g.rows*g.dy,north:g.y0};}
export function fullPolygon(g){const b=bounds(g);return [[b.west,b.north],[b.east,b.north],[b.east,b.south],[b.west,b.south]];}
function cross(a,b,c){return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);}
function area(poly){if(poly.length<3)return 0;const [x,y]=poly[0];let s=0;for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length];s+=(a[0]-x)*(b[1]-y)-(b[0]-x)*(a[1]-y);}return Math.abs(s)/2;}
const between=(a,b,c)=>c>=Math.min(a,b)-1e-9&&c<=Math.max(a,b)+1e-9;
function intersect(a,b,c,d){
 const p=cross(a,b,c),q=cross(a,b,d),r=cross(c,d,a),s=cross(c,d,b);
 if((p>0&&q<0||p<0&&q>0)&&(r>0&&s<0||r<0&&s>0))return true;
 const on=(x,y,z,k)=>Math.abs(k)<1e-10&&between(x[0],y[0],z[0])&&between(x[1],y[1],z[1]);
 return on(a,b,c,p)||on(a,b,d,q)||on(c,d,a,r)||on(c,d,b,s);
}
export function validatePolygon(g,p){
 if(!Array.isArray(p)||p.length<3||p.length>64)fail("Delimite de 3 a 64 vértices.");
 const b=bounds(g),eps=Math.max(g.dx,g.dy)*1e-6;
 for(let i=0;i<p.length;i++){
  const v=p[i],next=p[(i+1)%p.length];if(!Array.isArray(v)||v.length!==2||!v.every(Number.isFinite))fail("Vértice inválido.");
  if(v[0]<b.west-eps||v[0]>b.east+eps||v[1]<b.south-eps||v[1]>b.north+eps)fail("O contorno deve permanecer dentro da superfície.");
  if(next&&Math.hypot(v[0]-next[0],v[1]-next[1])<eps)fail("Vértices repetidos.");
 }
 for(let i=0;i<p.length;i++)for(let j=i+1;j<p.length;j++){if(j===i+1||i===0&&j===p.length-1)continue;if(intersect(p[i],p[(i+1)%p.length],p[j],p[(j+1)%p.length]))fail("O contorno cruza a si mesmo. Corrija os vértices.");}
 const a=area(p);if(!Number.isFinite(a)||a<g.dx*g.dy*1e-8)fail("Contorno sem área.");return a;
}
// Clip the polygon with each rectangular pixel; integrate cell-center elevations
// weighted by intersection area. Coordinates are translated locally for precision.
function clip(poly,axis,edge,keepGreater){
 if(!poly.length)return poly;const out=[];let a=poly.at(-1),insideA=keepGreater?a[axis]>=edge:a[axis]<=edge;
 for(const b of poly){const insideB=keepGreater?b[axis]>=edge:b[axis]<=edge;if(insideA!==insideB){const t=(edge-a[axis])/(b[axis]-a[axis]);const v=[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];v[axis]=edge;out.push(v);}if(insideB)out.push(b);a=b;insideA=insideB;}return out;
}
function intersectionArea(p,x,y,dx,dy){return area(clip(clip(clip(clip(p,0,x,true),0,x+dx,false),1,y,false),1,y-dy,true));}
export function pointInPolygon(x,y,p){let inPoly=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inPoly=!inPoly;}return inPoly;}
export function alignedGrid(a,b){
 if(!a||!b||a.cols!==b.cols||a.rows!==b.rows||a.crs!==b.crs||(a.verticalCrs&&b.verticalCrs&&a.verticalCrs!==b.verticalCrs))return false;
 const e=Math.min(a.dx,a.dy)*1e-6;return ["x0","y0","dx","dy"].every(k=>Math.abs(a[k]-b[k])<=e);
}
const minmax=(p,ix)=>[Math.min(...p.map(v=>v[ix])),Math.max(...p.map(v=>v[ix]))];
export function calculateVolume(grid,polygon,base,{density=null,scale=1}={}){
 const expected=validatePolygon(grid,polygon);
 finite(scale,"Fator de escala");if(scale<0.1||scale>10)fail("Fator de escala fora do intervalo 0,1–10; revise a calibração.");
 if(density!==null){finite(density,"Densidade");if(density<=0||density>10)fail("Densidade aparente deve ser maior que zero e até 10 t/m³.");}
 if(base?.type==="reference"){if(!alignedGrid(grid,base.grid))fail("Superfície de referência deve ter mesma projeção, origem, resolução e dimensões. Alinhe os rasters antes de importar.");}
 else if(base?.type==="flat")finite(base.elevation,"Cota da base");else fail("Defina uma superfície de base.");
 const [minX,maxX]=minmax(polygon,0),[minY,maxY]=minmax(polygon,1),x=grid.x0,y=grid.y0,dx=grid.dx,dy=grid.dy;
 const p=polygon.map(v=>[v[0]-x,v[1]-y]);
 const c0=Math.max(0,Math.floor((minX-x)/dx)),c1=Math.min(grid.cols,Math.ceil((maxX-x)/dx)),r0=Math.max(0,Math.floor((y-maxY)/dy)),r1=Math.min(grid.rows,Math.ceil((y-minY)/dy));
 const full=sameContour(polygon,fullPolygon(grid),0);
 let validArea=0,covered=0,missingCellArea=0,positive=0,negative=0,max=-Infinity,min=Infinity,zMin=Infinity,zMax=-Infinity,datum=Infinity,cells=0,validCells=0;
 const width=c1-c0,height=r1-r0,step=Math.max(1,Math.ceil(Math.max(width,height)/60)),pc=Math.ceil(width/step),pr=Math.ceil(height/step);
 const sums=new Float64Array(pc*pr),floors=new Float64Array(pc*pr),weights=new Float64Array(pc*pr);
 for(let r=r0;r<r1;r++)for(let c=c0;c<c1;c++){
  const a=full?dx*dy:Math.min(dx*dy,intersectionArea(p,c*dx,-r*dy,dx,dy));if(a<dx*dy*1e-10)continue;
  covered+=a;cells++;const i=r*grid.cols+c,z=grid.z[i],floor=base.type==="reference"?base.grid.z[i]:base.elevation;
  if(!Number.isFinite(z)||!Number.isFinite(floor)){missingCellArea+=a;continue;}
  const h=z-floor;validArea+=a;validCells++;if(h>=0)positive+=h*a;else negative+=-h*a;
  max=Math.max(max,h);min=Math.min(min,h);zMin=Math.min(zMin,z);zMax=Math.max(zMax,z);datum=Math.min(datum,z,floor);
  const pi=Math.floor((r-r0)/step)*pc+Math.floor((c-c0)/step);sums[pi]+=z*a;floors[pi]+=floor*a;weights[pi]+=a;
 }
 if(!validCells)fail("Não há células válidas no contorno.");
 // Missing coverage is never silently interpolated or included in a total.
 const uncovered=Math.max(0,expected-covered);
 const missing=missingCellArea+uncovered;
 // An intersected invalid pixel is never hidden by a relative coverage tolerance.
 const complete=missingCellArea===0&&Math.abs(expected-covered)<=Math.max(expected*1e-8,dx*dy*1e-8);
 const s2=scale**2,s3=scale**3;
 const perimeter=polygon.reduce((sum,v,i)=>{const next=polygon[(i+1)%polygon.length];return sum+Math.hypot(v[0]-next[0],v[1]-next[1]);},0)*scale;
 const m={perimeter,meanRelativeHeight:(positive-negative)/validArea*scale,area:expected*s2,validArea:validArea*s2,missingArea:missing*s2,coveredArea:covered*s2,coverage:Math.min(1,validArea/expected),complete,positive:positive*s3,negative:negative*s3,net:(positive-negative)*s3,maxHeight:max*scale,minHeight:min*scale,zMin,zMax,cells,validCells,density,scale,mass:complete&&density!==null?positive*s3*density:null,resolutionX:dx*scale,resolutionY:dy*scale};
 for(const n of Object.values(m))if(typeof n==="number"&&!Number.isFinite(n))fail("Resultado numérico inválido.");
 const preview={cols:pc,rows:pr,dx:dx*step*scale,dy:dy*step*scale,width:width*dx*scale,height:height*dy*scale,datum,values:Array.from(sums,(sum,i)=>weights[i]?(sum/weights[i]-datum)*scale:null),floors:Array.from(floors,(sum,i)=>weights[i]?(sum/weights[i]-datum)*scale:null)};
 return {metrics:m,preview};
}
// ASCII has no embedded CRS. Accept explicitly supported metric UTM codes
// or a named, documented local metric grid; do not guess an EPSG's units.
export function normalizeAsciiCrs(raw){
 const value=String(raw||"").trim(),epsg=/^EPSG\s*:\s*(\d+)$/i.exec(value);
 if(epsg){const code=Number(epsg[1]);if(code>=32601&&code<=32660||code>=32701&&code<=32760||code>=31965&&code<=31985)return "EPSG:"+code;fail("EPSG ASCII não reconhecido como UTM métrico suportado. Reprojete para SIRGAS 2000 / UTM ou WGS 84 / UTM.");}
 if(/^LOCAL\s*:\s*[^:]{3,70}$/i.test(value)&&!/graus|degrees|geogr[aá]fic|latitude|longitude|epsg/i.test(value))return "LOCAL:"+value.split(":").slice(1).join(":").trim();
 fail("Identifique o ASCII como EPSG UTM suportado ou LOCAL: nome do sistema métrico documentado.");
}
export function calibrationFactor(mode,observed,known){
 if(mode==="native")return 1;
 if(mode!=="distance")fail("Confirme a calibração.");
 finite(observed,"Distância no modelo");finite(known,"Distância conhecida");if(observed<=0||known<=0)fail("Distâncias devem ser maiores que zero.");
 const s=known/observed;if(s<0.1||s>10)fail("Referências incompatíveis; confira as unidades.");
 return s;
}
export function sourceMetadata(g){return {...g.source,format:g.format,crs:g.crs,verticalCrs:g.verticalCrs||null,cols:g.cols,rows:g.rows,x0:g.x0,y0:g.y0,dx:g.dx,dy:g.dy};}
export const fmtVol=(n,d=2)=>Number.isFinite(n)?n.toLocaleString("pt-BR",{minimumFractionDigits:d,maximumFractionDigits:d}):"—";
// Same outline independent of first vertex or clockwise/counterclockwise order.
export function sameContour(a,b,tolerance=0){
 if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length||a.length<3||a.length>64||!Number.isFinite(tolerance)||tolerance<0)return false;
 const vertex=v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite);
 if(!a.every(vertex)||!b.every(vertex))return false;
 const close=(u,v)=>Math.hypot(u[0]-v[0],u[1]-v[1])<=tolerance;
 return b.some((v,i)=>close(a[0],v)&&[1,-1].some(dir=>a.every((p,j)=>close(p,b[(i+dir*j+b.length)%b.length]))));
}
export function validVolumeRecord(r,{requirePreview=false}={}){
 const m=r?.metrics;
 if(r?.versaoVolumetria!==VOLUME_VERSION||!m||m.complete!==true||!["stockpile","comparison"].includes(r.tipo))return false;
 for(const key of ["area","validArea","missingArea","coverage","positive","negative","net","maxHeight","minHeight","resolutionX","resolutionY","scale","cells","validCells"])if(!Number.isFinite(m[key]))return false;
 if(m.area<=0||m.validArea<=0||m.missingArea<0||m.coverage<0||m.coverage>1||m.positive<0||m.negative<0||m.resolutionX<=0||m.resolutionY<=0||m.scale<=0||m.cells<1||m.validCells<1||m.validCells>m.cells)return false;
 const areaTolerance=Math.max(m.area*1e-8,m.resolutionX*m.resolutionY*1e-8,1e-9);
 if(Math.abs(m.area-m.validArea)>areaTolerance||m.missingArea>areaTolerance||Math.abs(m.coverage-Math.min(1,m.validArea/m.area))>1e-8||m.minHeight>m.maxHeight||!Number.isSafeInteger(m.cells)||!Number.isSafeInteger(m.validCells)||m.scale<0.1||m.scale>10)return false;
 if(m.perimeter!==undefined&&(!Number.isFinite(m.perimeter)||m.perimeter<=0))return false;
 if(m.meanRelativeHeight!==undefined&&!Number.isFinite(m.meanRelativeHeight))return false;
 if(Math.abs(m.net-(m.positive-m.negative))>Math.max(1e-8,(m.positive+m.negative)*1e-10))return false;
 if(m.density!==null&&(!Number.isFinite(m.density)||m.density<=0||m.density>10))return false;
 if(m.mass!==null&&(!Number.isFinite(m.mass)||m.mass<0))return false;
 if(m.density===null?m.mass!==null:m.mass===null||Math.abs(m.mass-m.positive*m.density)>Math.max(1e-8,m.positive*m.density*1e-10))return false;
 if(!sameContour(r.polygon,r.polygon)||!r.source?.crs||!["flat","reference"].includes(r.base?.type))return false;
 if(r.base.type==="flat"&&!Number.isFinite(r.base.elevation))return false;
 if(r.base.type==="reference"&&!r.base.source?.sha256)return false;
 if(requirePreview){
  const p=r.preview;
  if(!p||!Number.isInteger(p.cols)||!Number.isInteger(p.rows)||p.cols<1||p.rows<1||p.cols>60||p.rows>60)return false;
  if(![p.dx,p.dy,p.width,p.height].every(v=>Number.isFinite(v)&&v>0))return false;
  if(![p.values,p.floors].every(a=>Array.isArray(a)&&a.length===p.cols*p.rows&&a.every(v=>v===null||Number.isFinite(v))))return false;
  if(!p.values.some(Number.isFinite))return false;
 }
 return true;
}
export function compatibleVolumeRecords(a,b){
 if(!validVolumeRecord(a)||!validVolumeRecord(b)||a._id===b._id||a._projectId!==b._projectId||String(a.estoque).trim().toLowerCase()!==String(b.estoque).trim().toLowerCase()||String(a.material).trim().toLowerCase()!==String(b.material).trim().toLowerCase()||a.tipo!==b.tipo||a.source.crs!==b.source.crs||(a.source.verticalCrs||null)!==(b.source.verticalCrs||null)||a.base.type!==b.base.type||a.metrics.scale!==b.metrics.scale)return false;
 if(!compatibleDeclaredVertical(a,b))return false;
 // Never present the difference of different study areas as a measured stock change.
 const tolerance=Math.min(a.metrics.resolutionX,a.metrics.resolutionY,b.metrics.resolutionX,b.metrics.resolutionY)/a.metrics.scale*1e-6;
 if(!sameContour(a.polygon,b.polygon,tolerance))return false;
 if(a.base.type==="flat")return a.base.elevation===b.base.elevation;
 // Base files must be identical; different surface models are not interchangeable.
 return !!a.base.source?.sha256&&a.base.source.sha256===b.base.source?.sha256;
}
