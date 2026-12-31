import {isStoredPhoto,reportDrawing} from "./record-media.js";
// Document presentation only: all quantities are supplied by the existing record.
const escapeHtml=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const text=v=>String(v??"").trim()===""?"—":escapeHtml(v);
const fmt=(v,places=2)=>{
 if(v===""||v==null||!Number.isFinite(Number(v)))return "—";
 return Number(v).toLocaleString("pt-BR",{minimumFractionDigits:places,maximumFractionDigits:places});
};
const quantity=(v,unit,places=2)=>{
 const n=fmt(v,places);return n==="—"?n:n+(unit?" "+unit:"");
};
const card=(label,value,kind="")=>`<div class="report-card ${kind}"><span class="card-label">${escapeHtml(label)}</span><strong class="card-value">${value}</strong></div>`;
const grid=(items,classes="")=>`<div class="report-grid ${classes}">${items.map(([label,value,kind])=>card(label,value,kind)).join("")}</div>`;
const block=(title,body)=>`<section class="report-block"><h3>${escapeHtml(title)}</h3>${body}</section>`;
const heading=(title,detail="")=>`<header class="section-heading"><div class="brand">BLAST 360 · CROQUI DE PERFURAÇÃO</div><h2>${escapeHtml(title)}</h2>${detail?`<p>${escapeHtml(detail)}</p>`:""}</header>`;
const usableColor=c=>/^#[0-9a-f]{6}$/i.test(String(c))?c:"#64748b";
const dateText=v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v))?String(v).split("-").reverse().join("/"):text(v);
const obsLong=f=>String(f.observacao??"").length>90;
const tableColWidths=[5,5,6,10,10,9,10,10,7,28];
export const CROQUI_REPORT_CSS=`
@page{size:A4 landscape;margin:10mm}
*{box-sizing:border-box}
html,body{margin:0;padding:0;color:#17232a;background:#fff;font-family:Arial,Helvetica,sans-serif;font-size:10pt;line-height:1.3}
body{-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{position:relative;min-width:0}
.page+.page{break-before:page;page-break-before:always}
.brand{font-size:9pt;letter-spacing:.9px;font-weight:800;color:#745900;margin:0 0 2mm}
h1,h2,h3,p{margin:0}h1{font-size:20pt;line-height:1.1;color:#17232a;letter-spacing:.2px}
h2{font-size:15pt;line-height:1.2;color:#17232a}
h3{font-size:10pt;line-height:1.2;font-weight:800;color:#273a44;margin:0 0 2mm}
.doc-heading,.section-heading{border-bottom:2px solid #c9a217;padding:0 0 3mm;margin:0 0 3mm;break-after:avoid}
.doc-heading{display:flex;justify-content:space-between;gap:5mm;align-items:flex-end}
.doc-tag{font-size:8.5pt;color:#52606a;max-width:37%;overflow-wrap:anywhere;text-align:right}
.doc-tag strong{display:block;color:#273a44;font-size:10pt}
.section-heading p{margin-top:1.5mm;font-size:9pt;color:#4d5d65;overflow-wrap:anywhere}
.report-block{margin:3mm 0;min-width:0;break-inside:avoid}
.report-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:2mm}
.report-grid.grid-3{grid-template-columns:repeat(3,minmax(0,1fr))}
.report-grid.grid-5{grid-template-columns:repeat(5,minmax(0,1fr))}
.report-card{display:flex;flex-direction:column;justify-content:center;min-width:0;min-height:12mm;border:1px solid #aebdc4;border-radius:2mm;padding:2mm 2.5mm;background:#f4f6f7;break-inside:avoid}
.card-label{font-size:8pt;line-height:1.16;color:#50616a;font-weight:600;overflow-wrap:anywhere}
.card-value{margin-top:1mm;font-size:11pt;line-height:1.15;color:#17232a;font-weight:700;overflow-wrap:anywhere;white-space:pre-wrap}
.identity-grid .report-card{min-height:10.5mm;padding:1.7mm 2mm;background:#fff}
.identity-grid .card-value{font-size:9.4pt}
[data-report-page="technical"] .report-card{min-height:11mm;padding:1.4mm 2mm}
[data-report-page="technical"] .report-block{margin:2.5mm 0}
.report-card.primary{background:#e9edf0;border-top:2px solid #c9a217}
.drawing{width:100%;height:82mm;border:1px solid #40515a;border-radius:1.5mm;background:#171c20;display:flex;align-items:center;justify-content:center;overflow:hidden;break-inside:avoid}
.drawing .report-drawing-image{display:block;width:100%;height:100%;max-width:100%;max-height:100%;object-fit:contain}.drawing-unavailable{color:#e5e7eb;padding:12px}
.drawing-3d{height:136mm}
.drawing-caption{font-size:8pt;color:#53636c;margin:1.5mm 0 0;overflow-wrap:anywhere}
.category-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:2mm}
.category-cell{display:flex;align-items:center;gap:2mm;min-width:0;border:1px solid #bcc8ce;border-radius:1.5mm;padding:1.5mm 2mm;background:#fff;font-size:8.5pt;break-inside:avoid}
.category-cell i{display:block;width:3mm;height:3mm;flex:none;border:1px solid #75858b;border-radius:50%}
.category-cell span{min-width:0;overflow-wrap:anywhere}
.category-cell b{margin-left:auto;color:#17232a;font-size:10pt}
.boxed-text{border:1px solid #aebdc4;background:#f7f9fa;border-radius:2mm;padding:3mm;white-space:pre-wrap;overflow-wrap:anywhere;font-size:9.5pt;min-height:12mm}
.data-table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:9pt}
.data-table caption{text-align:left;color:#4d5d65;font-size:8.5pt;margin-bottom:2mm}
.data-table th,.data-table td{border:1px solid #a9b8c1;padding:1.2mm 1.8mm;vertical-align:top;text-align:left;overflow-wrap:anywhere}
.data-table th{background:#263941;color:#fff;font-weight:700;font-size:8.5pt}
.data-table tbody tr:nth-child(even){background:#f2f5f6}
.data-table .numeric{text-align:center;font-variant-numeric:tabular-nums}
.data-table .record-id{font-weight:800;color:#17232a;text-align:center;background:#e7edf0}
.data-table td:last-child{white-space:pre-wrap}
.data-table .obs-ref{font-size:8pt;color:#53636c}
.data-table thead{display:table-header-group}
.data-table tr{break-inside:avoid;page-break-inside:avoid}
.products-block{margin:3mm 0}
.products-block h3{break-after:avoid}
.products-table col:nth-child(1){width:64%}.products-table col:nth-child(2){width:22%}.products-table col:nth-child(3){width:14%}
.signatures{display:grid;grid-template-columns:1fr 1fr;gap:15mm;margin-top:6mm;break-inside:avoid}
.notes-and-signatures{break-inside:avoid}
.signature{border-top:1px solid #53636c;padding-top:2mm;text-align:center;font-size:8.5pt;color:#45545e;overflow-wrap:anywhere}
.photo-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4mm}
.photo-grid figure,.single-photo{margin:0;break-inside:avoid;border:1px solid #b4c0c7;padding:2mm;border-radius:1.5mm}
.photo-grid img,.single-photo img{display:block;width:100%;height:75mm;object-fit:contain}
.single-photo img{height:135mm}
figcaption{font-size:9pt;color:#50616a;margin-top:2mm;overflow-wrap:anywhere}
.observation{border:1px solid #b4c0c7;border-radius:1.5mm;padding:3mm;margin-bottom:3mm;overflow-wrap:anywhere}
.observation h3{margin-bottom:1.5mm;break-after:avoid}
.observation p{white-space:pre-wrap}
.report-print-toolbar{display:flex;align-items:center;gap:10px;padding:12px;background:#edf1f4;flex-wrap:wrap;margin-bottom:12px}
.report-print-toolbar button{padding:10px;cursor:pointer}
@media screen{body{background:#e8edf0;padding:12px}.page{max-width:277mm;margin:0 auto 12px;padding:10mm;background:white;box-shadow:0 1px 6px #0002}.report-print-toolbar{max-width:277mm;margin:0 auto 12px}}
@media screen and (max-width:620px){body{padding:5px}.page{padding:4mm}.report-grid,.report-grid.grid-5,.category-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.report-grid.grid-3{grid-template-columns:repeat(2,minmax(0,1fr))}.doc-heading{align-items:start;flex-direction:column}.doc-tag{max-width:100%;text-align:left}.drawing{height:64mm}.drawing-3d{height:90mm}.table-scroll{overflow:auto}.data-table.individual{min-width:660px}}
@media print{.report-print-toolbar{display:none!important}.page{margin:0;padding:0;max-width:none;box-shadow:none}.table-scroll{overflow:visible}}
`;
export function croquiReportHtml({campos={},furos=[],categorias={},produtos=[],metricas={},svg2d="",svg3d="",fotoBancada="",fotos=[],title="CROQUI DE PERFURAÇÃO"}){
 const c=campos,m=metricas,total=furos.length;
 const conferidos=furos.filter(f=>f.status==="Conferido").length;
 const somaPrevista=furos.reduce((a,f)=>a+(Number(f.prevista)||0),0),somaExecutada=furos.reduce((a,f)=>a+(Number(f.executada)||0),0);
 const idItems=[["Unidade / cliente",text(c.unidade)],["Bancada / local",text(c.bancada)],["Frente de serviço",text(c.frente)],["Data",dateText(c.data)],["Código do croqui",text(c.codigo)],["Material rochoso",text(c.material)],["Responsável",text(c.responsavel)],["Conferente",text(c.conferente)]];
 const categoryItems=Object.entries(categorias).map(([k,v])=>`<div class="category-cell"><i style="background:${usableColor(v.cor)}"></i><span>${text(v.nome)}</span><b>${furos.filter(f=>f.categoria===k).length}</b></div>`).join("");
 const cover=`<section class="page cover" data-report-page="overview">
  <header class="doc-heading"><div><div class="brand">BLAST 360 · DOCUMENTAÇÃO TÉCNICA</div><h1>CROQUI DE PERFURAÇÃO</h1></div></header>
  ${grid(idItems,"identity-grid")}
  ${block("Representação gráfica — vista superior",`<div class="drawing">${reportDrawing(svg2d,"Representação 2D do croqui",escapeHtml)}</div><p class="drawing-caption">${fmt(total,0)} registros no croqui. A identificação completa está na tabela de conferência individual.</p>`)}
  ${block("Categorias cadastradas",`<div class="category-grid">${categoryItems||'<span>Sem categorias registradas.</span>'}</div>`)}
  ${block("Resumo do croqui",grid([["Total de furos",fmt(total,0),"primary"],["Conferidos",fmt(conferidos,0)],["Pendentes",fmt(total-conferidos,0)],["Metros previstos",quantity(somaPrevista,"m",1)],["Metros executados",quantity(somaExecutada,"m",1)]],"grid-5"))}
 </section>`;
 const parametros=grid([
  ["Altura da bancada",quantity(c["altura-bancada"],"m")],["Profundidade prevista",quantity(c.profundidade,"m")],
  ["Afastamento",quantity(c.afastamento,"m")],["Espaçamento",quantity(c.espacamento,"m")],
  ["Densidade da rocha",quantity(c["densidade-rocha"],"t/m³")],["Empolamento informado",quantity(c["fator-empolamento"],"%",0)]
 ],"grid-3");
 const volumes=grid([
  ["Volume in situ",m.volumeInSitu>0?quantity(m.volumeInSitu,"m³"):"—"],
  ["Volume empolado",m.volumeInSitu>0&&c["fator-empolamento"]!==""&&c["fator-empolamento"]!=null?quantity(m.volumeEmpolado,"m³"):"—"],
  ["Toneladas estimadas",m.tonelagem>0?quantity(m.tonelagem,"t"):"—"]
 ],"grid-3");
 const indicadores=grid([
  ["Furos carregados",fmt(c["furos-carregados"],0)],["Explosivo aplicado (informado)",quantity(c["massa-explosivo"],"kg")],["Massa dos produtos (kg)",quantity(m.massaExplosivo,"kg")],
  ["Razão de carga in situ",quantity(m.razaoCarga,"kg/m³")],["Razão de carga por tonelada",quantity(m.razaoCargaTonelada,"kg/t")],
  ["Razão de carga empolada",quantity(m.razaoCargaEmpolado,"kg/m³")]
 ],"grid-3");
 const products=produtos.length?`<table class="data-table products-table" data-products-table><colgroup><col><col><col></colgroup><thead><tr><th scope="col">Produto registrado</th><th scope="col" class="numeric">Quantidade</th><th scope="col" class="numeric">Unidade</th></tr></thead><tbody>${produtos.map((p,i)=>`<tr data-product-row="${i}"><td>${text(p.nome)}</td><td class="numeric">${p.quantidade==null||p.quantidade===""?"—":escapeHtml(Number.isFinite(Number(p.quantidade))?Number(p.quantidade).toLocaleString("pt-BR",{maximumFractionDigits:2}):p.quantidade)}</td><td class="numeric">${text(p.unidade)}</td></tr>`).join("")}</tbody></table>`:'<div class="boxed-text">Nenhum produto registrado.</div>';
 const technical=`<section class="page" data-report-page="technical">
  ${heading("Ficha técnica e quantitativos")}
  ${block("Parâmetros cadastrados",parametros)}
  ${block("Volumes e massa estimados",volumes)}
  ${block("Indicadores registrados",indicadores)}
  <section class="products-block"><h3>Produtos utilizados</h3>${products}</section>
  <div class="notes-and-signatures"><section class="report-block"><h3>Observações gerais</h3><div class="boxed-text">${text(c.observacoes)}</div></section>
  <div class="signatures"><div class="signature">Responsável: ${text(c.responsavel)}</div><div class="signature">Conferência: ${text(c.conferente)}</div></div></div>
 </section>`;
 const model=svg3d?`<section class="page" data-report-page="model3d">${heading("Representação tridimensional esquemática da bancada")}<div class="drawing drawing-3d">${reportDrawing(svg3d,"Representação 3D do croqui",escapeHtml)}</div><p class="drawing-caption">Vista geral esquemática. A numeração da vista é filtrada para evitar sobreposição; todos os registros permanecem na tabela de conferência individual.</p></section>`:"";
 const rows=furos.map(f=>{
  const diff=f.executada!==""&&f.executada!=null&&f.prevista!==""&&f.prevista!=null&&Number.isFinite(Number(f.executada))&&Number.isFinite(Number(f.prevista))?fmt(Number(f.executada)-Number(f.prevista)):"—";
  return `<tr data-report-hole="${escapeHtml(f.id)}"><td class="record-id">${text(f.id)}</td><td class="numeric">${text(f.linha)}</td><td class="numeric">${text(f.posicao)}</td><td class="numeric">${fmt(f.prevista)}</td><td class="numeric">${fmt(f.executada)}</td><td class="numeric">${diff}</td><td>${text(categorias[f.categoria]?.nome??f.categoria)}</td><td>${text(f.status)}</td><td class="numeric">${text(f.tempoLigacao)}</td><td${obsLong(f)?' class="obs-ref"':""}>${obsLong(f)?`Consultar observação do furo ${text(f.id)}`:text(f.observacao)}</td></tr>`;
 }).join("");
 const records=`<section class="page" data-report-page="individual">${heading("Conferência individual dos furos",`${fmt(total,0)} registros · cada linha corresponde a um furo cadastrado.`)}<div class="table-scroll"><table class="data-table individual" data-individual-table><colgroup>${tableColWidths.map(w=>`<col style="width:${w}%">`).join("")}</colgroup><thead><tr><th scope="col">Furo</th><th scope="col">Linha</th><th scope="col">Posição</th><th scope="col">Prof. prevista (m)</th><th scope="col">Prof. executada (m)</th><th scope="col">Diferença (m)</th><th scope="col">Categoria</th><th scope="col">Situação</th><th scope="col">Tempo</th><th scope="col">Observações</th></tr></thead><tbody>${rows||'<tr><td colspan="10">Nenhum furo cadastrado.</td></tr>'}</tbody></table></div></section>`;
 const longObs=furos.filter(obsLong);
 const appendix=longObs.length?`<section class="page" data-report-page="observations">${heading("Observações complementares")}${longObs.map(f=>`<article class="observation" data-observation-hole="${escapeHtml(f.id)}"><h3>Furo ${text(f.id)}</h3><p>${text(f.observacao)}</p></article>`).join("")}</section>`:"";
 const photo=fotoBancada?`<section class="page" data-report-page="reference-photo">${heading("Fotografia de referência da bancada")}<figure class="single-photo">${isStoredPhoto(fotoBancada)?'<img src="'+escapeHtml(fotoBancada)+'" alt="Foto de referência da bancada">':'<p>Fotografia indisponível para impressão.</p>'}<figcaption>Imagem anexada ao cadastro do croqui.</figcaption></figure></section>`:"";
 const gallery=fotos.length?`<section class="page" data-report-page="photos">${heading("Registro fotográfico do carregamento")}<div class="photo-grid">${fotos.map(f=>`<figure class="module-photo">${isStoredPhoto(f?.data)?'<img src="'+escapeHtml(f.data)+'" alt="Foto do carregamento">':'<p>Fotografia indisponível para impressão.</p>'}<figcaption>${text(f?.nome||"Foto do carregamento")}</figcaption></figure>`).join("")}</div></section>`:"";
 return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style>${CROQUI_REPORT_CSS}</style></head><body>${cover}${technical}${model}${records}${appendix}${photo}${gallery}</body></html>`;
}
