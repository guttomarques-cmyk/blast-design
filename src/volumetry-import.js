import {fromArrayBuffer} from "geotiff";
import {makeGrid,gridDimensions,parseAsciiGrid,MAX_FILE} from "./volumetry.js";
const err=m=>{throw Error(m)};
// GeoTIFF affine matrices store the signed row vector directly. Do not use
// getResolution() for this case (its Y sign differs from the matrix).
export function rasterGeoreference(directory,keys){
 const m=directory.ModelTransformation,tie=directory.ModelTiepoint,pixel=directory.ModelPixelScale;
 let x0,y0,dx,yRes;
 if(m){
  if(tie||pixel||m.length!==16||!Array.from(m).every(Number.isFinite)||[1,2,4,6,8,9,12,13,14].some(i=>m[i]!==0)||m[15]!==1)err("Transformação GeoTIFF ambígua, rotacionada ou inclinada. Exporte grade norte-acima.");
  x0=m[3];y0=m[7];dx=m[0];yRes=m[5];
 }else{
  if(!tie||tie.length!==6||!Array.from(tie).every(Number.isFinite)||tie[0]!==0||tie[1]!==0||tie[2]!==0||!pixel||pixel.length!==3||!Array.from(pixel).every(Number.isFinite))err("Origem raster não suportada; exporte grade regular norte-acima.");
  x0=tie[3];y0=tie[4];dx=pixel[0];yRes=-pixel[1];
 }
 if(![x0,y0,dx,yRes].every(Number.isFinite)||dx<=0||yRes>=0)err("A grade deve estar orientada para norte e ter células regulares.");
 const dy=-yRes;
 if(keys.GTRasterTypeGeoKey===2){x0-=dx/2;y0+=dy/2;}
 else if(keys.GTRasterTypeGeoKey!==undefined&&keys.GTRasterTypeGeoKey!==1)err("Tipo de georreferenciamento de pixel não reconhecido.");
 return {x0,y0,dx,dy};
}
export function physicalElevations(raster,nodata,metadata={}){
 const meta=Object.fromEntries(Object.entries(metadata||{}).map(([k,v])=>[k.toUpperCase(),v]));
 const unit=String(meta.UNITTYPE||meta.UNIT||"").trim().toLowerCase();
 if(unit&&!/^(m|metre[s]?|meter[s]?|metro[s]?)$/.test(unit))err("A unidade vertical declarada não é metro. Converta as cotas antes de importar.");
 const factor=meta.SCALE===undefined?1:Number(meta.SCALE),offset=meta.OFFSET===undefined?0:Number(meta.OFFSET);
 if(!Number.isFinite(factor)||factor===0||!Number.isFinite(offset))err("Escala/offset de cotas inválidos.");
 const missing=raster instanceof Float32Array&&Number.isFinite(nodata)?Math.fround(nodata):nodata;
 const values=Float64Array.from(raster,v=>v===missing||Number.isNaN(v)?NaN:v*factor+offset);
 return {values,bandScale:factor,bandOffset:offset};
}
export async function parseGeoTiff(buffer){
 const tiff=await fromArrayBuffer(buffer),image=await tiff.getImage(),cols=image.getWidth(),rows=image.getHeight();gridDimensions(cols,rows);
 if(image.getSamplesPerPixel()!==1)err("Importe um modelo de elevação de banda única (DSM/DTM), não uma fotografia ou ortomosaico RGB.");
 const keys=image.getGeoKeys()||{},directory=image.getFileDirectory();
 // There may be reduced-resolution overviews, but never silently ignore
 // an internal validity mask (or ambiguous image stack).
 if(directory.SubIFDs?.length||directory.NewSubfileType&5||directory.PhotometricInterpretation===4)err("GeoTIFF com máscara/subimagem não suportada. Exporte um DSM único com NoData explícito.");
 let ended=false;
 for(let i=1;i<=24;i++){
  let sub;try{sub=await tiff.getImage(i);}catch(e){if(e?.index===i&&e.message==="No image at index "+i){ended=true;break;}throw e;}
  const d=sub.getFileDirectory();
  if(d.SubIFDs?.length||d.NewSubfileType&4||d.PhotometricInterpretation===4||!(d.NewSubfileType&1))err("GeoTIFF com máscara ou múltiplas superfícies. Exporte um DSM único com NoData explícito.");
 }
 if(!ended)err("Estrutura TIFF acima do limite de subimagens suportadas.");
 const code=keys.ProjectedCSTypeGeoKey,units=keys.ProjLinearUnitsGeoKey;
 if(code===3857)err("Web Mercator não é adequado à volumetria de engenharia. Reprojete para UTM da área.");
 if(keys.GTModelTypeGeoKey!==1||!Number.isInteger(code)||code<=0||code===32767)err("GeoTIFF sem projeção métrica EPSG identificável. Reprojete o DSM para um sistema projetado em metros (ex.: SIRGAS 2000 / UTM da sua região).");
 // Known UTM EPSG ranges use metres; otherwise the file must state its linear units.
 const knownMetres=code>=32601&&code<=32660||code>=32701&&code<=32760||code>=31965&&code<=31985;
 if(units!==9001&&!(units===undefined&&knownMetres))err("Coordenadas horizontais não identificadas em metros. Reprojete o arquivo.");
 if(keys.VerticalUnitsGeoKey!==undefined&&keys.VerticalUnitsGeoKey!==9001)err("Cotas verticais devem estar em metros.");
 const {x0,y0,dx,dy}=rasterGeoreference(directory,keys);
 const raster=await image.readRasters({samples:[0],interleave:true}),nodata=image.getGDALNoData();
 const {values,bandScale,bandOffset}=physicalElevations(raster,nodata,image.getGDALMetadata(0));
 const verticalCode=keys.VerticalCSTypeGeoKey&&keys.VerticalCSTypeGeoKey!==32767?keys.VerticalCSTypeGeoKey:null;
 const verticalDatum=keys.VerticalDatumGeoKey&&keys.VerticalDatumGeoKey!==32767?keys.VerticalDatumGeoKey:null;
 return makeGrid({cols,rows,x0,y0,dx,dy,values,crs:"EPSG:"+code,verticalCrs:verticalCode?"EPSG:"+verticalCode:verticalDatum?"Datum EPSG:"+verticalDatum:null,format:"GeoTIFF",source:{bandScale,bandOffset}});
}
export async function importElevation(file){
 if(!file||!Number.isFinite(file.size)||file.size<1||file.size>MAX_FILE)err("Selecione GeoTIFF ou ASCII de até 64 MB. Recorte arquivos maiores para a área de interesse.");
 const bytes=await file.arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
 const name=String(file.name||"modelo").slice(0,250),isAsc=/\.(asc|grd|txt)$/i.test(name);
 if(!isAsc&&!/\.tiff?$/i.test(name))err("Formato não suportado. Utilize .tif, .tiff ou .asc.");
 const grid=isAsc?parseAsciiGrid(new TextDecoder("utf-8",{fatal:true}).decode(bytes)):await parseGeoTiff(bytes);
 grid.source={...grid.source,name,sha256:hash,bytes:file.size};return grid;
}
