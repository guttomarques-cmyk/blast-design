import {TEAM_MODULE,isAttendance,attendanceRows,snapshotStaff} from "./team-attendance.js";
import {COMPARISON_MODULE,comparisonNotice,comparisonRows} from "./comparison-record.js";
import {reportPhotos,reportFragmentationRecord,REPORT_PRINT_CSS} from "./report-presentation.js";
import {prepareReportAssets,installReportPrintControls} from "./report-readiness.js";

export const reportEscape=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const lines=v=>reportEscape(v).replace(/\n/g,"<br>");
const scalars=v=>typeof v==="string"||typeof v==="number"||typeof v==="boolean";
const present=v=>scalars(v)&&String(v).trim()!==""&&!/^data:/i.test(String(v));
const extraLabels={custoTotalApurado:"Custo total apurado (R$)",custoSubtotalInformado:"Subtotal informado (R$)",custoPorToneladaApurado:"Custo por tonelada (R$/t)",custoApuracaoCompleta:"Apuração",custoCategoriasPreenchidas:"Categorias preenchidas",dataAnalise:"Data da análise",custoTotal:"Custo total (R$)",custoPorTonelada:"Custo por tonelada (R$/t)",completude:"Completude (%)",modo:"Modo",nivel:"Nível"};
const fieldLabel=k=>String(k).replace(/([a-zà-ú0-9])([A-Z])/g,"$1 $2").replace(/[_-]/g," ").replace(/^./,s=>s.toUpperCase());
const internal=k=>k.startsWith("_")||["fotos","photos","imageData","svg2d","svg3d","versaoComparativo"].includes(k);

export function reportTable(record,fields=[]){
 const labels=new Map(fields.map(([key,label])=>[key,label]));
 const values=Object.entries(record||{}).filter(([key,value])=>!internal(key)&&present(value));
 const order=new Map(fields.map(([key],i)=>[key,i]));
 values.sort(([a],[b])=>(order.get(a)??999)-(order.get(b)??999));
 return values.length?'<table class="data-table"><tbody>'+values.map(([key,value])=>'<tr><th>'+reportEscape(labels.get(key)||extraLabels[key]||fieldLabel(key))+'</th><td>'+lines(value)+'</td></tr>').join("")+'</tbody></table>':'<p class="empty">Nenhum dado preenchido neste registro.</p>';
}

// The project identity is contextual; project attachments belong to its own
// report rather than being copied into every operational module.
export function moduleRecordHtml(name,record,fields=[],index=0,projectLabel=""){
 if(name===TEAM_MODULE){
  if(!isAttendance(record))return "";
  const staff=snapshotStaff(record.presentes);
  return '<article class="record"><h3>'+reportEscape(record.operacao||"Operação")+'</h3>'+(projectLabel?'<p><strong>Projeto:</strong> '+reportEscape(projectLabel)+'</p>':'')+'<p><strong>Data:</strong> '+reportEscape(record.data||"—")+' · <strong>Presentes:</strong> '+staff.length+'</p>'+(staff.length?'<table class="data-table"><thead><tr><th>Funcionário presente</th><th>Função</th></tr></thead><tbody>'+staff.map(p=>'<tr><td>'+reportEscape(p.nome)+'</td><td>'+reportEscape(p.funcao||"—")+'</td></tr>').join("")+'</tbody></table>':'<p class="empty">Nenhum funcionário marcado como presente nesta operação.</p>')+'</article>';
 }
 const heading=record?.codigo||record?.nome||record?.bancada||record?.dataAnalise||record?.data||"Registro "+(index+1);
 let details=name==="Engenharia de Fragmentação"?reportFragmentationRecord(record,reportEscape):reportTable(record,fields)+reportPhotos(record?.fotos,name,reportEscape);
 if(name===COMPARISON_MODULE){
  const notice=comparisonNotice(record);
  if(notice)details='<p class="empty">'+reportEscape(notice)+'</p>'+details;
  else{
   const fmt=(v,unit="")=>v===null?"—":Number(v).toLocaleString("pt-BR",{maximumFractionDigits:2})+(unit?" "+unit:"");
   details+='<h3>Planejado × Executado — desvios documentados</h3><table class="data-table"><thead><tr><th>Indicador</th><th>Planejado</th><th>Executado</th><th>Diferença</th><th>Variação</th></tr></thead><tbody>'+comparisonRows(record).map(r=>"<tr><th>"+reportEscape(r.label)+"</th><td>"+fmt(r.p,r.unit)+"</td><td>"+fmt(r.e,r.unit)+"</td><td>"+fmt(r.difference,r.unit)+"</td><td>"+fmt(r.percent,r.percent===null?"":"%")+"</td></tr>").join("")+"</tbody></table>";
  }
 }
 return '<article class="record"><h3>'+reportEscape(heading)+'</h3>'+(projectLabel?'<p><strong>Projeto:</strong> '+reportEscape(projectLabel)+'</p>':'')+details+'</article>';
}

