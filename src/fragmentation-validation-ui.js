import {CHECKS,BASIS,normalizeValidationDraft,evaluatePhotoValidation,recordDocumentaryReview,validationStatusLabel,validationReportLines} from "./fragmentation-validation.js";
const checkOptions=[["unknown","Não avaliada"],["yes","Adequada"],["no","Inadequada"]];
const field=(key,label,type="text",attrs="")=>'<label class="field">'+label+'<input data-fv="'+key+'" type="'+type+'" '+attrs+'></label>';
const select=(key,label,options)=>'<label class="field">'+label+'<select data-fv="'+key+'">'+options.map(([id,title])=>'<option value="'+id+'">'+title+'</option>').join("")+'</select></label>';
const numberAttrs='min="0" step="any" inputmode="decimal"';
export function mountFragmentationValidation(target,{getInput}) {
  target.innerHTML='<h2 style="margin-bottom:8px">Validação e rastreabilidade</h2><p class="hint" id="fv-overview" role="status">Selecione uma fotografia.</p><details id="fv-details"><summary style="cursor:pointer;font-weight:700;color:var(--yellow)">Conferência da fotografia e documentação técnica</summary>'+
    '<div class="fields" style="margin-top:12px">'+
    select("source","Origem declarada",[["unknown","Não informada"],["original","Fotografia original"],["historical","Registro histórico"],["third_party","Recebida de terceiro"]])+
    field("sourceRef","Identificação da evidência / arquivo","text",'maxlength="140"')+field("captureDate","Data da captura","date")+
    CHECKS.map(([k,l])=>select(k,l,checkOptions)).join("")+
    '</div><h3 style="font-size:13px;margin:18px 0 9px">Rastreabilidade da escala</h3><div class="fields">'+
    field("instrument","Objeto de referência / instrumento","text",'maxlength="140"')+field("serial","Série ou identificação","text",'maxlength="140"')+
    field("certificate","Documento de calibração / referência (se aplicável)","text",'maxlength="140"')+field("certificateUntil","Validade do documento (se aplicável)","date")+
    '</div><h3 style="font-size:13px;margin:18px 0 9px">Resultado independente (opcional)</h3><p class="hint">Registre somente resultados já medidos. O sistema só calcula diferenças para a mesma fotografia e a mesma base aparente declaradas. Não converte área em massa.</p><div class="fields">'+
    field("referenceSource","Identificação da fonte independente","text",'maxlength="300"')+field("referenceMethod","Método documentado","text",'maxlength="140"')+
    field("referenceDate","Data da referência","date")+select("referenceBasis","Base da distribuição",Object.entries(BASIS))+
    select("referenceScope","Escopo da referência",[["unknown","Não identificado"],["same_photo","Mesma fotografia"],["different_sample","Outra amostra"]])+
    ["p20","p50","p80","p90"].map(k=>field(k,k.toUpperCase()+" de referência (cm)","number",numberAttrs)).join("")+
    field("referenceUncertainty","Incerteza declarada (± cm, se disponível)","number",numberAttrs)+field("uncertaintySource","Fonte da incerteza","text",'maxlength="140"')+
    '</div><h3 style="font-size:13px;margin:18px 0 9px">Revisão documental</h3><div class="fields">'+field("reviewer","Responsável pela revisão","text",'maxlength="140"')+
    '<label class="field wide">Observações<textarea data-fv="notes" maxlength="800" rows="2"></textarea></label></div>'+
    '<label class="hint" style="display:flex;gap:6px;align-items:flex-start;margin-top:12px"><input id="fv-confirm" type="checkbox"> Conferi os dados e as pendências desta fotografia. Esta revisão não certifica precisão científica nem libera operação.</label>'+
    '<div class="actions"><button id="fv-review" class="btn secondary" type="button">Registrar revisão documental</button></div><p id="fv-message" class="hint" role="status"></p><div id="fv-result" class="hint" style="overflow-wrap:anywhere;line-height:1.6"></div></details>';
  const inputs=[...target.querySelectorAll("[data-fv]")], overview=target.querySelector("#fv-overview"), result=target.querySelector("#fv-result");
  const confirm=target.querySelector("#fv-confirm"), message=target.querySelector("#fv-message"), button=target.querySelector("#fv-review");
  let review=null;
  const read=()=>normalizeValidationDraft(Object.fromEntries(inputs.map(input=>[input.dataset.fv,input.value])));
  const input=()=>{const current=getInput();return current?{...current,draft:read(),review}:null;};
  function refresh() {
    const current=input();
    for(const node of [...inputs,button,confirm]) node.disabled=!current;
    result.replaceChildren();
    if(!current){overview.textContent="Selecione uma fotografia para registrar a revisão.";return;}
    const evaluation=evaluatePhotoValidation(current);
    if(review && !evaluation.review){review=null;confirm.checked=false;message.textContent="Os dados foram alterados; a revisão anterior não se aplica. Renove a revisão após conferir.";}
    overview.textContent=validationStatusLabel(evaluation)+" · "+evaluation.warnings.length+" pendência(s) documental(is).";
    button.disabled=!current.photo.analysis?.count;
    for(const line of validationReportLines(evaluation)){
      const p=document.createElement("p");p.style.margin="8px 0";p.textContent=line;result.append(p);
    }
  }
  for(const node of inputs) node.addEventListener("input",()=>{confirm.checked=false;message.textContent="";refresh();});
  button.addEventListener("click",()=>{
    const current=input();if(!current)return;
    const next=recordDocumentaryReview(current,confirm.checked);
    if(!next){message.textContent="Informe o revisor, confira os resultados e marque a declaração de revisão. É preciso ter uma medição nesta fotografia.";return;}
    review=next;confirm.checked=false;message.textContent="Revisão documental registrada nesta edição. Salve a análise para manter no histórico.";refresh();
  });
  return {
    read, getReview:()=>review,
    load(draft,savedReview){const d=normalizeValidationDraft(draft);inputs.forEach(node=>node.value=d[node.dataset.fv]??"");review=savedReview||null;confirm.checked=false;message.textContent="";refresh();},
    refresh
  };
}
