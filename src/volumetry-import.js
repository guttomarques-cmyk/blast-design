import {fromArrayBuffer} from "geotiff";
import {makeGrid,gridDimensions,parseAsciiGrid,MAX_FILE} from "./volumetry.js";
const err=m=>{throw Error(m)};
export async function parseGeoTiff(buffer){
 const tiff=await fromArrayBuffer(buffer),image=await tiff.getImage(),cols=image.getWidth(),rows=image.getHeight();gridDimensions(cols,rows);
 if(image.getSamplesPerPixel()!==1)err("Importe um modelo de elevação de banda única (DSM/DTM), não uma fotografia ou ortomosaico RGB.");
 const keys=image.getGeoKeys()||{},directory=image.getFileDirectory();
 const code=keys.ProjectedCSTypeGeoKey,units=keys.ProjLinearUnitsGeoKey;
 if(keys.GTModelTypeGeoKey!==1||!Number.isInteger(code)||code<=0||code===32767)err("GeoTIFF sem projeção métrica EPSG identificável. Reprojete o DSM para um sistema projetado em metros (ex.: SIRGAS 2000 / UTM da sua região).");
 // Known UTM EPSG ranges use metres; otherwise the file must state its linear units.
 const knownMetres=code>=32601&&code<=32660||code>=32701&&code<=32760||code>=31965&&code<=31985;
 if(units!==9001&&!(units===undefined&&knownMetres))err("Coordenadas horizontais não identificadas em metros. Reprojete o arquivo.");
 if(keys.VerticalUnitsGeoKey!==undefined&&keys.VerticalUnitsGeoKey!==9001)err("Cotas verticais devem estar em metros.");
 const m=directory.ModelTransformation;
 if(m&&[m[1],m[2],m[4],m[6],m[8],m[9],m[12],m[13],m[14]].some(x=>Math.abs(x)>1e-10))err("Grade rotacionada ou inclinada. Alinhe para raster norte-acima antes de importar.");
 const tie=directory.ModelTiepoint;if(tie&&(tie.length!==6||tie[0]!==0||tie[1]!==0))err("Origem raster não suportada; exporte grade regular norte-acima.");
 let [x0,y0]=image.getOrigin();const [dx,yRes]=image.getResolution();
 if(!Number.isFinite(dx)||!Number.isFinite(yRes)||dx<=0||yRes>=0)err("A grade deve estar orientada para norte e ter células regulares.");
 const dy=-yRes;if(keys.GTRasterTypeGeoKey===2){x0-=dx/2;y0+=dy/2;}
 const raster=await image.readRasters({samples:[0],interleave:true}),nodata=image.getGDALNoData();
 const values=Float64Array.from(raster,v=>v===nodata||!Number.isFinite(v)?NaN:v);
 return makeGrid({cols,rows,x0,y0,dx,dy,values,crs:"EPSG:"+code,format:"GeoTIFF"});
}
export async function importElevation(file){
 if(!file||!Number.isFinite(file.size)||file.size<1||file.size>MAX_FILE)err("Selecione GeoTIFF ou ASCII de até 64 MB. Recorte arquivos maiores para a área de interesse.");
 const bytes=await file.arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
 const name=String(file.name||"modelo").slice(0,250),isAsc=/\.(asc|grd|txt)$/i.test(name);
 if(!isAsc&&!/\.tiff?$/i.test(name))err("Formato não suportado. Utilize .tif, .tiff ou .asc.");
 const grid=isAsc?parseAsciiGrid(new TextDecoder("utf-8",{fatal:true}).decode(bytes)):await parseGeoTiff(bytes);
 grid.source={name,sha256:hash,bytes:file.size};return grid;
}
