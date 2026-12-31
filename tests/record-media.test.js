import test from "node:test";
import assert from "node:assert/strict";
import {svgImageUrl,reportDrawing,isStoredPhoto} from "../src/record-media.js";
import {croquiReportHtml} from "../src/croqui-report.js";
const esc=v=>String(v).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
test("stored drawings are inert images, not executable HTML",()=>{
 const svg='<svg viewBox="0 0 10 10" onload="parent.flag=1"><script>parent.flag=1</script><text x="1">Ação</text></svg>';
 const url=svgImageUrl(svg);
 assert.match(url,/^data:image\/svg\+xml;charset=utf-8,/);
 assert.match(decodeURIComponent(url.split(",")[1]),/xmlns="http:\/\/www.w3.org\/2000\/svg"/);
 const html=reportDrawing(svg,"Croqui",esc);
 assert.match(html,/<img class="report-drawing-image"/);
 assert.doesNotMatch(html,/<svg|<script| onload="/);
 assert.match(reportDrawing('<img onerror="x">',"Croqui",esc),/indisponível/);
});
test("report rejects external or active photo formats while keeping omission visible",()=>{
 assert.equal(isStoredPhoto("data:image/jpeg;base64,YWJj"),true);
 for(const input of ['data:image/svg+xml,<svg/>','https://external.invalid/photo.png','data:image/png;base64,AAAA" onerror="bad"'])assert.equal(isStoredPhoto(input),false);
 const html=croquiReportHtml({svg2d:'<svg onload="bad()"></svg>',fotoBancada:"https://external.invalid/photo.png",fotos:[{data:'data:image/jpeg;base64,AAAA" onerror="bad"'}]});
 assert.match(html,/report-drawing-image/);
 assert.match(html,/Fotografia indisponível para impressão/);
 assert.doesNotMatch(html,/<svg|external\.invalid| onerror="/);
});