export function moduleSectionHtml({name,records=[],fields=[],projectLabels={}}){
 if(name===TEAM_MODULE)records=attendanceRows(records);
 return '<section data-report-module="'+reportEscape(name)+'"><h2>'+reportEscape(name)+'</h2><p>'+records.length+(name===TEAM_MODULE?' operação(ões) com presença registrada.':' registro(s) salvo(s).')+'</p>'+
  (records.length?records.map((record,index)=>moduleRecordHtml(name,record,fields,index,projectLabels[record._projectId]||"")).join(""):(name===TEAM_MODULE?'<p class="empty">Nenhuma presença registrada. O cadastro geral não foi incluído.</p>':'<p class="empty">Nenhum registro salvo neste módulo.</p>'))+'</section>';
}

export function moduleReportHtml({title,project=null,scopeLabel,sections,conclusion="",responsible="",note=""}){
 const escaped=reportEscape;
 const documentTitle=title||"Relatório do módulo";
 const date=new Date().toLocaleDateString("pt-BR");
 return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>'+escaped(documentTitle)+'</title><style>'+REPORT_PRINT_CSS+'</style></head><body><header><div class="brand">BLAST DESIGN · DOCUMENTAÇÃO TÉCNICA</div><h1>'+escaped(documentTitle)+'</h1><p><strong>Escopo:</strong> '+escaped(scopeLabel||project?.nome||"Registros da conta")+'</p>'+
  (project?'<p>Cliente: '+escaped(project.cliente||"—")+' · Unidade: '+escaped(project.unidade||"—")+'</p>':'')+
  '<p>Emissão: '+escaped(date)+' · Responsável: '+escaped(responsible||project?.responsavel||"Não informado")+'</p></header>'+
  (note?'<p class="empty">'+escaped(note)+'</p>':'')+sections.map(moduleSectionHtml).join("")+
  (conclusion?'<section><h2>Conclusão e parecer técnico</h2><div class="conclusion">'+lines(conclusion)+'</div></section>':'')+
  '<div class="signature"><p>Responsável: __________________________________________</p></div><div class="footer">Documento gerado a partir dos registros disponíveis. Confira dados, anexos e responsabilidade técnica antes da emissão oficial.</div></body></html>';
}

export function preparePrintableWindow(win,{autoPrint=true}={}){
 if(!win||win.closed)return;
 const controls=installReportPrintControls(win.document,()=>{if(!win.closed){win.focus();win.print();}});
 void (async()=>{
  let count=null;
  try{
   const missing=await prepareReportAssets(win.document);
   if(win.closed)return;
   count=missing.length;
   for(const img of missing){const message=win.document.createElement("p");message.className="empty";message.textContent="Fotografia indisponível para impressão. Confira o registro original.";img.replaceWith(message);}
  }catch{ /* The explicit print button remains available with a warning. */ }
  if(win.closed)return;
  controls.ready(count);
  if(autoPrint)controls.print();
 })();
}

export function writePrintableWindow(win,html,{autoPrint=true}={}){
 if(!win||win.closed)throw new Error("Permita a abertura de janelas para gerar o PDF.");
 win.document.open();win.document.write(html);win.document.close();preparePrintableWindow(win,{autoPrint});return win;
}

export function openModuleReport(config,{windowRef=null,autoPrint=true}={}){
 const win=windowRef||window.open("","_blank");
 if(!win)throw new Error("Permita a abertura de janelas para gerar o PDF.");
 try{return writePrintableWindow(win,moduleReportHtml(config),{autoPrint});}
 catch(error){if(!win.closed)win.close();throw error;}
}
