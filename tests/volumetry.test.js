import test from "node:test";
import assert from "node:assert/strict";
import {parseAsciiGrid,makeGrid,fullPolygon,calculateVolume,validatePolygon,calibrationFactor,compatibleVolumeRecords,VOLUME_VERSION,normalizeAsciiCrs,validVolumeRecord,sameContour} from "../src/volumetry.js";
import {parseGeoTiff,importElevation,rasterGeoreference,physicalElevations} from "../src/volumetry-import.js";
import {volumeRecordHtml} from "../src/volumetry-report.js";
import {processorEndpoint,submitOdm,odmStatus,downloadOdm,extractDsm,validateOdmPhotos,ODM_PHOTO_ACCEPT} from "../src/volumetry-odm.js";
import {zipSync} from "fflate";
// GDAL-generated, synthetic 2x2 Float32/Int32 metric EPSG:31982 GeoTIFF, DEFLATE compressed.
const tif=Buffer.from("SUkqAAgAAAARAAABAwABAAAAAgAAAAEBAwABAAAAAgAAAAIBAwABAAAAIAAAAAMBAwABAAAACAAAAAYBAwABAAAAAQAAABEBBAABAAAAkAEAABUBAwABAAAAAQAAABYBAwABAAAAAgAAABcBBAABAAAAGwAAABwBAwABAAAAAQAAAD0BAwABAAAAAQAAAFMBAwABAAAAAgAAAA6DDAADAAAA4AAAAIKEDAAGAAAA+AAAAK+HAwAgAAAAKAEAALGHAgAoAAAAaAEAAIGkAgAGAAAA2gAAAAAAAAAtOTk5OQAAAAAAAADwPwAAAAAAAPA/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgIQeQQAAAIAwwV1BAAAAAAAAAAABAAEAAAAHAAAEAAABAAEAAQQAAAEAAQACBLGHGwAAAAEIsYcMABsABggAAAEAjiMADAAAAQDufAQMAAABACkjU0lSR0FTIDIwMDAgLyBVVE0gem9uZSAyMlN8U0lSR0FTIDIwMDB8AHicARAA7/8CAAAAAgAAAAIAAAACAAAAAGAACQ==","base64");
const buffer=tif.buffer.slice(tif.byteOffset,tif.byteOffset+tif.byteLength);
const grid=(values=[2,2,2,2],extra={})=>makeGrid({cols:2,rows:2,x0:500000,y0:7800002,dx:1,dy:1,values,crs:"EPSG:31982",...extra});
const exact=(a,b)=>assert(Math.abs(a-b)<1e-7, a+" != "+b);
test("imports actual compressed metric GeoTIFF, preserves georeference and checksum",async()=>{
 const g=await parseGeoTiff(buffer);assert.equal(g.crs,"EPSG:31982");assert.equal(g.x0,500000);assert.equal(g.y0,7800002);assert.deepEqual([...g.z],[2,2,2,2]);
 const f=await importElevation(new File([tif],"dsm.tif"));assert.match(f.source.sha256,/^[0-9a-f]{64}$/);assert.equal(f.source.bytes,tif.length);
 const m=calculateVolume(f,fullPolygon(f),{type:"flat",elevation:0},{density:1.6}).metrics;exact(m.positive,8);exact(m.mass,12.8);assert(m.complete);
});
test("ASCII north-to-south origin, fractional area and concave polygon",()=>{
 const g=parseAsciiGrid("ncols 2\nnrows 2\nxllcorner 500000\nyllcorner 7800000\ncellsize 1\nNODATA_value -9999\n2 2\n2 2\n");
 assert.equal(g.y0,7800002);
 const p=[[500000,7800002],[500002,7800002],[500002,7800001],[500001,7800001],[500001,7800000],[500000,7800000]];
 const m=calculateVolume(g,p,{type:"flat",elevation:0}).metrics;exact(m.area,3);exact(m.positive,6);
 const triangle=[[500000,7800002],[500001,7800002],[500000,7800001]];
 const t=calculateVolume(g,triangle,{type:"flat",elevation:0}).metrics;exact(t.area,.5);exact(t.positive,1);
 assert.throws(()=>parseAsciiGrid("ncols 2\nnrows 2\nxllcorner 0\nyllcorner 0\ncellsize 1\n2"),/células/);
});
test("separates cut/fill, validates alignment, blocks holes and rejects geometry",()=>{
 const g=grid([5,1,4,1]),b=grid([2,2,2,2]);
 const m=calculateVolume(g,fullPolygon(g),{type:"reference",grid:b}).metrics;exact(m.positive,5);exact(m.negative,2);exact(m.net,3);
 assert.throws(()=>calculateVolume(g,fullPolygon(g),{type:"reference",grid:grid([2,2,2,2],{x0:500001})}),/alinh|mesma projeção/);
 assert.throws(()=>calculateVolume(g,fullPolygon(g),{type:"reference",grid:grid([2,2,2,2],{crs:"EPSG:31983"})}),/mesma projeção/);
 const holes=grid([5,NaN,4,1]);const result=calculateVolume(holes,fullPolygon(holes),{type:"flat",elevation:0},{density:2}).metrics;
 assert.equal(result.complete,false);exact(result.missingArea,1);assert.equal(result.mass,null);
 const p=fullPolygon(g);assert.throws(()=>validatePolygon(g,[p[0],p[2],p[1],p[3]]),/cruza/);
 assert.throws(()=>validatePolygon(g,[[0,0],p[1],p[2]]),/dentro/);
});
test("scale applies square/cubic law while preview is metric and result unrounded",()=>{
 const g=grid(),s=calibrationFactor("distance",10,12);exact(s,1.2);
 const {metrics,preview}=calculateVolume(g,fullPolygon(g),{type:"flat",elevation:0},{density:2,scale:s});
 exact(metrics.area,4*1.2**2);exact(metrics.positive,8*1.2**3);exact(metrics.mass,16*1.2**3);exact(preview.values[0],2.4);
 assert.throws(()=>calibrationFactor("distance",0,12));assert.throws(()=>calculateVolume(g,fullPolygon(g),{type:"flat",elevation:0},{density:-1}));
});
test("report uses an authentic stored model image then computed volume, escapes metadata, disallows incomplete report",()=>{
 const g=grid(),{metrics,preview}=calculateVolume(g,fullPolygon(g),{type:"flat",elevation:0});
 const r={_id:"a",_projectId:"p",nome:"<estoque>",estoque:"E1",material:"Brita",versaoVolumetria:VOLUME_VERSION,tipo:"stockpile",metrics,preview,source:{crs:g.crs,name:"<file>",sha256:"hash"},base:{type:"flat",elevation:0},modelo3dImagem:"data:image/jpeg;base64,AAAA",verification:"unverified",polygon:fullPolygon(g)};
 const h=volumeRecordHtml(r);
 assert(h.indexOf("<img")<h.indexOf("VOLUME TOTAL"));assert.match(h,/8,00 m³/);assert.match(h,/&lt;estoque&gt;/);assert.doesNotMatch(h,/<estoque>/);assert.match(h,/PRELIMINAR/);
 assert.doesNotMatch(volumeRecordHtml({...r,metrics:{...metrics,complete:false}}),/VOLUME TOTAL/);
 assert(compatibleVolumeRecords(r,{...r,_id:"b"}));assert(!compatibleVolumeRecords(r,{...r,_id:"b",_projectId:"q"}));
 assert(!compatibleVolumeRecords(r,{...r,_id:"b",base:{type:"flat",elevation:1}}));
});
test("NodeODM integration uses explicit HTTPS/task ID, real zip extraction and mock API without persistent token",async()=>{
 assert.throws(()=>processorEndpoint("http://example.com"));assert.throws(()=>processorEndpoint("https://user:pass@example.com"));assert.throws(()=>processorEndpoint("https://example.com?x=1"));
 const id="12345678-1234-1234-1234-123456789abc",endpoint="https://example.com",token="secret",photos=Array.from({length:5},(_,i)=>new File([Uint8Array.of(255,216,255,224,1,i)],i+".jpg",{type:"image/jpeg"}));
 const zip=zipSync({"odm_dem/dsm.tif":new Uint8Array(tif)});assert.deepEqual(extractDsm(zip),new Uint8Array(tif));
 assert.throws(()=>extractDsm(zipSync({"file.txt":new Uint8Array([1])})),/exatamente/);
 const calls=[];const fetcher=async(url,options)=>{
  calls.push([url.pathname,options.method]);assert.equal(url.searchParams.get("token"),token);assert.equal(options.redirect,"error");assert.equal(options.credentials,"omit");
  if(url.pathname==="/task/new"){assert.equal(options.body.getAll("images").length,5);assert.match(options.body.get("options"),/dsm/);return Response.json({uuid:id});}
  if(url.pathname.endsWith("/info"))return Response.json({uuid:id,status:{code:40},progress:100});
  if(url.pathname.endsWith("/download/all.zip"))return new Response(zip);
  throw Error("unexpected");
 };
 assert.equal(await submitOdm({endpoint,token,photos,fetcher}),id);
 assert.equal((await odmStatus({endpoint,token,id,fetcher})).code,40);
 const f=await downloadOdm({endpoint,token,id,fetcher});assert.equal(f.size,tif.length);
 assert.deepEqual(calls.map(x=>x[1]),["POST","GET","GET","GET"]);
});

