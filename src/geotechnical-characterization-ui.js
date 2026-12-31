import {GEO_STATUS,GEO_CONFIDENCE,GEO_FIELDS,GEO_METHODS,GEO_TYPES,GEO_FILL,GEO_OBSERVATIONS,FAMILY_FIELDS,GEO_MAX_FAMILIES,GEO_REFERENCES,GEO_LIMIT,normalizeGeotechnicalDetails,encodeGeotechnicalDetails,descriptorClass,GEO_REPORT_KEYS,geotechnicalGlossary} from "./geotechnical-characterization.js";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const photos={
 core:{path:"core.png",url:"https://www.usgs.gov/media/images/core-research-center-rock-core",caption:"Testemunhos de rocha — USGS Core Research Center."},
 fractures:{path:"fractures.png",url:"https://www.usgs.gov/media/images/bed-oriented-fracturing-lockatong-formation-newark-basin",caption:"Fraturas orientadas em uma formação rochosa — USGS."},
 outcrop:{path:"outcrop.png",url:"https://www.usgs.gov/media/images/striated-outcrop",caption:"Exemplo de afloramento e superfícies visíveis — USGS."}
};
const diagrams={
 spacing:'<rect x="15" y="15" width="230" height="100" rx="8" fill="#64748b"/><path d="M55 15L95 115M120 15L160 115M185 15L225 115" stroke="#e2e8f0" stroke-width="4"/><path d="M91 64H143M91 58V70M143 58V70" stroke="#fde047" stroke-width="3"/><text x="116" y="51">espaçamento</text>',
 trace:'<rect x="15" y="15" width="230" height="100" rx="8" fill="#64748b"/><path d="M45 90L175 35" stroke="#e2e8f0" stroke-width="5"/><path d="M42 78L170 23M38 73L46 84M166 18L174 29" stroke="#fde047" stroke-width="3"/><text x="145" y="105">traço visível</text>',
 aperture:'<path d="M15 20H108L100 60L108 110H15ZM245 20H152L160 60L152 110H245Z" fill="#64748b"/><path d="M100 60H160M100 54V66M160 54V66" stroke="#fde047" stroke-width="3"/><text x="130" y="46">abertura</text>',
 dip:'<path d="M20 105H240" stroke="#e2e8f0" stroke-dasharray="5 5"/><path d="M45 105L190 30" stroke="#94a3b8" stroke-width="5"/><path d="M90 105A45 45 0 0 0 85 84" stroke="#fde047" stroke-width="3" fill="none"/><text x="118" y="80">mergulho</text>',
 direction:'<circle cx="130" cy="65" r="43" fill="none" stroke="#94a3b8" stroke-width="2"/><path d="M130 22V108M87 65H173" stroke="#64748b" stroke-width="1"/><text x="130" y="17">N</text><text x="186" y="69">L</text><text x="130" y="124">S</text><text x="73" y="69">O</text><path d="M130 65L163 87L157 74M163 87L148 87" stroke="#fde047" stroke-width="3" fill="none"/>'
};
const options=(values,selected="")=>Object.entries(values).map(([k,label])=>'<option value="'+esc(k)+'"'+(k===selected?" selected":"")+'>'+esc(label)+'</option>').join("");
const listOptions=(values,selected="")=>'<option value="">Selecione...</option>'+values.map(v=>'<option value="'+esc(v)+'"'+(v===selected?" selected":"")+'>'+esc(v)+'</option>').join("");
const guide=(key)=>{
 const f=GEO_FIELDS[key],photo=photos[f.photo],ref=GEO_REFERENCES[key];
 return '<p>'+esc(f.help)+'</p>'+(f.diagram?'<svg class="ei-geo-diagram" viewBox="0 0 260 132" role="img" aria-label="Esquema didático: '+esc(f.label)+'" xmlns="http://www.w3.org/2000/svg">'+diagrams[f.diagram]+'</svg><small>Esquema ilustrativo, sem escala.</small>':"")+(photo?'<figure><img loading="lazy" width="320" alt="'+esc(photo.caption)+'" src="/images/geotecnia/'+photo.path+'"><figcaption>'+esc(photo.caption)+' Foto didática, não é evidência do projeto. <a href="'+photo.url+'" target="_blank" rel="noopener noreferrer">Fonte / USGS (domínio público)</a></figcaption></figure>':"")+(ref?'<p><a href="'+ref.url+'" target="_blank" rel="noopener noreferrer">'+esc(ref.name)+'</a></p>':"");
};
export const GEOTECHNICAL_EXTRA_MARKUP=`<textarea name="geotecniaDetalhes" hidden style="display:none" aria-hidden="true"></textarea><div id="ei-geotechnical-extras"></div>`;
const css=`<style>
.ei-geo-field{display:grid;align-content:start;gap:7px;min-width:0}.ei-geo-field.ei-wide{grid-column:1/-1}.ei-geo-field .ei-field{min-width:0}.ei-geo-meta{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.ei-geo-meta select{flex:1;min-width:110px;margin:0}.ei-geo-help{border:1px solid #64748b;background:#202b36;color:#f8fafc;padding:6px 10px;border-radius:7px;cursor:pointer;font-size:12px;font-weight:700}.ei-geo-help:focus-visible{outline:2px solid #f2c400}.ei-geo-guide{padding:12px;background:#17212b;border:1px solid #475569;border-radius:10px;color:#dbe4ec;overflow-wrap:anywhere}.ei-geo-guide[hidden]{display:none}.ei-geo-guide p{margin:0 0 8px!important}.ei-geo-guide a{color:#f3d761;text-decoration:underline}.ei-geo-guide figure{margin:8px 0 0}.ei-geo-guide img{width:100%;height:auto;max-width:440px;border-radius:6px}.ei-geo-guide figcaption,.ei-geo-guide small{font-size:11px;color:#cbd5e1}.ei-geo-diagram{display:block;width:100%;max-width:320px;background:#0d1720;border-radius:8px;margin:8px 0}.ei-geo-diagram text{font-size:11px;fill:#f8fafc;text-anchor:middle}.ei-geo-class{font-size:12px;color:#f3d761;overflow-wrap:anywhere}.ei-geo-extras{display:grid;gap:14px;margin-top:16px}.ei-geo-block{border:1px solid #435364;border-radius:12px;padding:14px;min-width:0}.ei-geo-block h3{margin:0 0 8px;font-size:15px;color:#f8fafc}.ei-geo-block p{margin:4px 0 10px!important}.ei-geo-methods{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(210px,100%),1fr));gap:8px}.ei-geo-method{display:flex!important;gap:8px;align-items:flex-start;color:#e2e8f0;font-size:13px}.ei-geo-method input{width:auto!important;min-height:0!important;margin:3px 0 0!important;flex:none}.ei-geo-family{border:1px solid #475569;border-radius:10px;padding:12px;margin:10px 0}.ei-geo-family-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}.ei-geo-family-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(210px,100%),1fr));gap:12px}.ei-geo-family-grid .ei-field{min-width:0}.ei-geo-note{color:#cbd5e1;font-size:12px}.ei-geo-empty{color:#cbd5e1}.ei-geo-family textarea{width:100%}.ei-geo-family .ei-field span{white-space:normal;overflow-wrap:anywhere}
</style>`;
export function mountGeotechnicalPanel(form){
 const store=form.elements.namedItem("geotecniaDetalhes"),extra=form.querySelector("#ei-geotechnical-extras");if(!store||!extra)return;
 const panel=extra.closest("details"),state=normalizeGeotechnicalDetails(store.value);
 extra.className="ei-geo-extras";
 extra.innerHTML=css+'<section class="ei-geo-block"><h3>Métodos complementares e confiabilidade</h3><p>Marque todos os métodos usados além do principal. Registre a confiabilidade declarada, sem transformar uma estimativa em medição.</p><div class="ei-geo-methods">'+GEO_METHODS.map(m=>'<label class="ei-geo-method"><input type="checkbox" data-geo-method value="'+esc(m)+'"'+(state.methods.includes(m)?" checked":"")+'><span>'+esc(m)+'</span></label>').join("")+'</div><label class="ei-field" style="margin-top:12px"><span>Confiabilidade geral das informações</span><select data-geo-confidence>'+options(GEO_CONFIDENCE,state.confidence)+'</select></label></section><section class="ei-geo-block"><h3>Famílias de descontinuidades</h3><p>Registre cada conjunto separadamente, sem substituir os dados gerais. As medições de uma família não são copiadas para outra.</p><div data-geo-families></div><button class="ei-btn secondary" type="button" data-geo-add>+ Adicionar família</button><p class="ei-geo-note">Até '+GEO_MAX_FAMILIES+' famílias por ficha.</p></section><p class="ei-geo-note">'+esc(GEO_LIMIT)+'</p>';
 const glossary=document.createElement("details");
 glossary.className="ei-geo-block";
 glossary.innerHTML='<summary>Glossário da caracterização — termos e unidades</summary><dl>'+geotechnicalGlossary().map(f=>'<dt><strong>'+esc(f.label)+(f.unit?' ('+esc(f.unit)+')':'')+'</strong></dt><dd style="margin:3px 0 12px">'+esc(f.help)+'</dd>').join("")+'</dl>';
 extra.prepend(glossary);
 let helpSequence=0;
 const extraHelp=(label,title,description)=>{
  if(!label)return;
  const w=document.createElement("div");w.className="ei-geo-field";
  label.before(w);w.append(label);
  const id="ei-geo-help-"+(++helpSequence),button=document.createElement("button"),guideBox=document.createElement("div");
  button.type="button";button.className="ei-geo-help";button.textContent="? Ajuda";button.setAttribute("aria-label","Ajuda: "+title);button.setAttribute("aria-controls",id);button.setAttribute("aria-expanded","false");
  guideBox.id=id;guideBox.className="ei-geo-guide";guideBox.hidden=true;guideBox.textContent=description;
  button.onclick=()=>{guideBox.hidden=!guideBox.hidden;button.setAttribute("aria-expanded",String(!guideBox.hidden));};
  w.append(button,guideBox);
 };
 extraHelp(extra.querySelector("[data-geo-confidence]")?.closest("label"),"Confiabilidade geral","Alta: evidência identificável e documentada; média: evidência parcial; baixa: estimativa ou evidência limitada. É uma declaração do responsável, não uma validação automática.");
 const methodList=extra.querySelector(".ei-geo-methods");
 extraHelp(methodList,"Métodos complementares","Marque os procedimentos realmente utilizados; seleções repetidas com o método principal são consolidadas sem duplicação no relatório.");
 const adorn=(wrapper,key,origin="",primary=false)=>{
  const meta=document.createElement("div");meta.className="ei-geo-meta";
  if(primary?GEO_OBSERVATIONS.includes(key):true)meta.innerHTML='<select '+(primary?'data-geo-origin="'+key+'"':'data-family-origin="'+key+'"')+' aria-label="Origem — '+esc(GEO_FIELDS[key].label)+'">'+options(GEO_STATUS,origin)+'</select>';
  const id="ei-geo-help-"+(++helpSequence);
  const btn=document.createElement("button");btn.type="button";btn.className="ei-geo-help";btn.textContent="? Ajuda";btn.setAttribute("aria-expanded","false");btn.setAttribute("aria-controls",id);btn.setAttribute("aria-label","Ajuda: "+GEO_FIELDS[key].label);meta.append(btn);
  const section=document.createElement("div");section.id=id;section.className="ei-geo-guide";section.hidden=true;
  btn.addEventListener("click",()=>{section.hidden=!section.hidden;btn.setAttribute("aria-expanded",String(!section.hidden));if(!section.hidden&&!section.innerHTML)section.innerHTML=guide(key);});
  wrapper.append(meta,section);
  if(GEO_REFERENCES[key]){const c=document.createElement("div");c.className="ei-geo-class";c.dataset.geoClass=key;c.setAttribute("aria-live","polite");wrapper.append(c);}
 };
 for(const key of GEO_REPORT_KEYS){
  if(!GEO_FIELDS[key])continue;const ctrl=form.elements.namedItem(key),label=ctrl?.closest(".ei-field");if(!label)continue;
  const w=document.createElement("div");w.className="ei-geo-field"+(label.classList.contains("ei-wide")?" ei-wide":"");label.before(w);w.append(label);adorn(w,key,state.origins[key],true);
 }
 const familyHost=extra.querySelector("[data-geo-families]"),add=extra.querySelector("[data-geo-add]");
 function drawFamilies(){
  familyHost.replaceChildren();
  if(!state.families.length)familyHost.innerHTML='<p class="ei-geo-empty">Nenhuma família individual registrada.</p>';
  for(const [i,f] of state.families.entries()){
   const box=document.createElement("div");box.className="ei-geo-family";
   box.innerHTML='<div class="ei-geo-family-head"><h3>Família '+(i+1)+'</h3><button type="button" class="ei-btn secondary" data-geo-remove>Remover família</button></div><div class="ei-geo-family-grid"><label class="ei-field"><span>Identificação da família</span><input data-family-name maxlength="80" placeholder="Ex.: F1" value="'+esc(f.name)+'"></label><label class="ei-field"><span>Tipo de descontinuidade</span><select data-family-type>'+listOptions(GEO_TYPES,f.type)+'</select></label><label class="ei-field"><span>Confiabilidade da família</span><select data-family-confidence>'+options(GEO_CONFIDENCE,f.confidence)+'</select></label></div><div class="ei-geo-family-grid" data-family-fields style="margin-top:10px"></div><label class="ei-field" style="margin-top:10px"><span>Observações da família</span><textarea data-family-notes rows="2" maxlength="180">'+esc(f.notes)+'</textarea></label>';
   familyHost.append(box);
   extraHelp(box.querySelector("[data-family-name]").closest("label"),"Identificação da família","Use uma identificação que diferencie o conjunto de outros conjuntos observados, por exemplo F1 ou J1. Não representa uma classificação automática.");
   extraHelp(box.querySelector("[data-family-type]").closest("label"),"Tipo de descontinuidade","Selecione o tipo identificado na observação ou marque não avaliada. Registre um conjunto por ficha de família.");
   extraHelp(box.querySelector("[data-family-confidence]").closest("label"),"Confiabilidade da família","Registre o grau de confiança neste conjunto específico; não precisa ser igual ao grau geral da ficha.");
   extraHelp(box.querySelector("[data-family-notes]").closest("label"),"Observações da família","Anote limitações, área observada ou referência do levantamento desta família; não presuma condições não observadas.");
   const grid=box.querySelector("[data-family-fields]");
   for(const key of FAMILY_FIELDS){
    const def=GEO_FIELDS[key],w=document.createElement("div");w.className="ei-geo-field";
    w.innerHTML='<label class="ei-field"><span>'+esc(def.label+(def.unit?" ("+def.unit+")":""))+'</span>'+(def.unit?'<input type="number" step="any" inputmode="decimal" data-family-value="'+key+'" value="'+esc(f.values[key])+'">':'<select data-family-value="'+key+'">'+listOptions(GEO_FILL,f.values[key])+'</select>')+'</label>';
    grid.append(w);adorn(w,key,f.origins[key]);
   }
   box.querySelector("[data-geo-remove]").onclick=()=>{readState();if(!window.confirm("Remover esta família da ficha em edição?"))return;state.families.splice(i,1);drawFamilies();sync();};
  }
  add.disabled=state.families.length>=GEO_MAX_FAMILIES;
  updateClasses();
 }
 function readState(){
  state.origins={};for(const el of panel.querySelectorAll("[data-geo-origin]"))if(el.value)state.origins[el.dataset.geoOrigin]=el.value;
  state.methods=[...extra.querySelectorAll("[data-geo-method]:checked")].map(el=>el.value);
  state.confidence=extra.querySelector("[data-geo-confidence]").value;
  state.families=[...familyHost.querySelectorAll(".ei-geo-family")].map(box=>{
   const values={},origins={};
   for(const el of box.querySelectorAll("[data-family-value]"))if(el.value)values[el.dataset.familyValue]=el.value;
   for(const el of box.querySelectorAll("[data-family-origin]"))if(el.value)origins[el.dataset.familyOrigin]=el.value;
   return {name:box.querySelector("[data-family-name]").value,type:box.querySelector("[data-family-type]").value,confidence:box.querySelector("[data-family-confidence]").value,notes:box.querySelector("[data-family-notes]").value,values,origins};
  });
 }
 function updateClasses(){
  for(const el of panel.querySelectorAll("[data-geo-class]")){
   const key=el.dataset.geoClass,wrapper=el.closest(".ei-geo-field"),ctrl=wrapper.querySelector("[data-family-value]")||form.elements.namedItem(key),origin=wrapper.querySelector("[data-family-origin],[data-geo-origin]")?.value||"";
   const classification=descriptorClass(key,ctrl?.value,origin);
   el.textContent=classification?"Classe descritiva: "+classification+" · "+GEO_STATUS[origin]:"";
  }
 }
 function sync(notify=true){readState();store.value=encodeGeotechnicalDetails(state)||(Object.keys(GEO_FIELDS).some(key=>String(form.elements.namedItem(key)?.value||"").trim())?JSON.stringify(normalizeGeotechnicalDetails(state)):"");updateClasses();if(notify)store.dispatchEvent(new Event("input",{bubbles:true}));}
 add.onclick=()=>{readState();if(state.families.length>=GEO_MAX_FAMILIES)return;state.families.push({name:"",type:"",confidence:"",values:{},origins:{},notes:""});drawFamilies();sync();familyHost.lastElementChild?.querySelector("[data-family-name]")?.focus();};
 drawFamilies();
 const onChange=e=>{if(e.target===store)return;if(e.target.matches("input,select,textarea"))sync();};
 panel.addEventListener("input",onChange,true);panel.addEventListener("change",onChange,true);
 form.addEventListener("reset",()=>setTimeout(()=>{if(!form.isConnected)return;const fresh=normalizeGeotechnicalDetails(store.value);Object.assign(state,fresh);for(const el of panel.querySelectorAll("[data-geo-origin]"))el.value=state.origins[el.dataset.geoOrigin]||"";for(const el of extra.querySelectorAll("[data-geo-method]"))el.checked=state.methods.includes(el.value);extra.querySelector("[data-geo-confidence]").value=state.confidence;drawFamilies();sync();},0));
}
