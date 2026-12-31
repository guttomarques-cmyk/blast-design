// Treat stored evidence as untrusted data, including imported/legacy records.
// An SVG rendered as an image cannot execute script or load external resources
// in the document's origin. Never interpolate stored markup into the page.
export function isStoredPhoto(value) {
 return typeof value==="string"&&/^data:image\/(?:jpeg|jpg|png|webp|gif|bmp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(value);
}
export function svgImageUrl(value) {
 if(typeof value!=="string")return null;
 let svg=value.trim();
 if(!/^<svg(?:\s|>)/.test(svg)||!/<\/svg>\s*$/.test(svg))return null;
 // HTML serialization of a locally created SVG can omit its XML namespace.
 if(!/^<svg\b[^>]*\sxmlns\s*=/.test(svg))svg=svg.replace(/^<svg\b/,'<svg xmlns="http://www.w3.org/2000/svg"');
 try{return "data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg).replace(/'/g,"%27");}catch{return null;}
}
export function reportDrawing(value,alt,escape){
 const src=svgImageUrl(value);
 return src?'<img class="report-drawing-image" src="'+escape(src)+'" alt="'+escape(alt)+'">':'<p class="drawing-unavailable">Representação gráfica indisponível. Confira o registro original.</p>';
}