test("north-up affine matrix, pixel-point offsets and invalid orientation",()=>{
 const matrix=[2,0,0,500000,0,-3,0,7800000,0,0,1,0,0,0,0,1];
 assert.deepEqual(rasterGeoreference({ModelTransformation:matrix},{GTRasterTypeGeoKey:1}),{x0:500000,y0:7800000,dx:2,dy:3});
 assert.deepEqual(rasterGeoreference({ModelTransformation:matrix},{GTRasterTypeGeoKey:2}),{x0:499999,y0:7800001.5,dx:2,dy:3});
 const south=[...matrix];south[5]=3;assert.throws(()=>rasterGeoreference({ModelTransformation:south},{}),/norte/);
 const skew=[...matrix];skew[1]=.01;assert.throws(()=>rasterGeoreference({ModelTransformation:skew},{}),/rotacionada/);
 assert.throws(()=>rasterGeoreference({ModelTransformation:matrix,ModelPixelScale:[2,3,0]},{}),/ambígua/);
});
test("Float32 NoData sentinel and physical band scale are handled before integration",()=>{
 const nodata=-3.402823466e38,raster=new Float32Array([10,nodata,20]);
 const {values,bandScale,bandOffset}=physicalElevations(raster,nodata,{SCALE:"0.1",OFFSET:"5",UNITTYPE:"m"});
 assert.deepEqual([...values],[6,NaN,7]);assert.equal(bandScale,.1);assert.equal(bandOffset,5);
 assert.throws(()=>physicalElevations(raster,nodata,{UNITTYPE:"ft"}),/metro/);
 assert.throws(()=>physicalElevations(raster,nodata,{SCALE:"0"}),/inválidos/);
});
test("an intersected NoData sliver cannot pass via area tolerance",()=>{
 const g=grid([2,NaN,2,2]),p=[[500000,7800002],[500001.00003,7800002],[500000,7800000.5]];
 const {metrics}=calculateVolume(g,p,{type:"flat",elevation:0},{density:2});
 assert(metrics.missingArea>0);assert.equal(metrics.complete,false);assert.equal(metrics.mass,null);
});
test("ASCII CRS must be explicitly metric; incompatible vertical datums are rejected",()=>{
 assert.equal(normalizeAsciiCrs("epsg: 31982"),"EPSG:31982");
 assert.equal(normalizeAsciiCrs("LOCAL:  Pedreira A"),"LOCAL:Pedreira A");
 for(const v of ["EPSG:4326","EPSG:4674","EPSG:3857","LOCAL: latitude e longitude","sistema indefinido"])assert.throws(()=>normalizeAsciiCrs(v));
 assert.throws(()=>parseAsciiGrid("ncols 1\nnrows 1\nxllcenter 1\nyllcenter 1\nxllcorner 0\ncellsize 1\n2"),/Origem/);
 const g=grid([2,2,2,2],{verticalCrs:"EPSG:1"}),b=grid([1,1,1,1],{verticalCrs:"EPSG:2"});
 assert.throws(()=>calculateVolume(g,fullPolygon(g),{type:"reference",grid:b}),/mesma projeção/);
});
test("historical comparison requires equivalent outline, vertical reference and valid records",()=>{
 const g=grid(),p=fullPolygon(g),{metrics,preview}=calculateVolume(g,p,{type:"flat",elevation:0});
 const a={_id:"a",_projectId:"p",nome:"L1",estoque:"E",material:"Brita",versaoVolumetria:VOLUME_VERSION,tipo:"stockpile",metrics,preview,source:{crs:g.crs},base:{type:"flat",elevation:0},polygon:p};
 const b={...a,_id:"b",polygon:[p[2],p[1],p[0],p[3]]};
 assert(sameContour(p,b.polygon));assert(compatibleVolumeRecords(a,b));assert(validVolumeRecord(a,{requirePreview:true}));
 assert(!compatibleVolumeRecords(a,{...b,polygon:p.map(([x,y])=>[x+.1,y])}));
 assert(!compatibleVolumeRecords(a,{...b,source:{crs:g.crs,verticalCrs:"EPSG:1"}}));
 assert(!validVolumeRecord({...a,preview:{...preview,rows:100000}},{requirePreview:true}));
 assert(!validVolumeRecord({...a,metrics:{...metrics,net:9}}));
 assert.match(volumeRecordHtml({...a,verification:"unknown"}),/PRELIMINAR/);
 assert.match(volumeRecordHtml({...a,polygon:null}),/sem resultado volumétrico/);
});
test("empty and duplicate image names are rejected before contacting processor",async()=>{
 const args={endpoint:"https://example.com",token:"private",fetcher:()=>{throw Error("unexpected network");}};
 const photos=Array.from({length:5},()=>new File(["test"],"same.jpg",{type:"image/jpeg"}));
 await assert.rejects(submitOdm({...args,photos}),/duplicados/);
 await assert.rejects(submitOdm({...args,photos:[...photos.slice(0,4),new File([],"empty.jpg")]}),/fotografias/);
});

test("manufacturer-independent photo imports maintain original bytes, names and optional georeference sidecars",async()=>{
 const id="12345678-1234-1234-1234-123456789abc";
 const jpeg=Uint8Array.of(255,216,255,224,1,2,3);
 const photos=[new File([jpeg],"image.JPEG"),new File([jpeg],"camera.jpg",{type:"application/octet-stream"}),new File([tif],"photo.TIF"),new File([tif],"other.tiff",{type:"image/tiff"}),new File([tif],"raw.DNG",{type:"application/octet-stream"})];
 const gcp=new File(["test ground controls"],"controle.TXT"),geo=new File(["test camera positions"],"localizacao.txt");
 assert.deepEqual((await validateOdmPhotos(photos,{gcp,geo})).counts,{JPEG:2,TIFF:2,DNG:1});
 for(const ext of [".jpg",".jpeg",".tif",".tiff",".dng"])assert(ODM_PHOTO_ACCEPT.split(",").includes(ext));
 const fetcher=async(url,options)=>{
  const files=options.body.getAll("images");
  assert.deepEqual(files.map(f=>f.name),[...photos.map(f=>f.name),"gcp_list.txt","geo.txt"]);
  for(let i=0;i<photos.length;i++)assert.deepEqual(new Uint8Array(await files[i].arrayBuffer()),new Uint8Array(await photos[i].arrayBuffer()));
  assert.equal(await files[5].text(),await gcp.text());assert.equal(await files[6].text(),await geo.text());
  return Response.json({uuid:id});
 };
 assert.equal(await submitOdm({endpoint:"https://example.com",token:"secret",photos,gcp,geo,fetcher}),id);
});
test("unsupported containers and false extensions are rejected locally with useful errors",async()=>{
 const jpeg=Uint8Array.of(255,216,255,224,1,2,3);
 const photos=Array.from({length:5},(_,i)=>new File([jpeg],"photo"+i+".jpg"));
 const args={endpoint:"https://example.com",token:"private",fetcher:()=>{throw Error("unexpected network");}};
 for(const ext of ["heic","webp","png","pdf"]){
  await assert.rejects(submitOdm({...args,photos:[...photos.slice(0,4),new File([jpeg],"photo."+ext)]}),/Formato não suportado/);
 }
 await assert.rejects(submitOdm({...args,photos:[...photos.slice(0,4),new File(["fake"],"false.jpg",{type:"image/jpeg"})]}),/extensão incompatível/);
 await assert.rejects(submitOdm({...args,photos,geo:new File(["test"],"geo.pdf")}),/Geolocalização/);
});
