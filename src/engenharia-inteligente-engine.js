/**
 * Núcleo de governança e qualidade da Engenharia Inteligente.
 * Não calcula nem recomenda parâmetros operacionais de desmonte.
 * Modelos técnicos permanecem bloqueados até documentação e validação independentes.
 */

export const ENGINEERING_MODELS = Object.freeze([
  { id: "langefors-kihlstrom", name: "Langefors–Kihlström", domain: "Referência de engenharia de desmonte", status: "catalogado_nao_implementado", executable: false },
  { id: "ash", name: "Ash", domain: "Referência de engenharia de desmonte", status: "catalogado_nao_implementado", executable: false },
  { id: "kuz-ram", name: "Kuz-Ram", domain: "Referência para análise de fragmentação", status: "catalogado_nao_implementado", executable: false },
  { id: "cunningham", name: "Cunningham", domain: "Referência para análise de fragmentação", status: "catalogado_nao_implementado", executable: false }
]);

const hasValue = value => value !== undefined && value !== null && String(value).trim() !== "";

export const ENGINEERING_DATA_DICTIONARY = Object.freeze([
  { key: "projeto", label: "Projeto / identificação", category: "Identificação", defaultUnit: null, nature: "informado" },
  { key: "litologia", label: "Litologia", category: "Geologia", defaultUnit: null, nature: "observado_ou_informado" },
  { key: "maciço", label: "Condição do maciço", category: "Geologia", defaultUnit: null, nature: "observado_ou_informado" },
  { key: "altura", label: "Altura da bancada", category: "Geometria", defaultUnit: "m", nature: "medido_ou_informado" },
  { key: "extensao", label: "Extensão da frente", category: "Geometria", defaultUnit: "m", nature: "medido_ou_informado" },
  { key: "largura", label: "Largura da praça", category: "Geometria", defaultUnit: "m", nature: "medido_ou_informado" },
  { key: "diametro", label: "Diâmetro de perfuração existente", category: "Perfuração", defaultUnit: "mm ou pol", nature: "medido_ou_informado" },
  { key: "profundidade", label: "Profundidade medida/informada", category: "Perfuração", defaultUnit: "m", nature: "medido_ou_informado" },
  { key: "fragmentacao", label: "Resultado pós-detonação", category: "Resultado observado", defaultUnit: null, nature: "observado" },
  { key: "historico", label: "Histórico/evidências", category: "Histórico", defaultUnit: null, nature: "documentado" },
  { key: "rqdObservado", label: "RQD observado", category: "Geomecânica", defaultUnit: "%", nature: "medido_ou_informado" },
  { key: "ucsObservada", label: "UCS observada", category: "Geomecânica", defaultUnit: "MPa", nature: "medido_ou_informado" },
  { key: "espacamentoDescontinuidades", label: "Espaçamento de descontinuidades", category: "Geomecânica", defaultUnit: "m", nature: "medido_ou_informado" },
  { key: "persistenciaDescontinuidades", label: "Persistência de descontinuidades", category: "Geomecânica", defaultUnit: "m", nature: "medido_ou_informado" },
  { key: "aberturaDescontinuidades", label: "Abertura de descontinuidades", category: "Geomecânica", defaultUnit: "mm", nature: "medido_ou_informado" },
  { key: "mergulhoDescontinuidades", label: "Mergulho das descontinuidades", category: "Geomecânica", defaultUnit: "graus", nature: "medido_ou_informado" },
  { key: "direcaoMergulho", label: "Direção do mergulho", category: "Geomecânica", defaultUnit: "graus", nature: "medido_ou_informado" },
  { key: "metodoCaracterizacao", label: "Método de caracterização", category: "Rastreabilidade", defaultUnit: null, nature: "metadado" },
  { key: "fonteCaracterizacao", label: "Fonte documental da caracterização", category: "Rastreabilidade", defaultUnit: null, nature: "metadado" },
  { key: "responsavel", label: "Responsável pela análise", category: "Responsabilidade", defaultUnit: null, nature: "metadado" }
]);

export function assessDataQuality(sections = []) {
  const items = sections.flatMap(section =>
    (section.fields || []).map(field => {
      const present = hasValue(field.value);
      const sourceKnown = hasValue(field.source);
      const unitKnown = !field.requiresUnit || hasValue(field.unit);
      const valid = typeof field.validate === "function" ? field.validate(field.value) : true;
      const metadataGaps = present ? [
        ...(!sourceKnown ? ["source"] : []),
        ...(sourceKnown && !hasValue(field.sourceType) ? ["sourceType"] : []),
        ...(sourceKnown && !hasValue(field.method) ? ["method"] : []),
        ...(sourceKnown && !hasValue(field.capturedAt) ? ["capturedAt"] : []),
        ...(sourceKnown && !hasValue(field.responsible) ? ["responsible"] : [])
      ] : [];
      let status = "complete";
      if (!present && field.required) status = "missing_required";
      else if (!present) status = "missing_optional";
      else if (!unitKnown) status = "missing_unit";
      else if (!valid) status = "invalid";
      else if (!sourceKnown) status = "source_unverified";
      else if (metadataGaps.length) status = "provenance_incomplete";
      return {
        key: field.key,
        label: field.label || field.key,
        section: section.id || section.label || "Geral",
        required: Boolean(field.required),
        status,
        valuePresent: present,
        value: present ? field.value : null,
        unit: field.requiresUnit ? (hasValue(field.unit) ? field.unit : null) : (field.unit || null),
        source: hasValue(field.source) ? field.source : null,
        sourceType: hasValue(field.sourceType) ? field.sourceType : null,
        method: hasValue(field.method) ? field.method : null,
        capturedAt: hasValue(field.capturedAt) ? field.capturedAt : null,
        responsible: hasValue(field.responsible) ? field.responsible : null,
        sourceKnown,
        unitKnown,
        valid,
        metadataGaps,
        provenanceComplete: present && metadataGaps.length === 0
      };
    })
  );

  const required = items.filter(item => item.required);
  const blocking = items.filter(item => ["missing_required", "missing_unit", "invalid"].includes(item.status));
  const provenancePending = items.filter(item => item.valuePresent && item.metadataGaps.length > 0);
  const completeRequired = required.filter(item => item.status === "complete").length;
  const readiness = blocking.length ? "insuficiente" :
    provenancePending.length || items.some(item => item.status === "missing_optional") ? "revisao_necessaria" : "pronto_para_revisao";

  return {
    items,
    total: items.length,
    required: required.length,
    completeRequired,
    blockingCount: blocking.length,
    provenancePendingCount: provenancePending.length,
    provenanceCompleteCount: items.filter(item => item.provenanceComplete).length,
    readiness,
    note: "Prontidão dos dados não representa validação do modelo nem aprovação para execução."
  };
}

export function getEngineeringModel(modelId) {
  return ENGINEERING_MODELS.find(model => model.id === modelId) || null;
}

export function canExecuteEngineeringModel(modelId) {
  const model = getEngineeringModel(modelId);
  return Boolean(model && model.executable && model.status === "validado");
}

/**
 * Verifica se dois cenários usam bases econômicas comparáveis.
 * Não decide qual cenário é tecnicamente superior.
 */
export function compareScenarioBasis(current = {}, alternative = {}) {
  const dimensions = ["currency", "massUnit", "period", "scope", "allocationMethod"];
  const differences = dimensions
    .filter(key => !hasValue(current[key]) || !hasValue(alternative[key]) || current[key] !== alternative[key])
    .map(key => ({
      key,
      current: current[key] ?? null,
      alternative: alternative[key] ?? null
    }));

  return {
    comparable: differences.length === 0,
    differences,
    conclusion: differences.length === 0
      ? "Bases declaradas equivalentes; ainda é necessária revisão da qualidade dos valores."
      : "Não comparar os custos como equivalentes até corrigir as diferenças de base."
  };
}

/**
 * Valida somente uma distribuição granulométrica medida/informada.
 * Não estima fragmentação nem prescreve parâmetros de desmonte.
 */
export function validateFragmentationMeasurement(data = {}) {
  const keys = ["d10Observado", "d50Observado", "d80Observado"];
  const supplied = keys.filter(key => hasValue(data[key]));
  const errors = [];
  const hasMeasurement = supplied.length > 0 ||
    hasValue(data.percentualFinosObservado) || hasValue(data.percentualMatacoesObservado);
  if (!hasMeasurement) return { hasMeasurement: false, valid: true, errors };

  const values = {};
  if (supplied.length > 0) {
    for (const key of keys) {
      if (!hasValue(data[key])) {
        errors.push("Informe D10, D50 e D80 em conjunto para registrar os percentis granulométricos.");
        break;
      }
      const value = Number(data[key]);
      if (!Number.isFinite(value) || value <= 0) errors.push(key + ": informe um valor positivo em milímetros.");
      else values[key] = value;
    }
  }
  if (hasValue(data.amostrasFragmentacao)) {
    const count = Number(data.amostrasFragmentacao);
    if (!Number.isInteger(count) || count <= 0) errors.push("Número de amostras/imagens deve ser um inteiro positivo.");
  }
  if (values.d10Observado && values.d50Observado && values.d10Observado > values.d50Observado)
    errors.push("D10 não pode ser maior que D50.");
  if (values.d50Observado && values.d80Observado && values.d50Observado > values.d80Observado)
    errors.push("D50 não pode ser maior que D80.");

  for (const key of ["percentualFinosObservado", "percentualMatacoesObservado"]) {
    if (!hasValue(data[key])) continue;
    const value = Number(data[key]);
    if (!Number.isFinite(value) || value < 0 || value > 100)
      errors.push(key + ": informe um percentual entre 0 e 100.");
  }
  if (hasValue(data.percentualFinosObservado) && hasValue(data.percentualMatacoesObservado)) {
    const sum = Number(data.percentualFinosObservado) + Number(data.percentualMatacoesObservado);
    if (Number.isFinite(sum) && sum > 100)
      errors.push("A soma dos percentuais de finos e matacões não pode ultrapassar 100%.");
  }
  if (!hasValue(data.metodoMedicaoFragmentacao))
    errors.push("Informe o método utilizado para obter os dados de fragmentação.");
  return { hasMeasurement: true, valid: errors.length === 0, errors };
}


/**
 * Consistência de dados geológicos/geomecânicos observados.
 * Não calcula classes geomecânicas nem recomenda parâmetros operacionais.
 */
export function validateGeomechanicalCharacterization(data = {}) {
  const errors = [];
  const fields = [
    ["rqdObservado", "RQD", 0, 100],
    ["ucsObservada", "Resistência à compressão uniaxial", 0, Infinity],
    ["espacamentoDescontinuidades", "Espaçamento entre descontinuidades", 0, Infinity],
    ["persistenciaDescontinuidades", "Persistência das descontinuidades", 0, Infinity],
    ["aberturaDescontinuidades", "Abertura das descontinuidades", 0, Infinity],
    ["mergulhoDescontinuidades", "Mergulho", 0, 90],
    ["direcaoMergulho", "Direção do mergulho", 0, 360]
  ];
  const supplied = fields.filter(([key]) => hasValue(data[key]));
  for (const [key, label, min, max] of supplied) {
    const value = Number(data[key]);
    if (!Number.isFinite(value) || value < min || value > max || (min === 0 && key !== "rqdObservado" && value === 0))
      errors.push(label + ": valor fora da faixa válida ou unidade incorreta.");
  }
  const hasAny = supplied.length > 0 ||
    ["alteracaoRocha","condicaoAguaGeomecanica","tipoDescontinuidade","preenchimentoDescontinuidades"].some(key=>hasValue(data[key]));
  if (hasAny && !hasValue(data.metodoCaracterizacao))
    errors.push("Informe o método de caracterização geológica/geomecânica.");
  if (hasAny && !hasValue(data.fonteCaracterizacao))
    errors.push("Informe a fonte documental ou registro de campo da caracterização.");
  return { hasCharacterization: hasAny, valid: errors.length === 0, errors };
}


/**
 * Verifica consistência de registros existentes de perfuração e controle de qualidade.
 * Mantém separados valores planejados e executados; não calcula parâmetros de projeto.
 */
export function validateDrillingRecord(record = {}) {
  const errors = [];
  const positive = [
    ["diametro", "Diâmetro nominal"],
    ["profundidade", "Profundidade registrada"],
    ["profundidadePlanejada", "Profundidade planejada"],
    ["profundidadeExecutada", "Profundidade executada"],
    ["afastamentoPlanejado", "Afastamento planejado"],
    ["espacamentoPlanejado", "Espaçamento planejado"],
    ["afastamentoExecutado", "Afastamento executado"],
    ["espacamentoExecutado", "Espaçamento executado"]
  ];
  const supplied = positive.filter(([key]) => hasValue(record[key]));
  for (const [key, label] of supplied) {
    const value = Number(record[key]);
    if (!Number.isFinite(value) || value <= 0)
      errors.push(label + ": valor deve ser numérico e maior que zero.");
  }
  for (const key of ["quantidade", "quantidadePlanejada", "quantidadeExecutada"]) {
    if (!hasValue(record[key])) continue;
    const value = Number(record[key]);
    if (!Number.isInteger(value) || value <= 0)
      errors.push(key + ": informe uma quantidade inteira maior que zero.");
  }
  const hasData = supplied.length > 0 ||
    ["equipamento", "bancada", "diametro", "quantidade", "identificacaoFuro", "conformidade"].some(key => hasValue(record[key]));
  return { hasData, valid: errors.length === 0, errors };
}

/**
 * Valida coerência básica de medições sismográficas já registradas.
 * Ausência de metadados de calibração gera alerta de rastreabilidade, não aprovação.
 */
export function validateVibrationMeasurement(record = {}) {
  const errors = [];
  const warnings = [];
  const numeric = [
    ["ppv", "PPV", true],
    ["frequencia", "Frequência dominante", false],
    ["distancia", "Distância sensor-fonte", false],
    ["componenteTransversal", "Componente transversal", true],
    ["componenteVertical", "Componente vertical", true],
    ["componenteLongitudinal", "Componente longitudinal", true]
  ];
  const supplied = numeric.filter(([key]) => hasValue(record[key]));
  for (const [key, label, allowZero] of supplied) {
    const value = Number(record[key]);
    if (!Number.isFinite(value) || value < 0 || (!allowZero && value === 0))
      errors.push(label + ": valor inválido ou unidade incorreta.");
  }
  const hasMeasurement = supplied.length > 0;
  if (hasMeasurement) {
    for (const [key, label] of [["ppv", "PPV"], ["frequencia", "frequência"], ["distancia", "distância do sensor"]]) {
      if (!hasValue(record[key])) errors.push("Registro sismográfico sem " + label + ".");
    }
  }
  if (hasMeasurement && !hasValue(record.sismografo)) warnings.push("Fabricante/modelo do sismógrafo não informado.");
  if (hasMeasurement && !hasValue(record.numeroSerie)) warnings.push("Número de série do sismógrafo não informado.");
  if (hasMeasurement && !hasValue(record.certificadoCalibracao)) warnings.push("Certificado de calibração/rastreabilidade não informado.");
  if (hasMeasurement && !hasValue(record.validadeCalibracao)) warnings.push("Validade da calibração não informada.");
  if (hasMeasurement && !hasValue(record.pontoMonitoramento)) warnings.push("Ponto de monitoramento não identificado.");
  if (hasMeasurement && !hasValue(record.criterioReferencia)) warnings.push("Critério de referência não informado; não é possível concluir conformidade.");
  return { hasMeasurement, valid: errors.length === 0, errors, warnings };
}


/** Estatística descritiva de uma série histórica de medições sismográficas. */
export function summarizeVibrationHistory(records = []) {
  const source = Array.isArray(records) ? records : [];
  const evaluated = source.map((record, index) => ({ record: record || {}, index, validation: validateVibrationMeasurement(record || {}) }));
  const measured = evaluated.filter(item => item.validation.hasMeasurement && item.validation.valid && Number.isFinite(Number(item.record.ppv)) && Number(item.record.ppv) >= 0 && Number.isFinite(Number(item.record.frequencia)) && Number(item.record.frequencia) > 0 && Number.isFinite(Number(item.record.distancia)) && Number(item.record.distancia) > 0);
  const values = key => measured.map(item => Number(item.record[key]));
  const ppv = values('ppv'), frequency = values('frequencia'), distance = values('distancia');
  const average = list => list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : null;
  const sorted = [...ppv].sort((a, b) => a - b);
  const median = sorted.length ? (sorted.length % 2 ? sorted[Math.floor(sorted.length / 2)] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2) : null;
  const points = [...new Set(measured.map(item => item.record.pontoMonitoramento).filter(hasValue))];
  const equipment = [...new Set(measured.map(item => item.record.sismografo).filter(hasValue))];
  const distances = [...new Set(distance)];
  const warnings = [];
  if (points.length > 1) warnings.push('A série reúne diferentes pontos de monitoramento.');
  if (distances.length > 1) warnings.push('As distâncias sensor-fonte variam; não interpretar diferenças de PPV sem considerar a geometria.');
  if (equipment.length > 1) warnings.push('A série reúne diferentes modelos de sismógrafo.');
  if (measured.length !== source.length) warnings.push('Há registros sem medição completa ou com inconsistências que foram excluídos das estatísticas.');
  if (measured.some(item => item.validation.warnings.length)) warnings.push('Há medições com metadados de calibração ou rastreabilidade incompletos.');
  return { totalRecords: source.length, measuredRecords: measured.length, excludedRecords: source.length - measured.length, ppv: { min: ppv.length ? Math.min(...ppv) : null, average: average(ppv), median, max: ppv.length ? Math.max(...ppv) : null }, frequency: { min: frequency.length ? Math.min(...frequency) : null, max: frequency.length ? Math.max(...frequency) : null }, distance: { min: distance.length ? Math.min(...distance) : null, max: distance.length ? Math.max(...distance) : null }, monitoringPoints: points, equipmentModels: equipment, warnings, descriptiveOnly: true };
}



/**
 * Consolida alertas de qualidade, vínculo e identidade para revisão humana.
 * Não altera registros, não deduplica e não emite aprovação operacional.
 */
export function summarizeEngineeringAudit({
  quality = {}, operationalEvents = {}, geologicalHistory = {},
  vibrationHistory = {}, blastOutcomeHistory = {}, economicHistory = {}
} = {}) {
  const findings = [];
  const add = (category, severity, code, title, detail, reference = null) =>
    findings.push({ category, severity, code, title, detail, reference });

  for (const item of Array.isArray(quality.items) ? quality.items : []) {
    if (item.status === "complete") continue;
    const severity = ["missing_required", "missing_unit", "invalid"].includes(item.status) ? "attention" : "review";
    const labels = {
      missing_required: "Campo obrigatório ausente",
      missing_optional: "Campo opcional não informado",
      missing_unit: "Unidade pendente",
      invalid: "Valor reprovado na validação declarada",
      source_unverified: "Origem não documentada"
    };
    add("Qualidade dos dados", severity, item.status,
      labels[item.status] || "Campo pendente",
      (item.label || item.key || "Campo sem identificação") + " · seção: " + (item.section || "Geral"),
      item.key || null);
  }

  for (const item of Array.isArray(operationalEvents.unlinked) ? operationalEvents.unlinked : []) {
    add("Vínculo entre módulos", "review", "record_unlinked",
      "Registro sem vínculo de evento",
      (item.module || "Módulo não identificado") + " · " + (item.reason || "Identificação incompleta"),
      item.id || null);
  }
  for (const group of Array.isArray(operationalEvents.identityReviewGroups) ? operationalEvents.identityReviewGroups : []) {
    add("Identidade dos registros", "review", "lithology_variation",
      "Divergência de litologia no mesmo evento",
      group.bancada + " · " + group.date + " · " + group.lithologyVariants.join(" / "));
  }
  for (const group of Array.isArray(operationalEvents.benchIdentityReviewGroups) ? operationalEvents.benchIdentityReviewGroups : []) {
    add("Identidade dos registros", "review", "bench_label_variation",
      "Variação na grafia da bancada",
      group.date + " · " + group.benchLabelVariants.join(" / "));
  }
  for (const group of Array.isArray(operationalEvents.repeatedModuleGroups) ? operationalEvents.repeatedModuleGroups : []) {
    add("Duplicidade para conferência", "review", "repeated_module_records",
      "Mais de um registro do mesmo módulo no evento",
      group.bancada + " · " + group.date + " · " + group.repeatedModules.join(", "));
  }

  for (const group of Array.isArray(geologicalHistory.groups) ? geologicalHistory.groups : []) {
    for (const divergence of group.divergences || []) {
      add("Histórico geológico", "review", "geological_divergence",
        "Caracterizações com diferenças registradas",
        group.bancada + " · " + divergence.fromDate + " → " + divergence.toDate + " · " +
          divergence.differences.map(item => item.label).join(", "));
    }
    for (const date of group.repeatedDates || []) {
      add("Histórico geológico", "review", "repeated_geological_date",
        "Mais de uma ficha geológica na mesma data", group.bancada + " · " + date);
    }
    if (group.undatedRecords) add("Histórico geológico", "review", "undated_geological_record",
      "Caracterização sem data", group.bancada + " · " + group.undatedRecords + " registro(s)");
  }
  for (const item of Array.isArray(geologicalHistory.ungrouped) ? geologicalHistory.ungrouped : []) {
    add("Histórico geológico", "review", "geological_record_without_bench",
      "Caracterização sem identificação de bancada", item.id || "Registro #" + (item.index + 1));
  }

  for (const warning of Array.isArray(vibrationHistory.warnings) ? vibrationHistory.warnings : []) {
    add("Sismografia", "review", "vibration_history_warning", "Conferência da série sismográfica", warning);
  }
  for (const warning of Array.isArray(blastOutcomeHistory.warnings) ? blastOutcomeHistory.warnings : []) {
    add("Pós-detonação", "review", "blast_history_warning", "Limite da comparação histórica", warning);
  }
  for (const warning of Array.isArray(economicHistory.warnings) ? economicHistory.warnings : []) {
    add("Histórico econômico", "review", "economic_history_warning", "Conferência da base econômica", warning);
  }

  const attentionCount = findings.filter(item => item.severity === "attention").length;
  const reviewCount = findings.filter(item => item.severity === "review").length;
  return {
    findings,
    totalFindings: findings.length,
    attentionCount,
    reviewCount,
    status: attentionCount ? "pendencias_de_dados" : reviewCount ? "revisao_humana_necessaria" : "sem_alertas_identificados",
    note: "Auditoria descritiva para conferência humana. Não corrige, exclui, deduplica ou aprova registros e não autoriza execução operacional."
  };
}

/** Metadados de controle documental; não equivalem a assinatura ou autorização operacional. */
export function createDocumentControl(data = {}, generatedAt = new Date().toISOString()) {
  const allowedStatuses = [
    "Rascunho",
    "Pendente de revisão",
    "Revisado",
    "Aprovado pelo responsável técnico"
  ];
  const requestedStatus = String(data.statusRevisao || "Rascunho").trim();
  const requested = allowedStatuses.includes(requestedStatus) ? requestedStatus : "Rascunho";
  const responsible = String(data.responsavel || "").trim();
  const reviewer = String(data.revisorTecnico || "").trim();
  const reviewReference = String(data.referenciaRevisao || "").trim();
  let reviewStatus = requested;
  let reviewStatusWarning = null;

  if (requested === "Revisado" && (!reviewer || !reviewReference)) {
    reviewStatus = "Pendente de revisão";
    reviewStatusWarning = "Para registrar a revisão, informe o revisor técnico e a referência documental.";
  }
  if (requested === "Aprovado pelo responsável técnico" && (!responsible || !reviewReference)) {
    reviewStatus = "Pendente de revisão";
    reviewStatusWarning = "Para registrar a aprovação documental, informe o responsável técnico e a referência da aprovação.";
  }

  const actor = reviewStatus === "Revisado" ? reviewer : responsible || "Não identificado";
  const auditTrail = [{
    event: "Relatório gerado",
    actor: responsible || "Não identificado",
    timestamp: generatedAt
  }];
  if (reviewStatus !== "Rascunho") {
    auditTrail.push({
      event: "Situação documental registrada: " + reviewStatus,
      actor,
      timestamp: generatedAt,
      reference: reviewReference || null
    });
  }

  return {
    documentVersion: "1.1",
    revision: 1,
    createdAt: generatedAt,
    responsible,
    reviewer,
    reviewStatus,
    reviewReference,
    reviewStatusWarning,
    auditTrail
  };
}


/**
 * Organiza resultados pós-detonação observados por litologia e identificação
 * da mesma bancada. É uma comparação descritiva; não pontua nem declara
 * superioridade técnica e não presume equivalência geológica/operacional.
 */
export function summarizeBlastOutcomeHistory(records = []) {
  const source = Array.isArray(records) ? records : [];
  const outcomeKeys = ["fragmentacao", "distribuicao", "deslocamento", "piso", "backbreak", "projecao", "ocorrencia"];
  const normalized = value => String(value ?? "").trim().toLocaleLowerCase("pt-BR");
  const observed = source.map((record, index) => {
    const item = record || {};
    const outcomes = Object.fromEntries(outcomeKeys
      .filter(key => hasValue(item[key]))
      .map(key => [key, String(item[key]).trim()]));
    return {
      index,
      bancada: String(item.bancada || "").trim(),
      litologia: String(item.litologia || "").trim(),
      data: String(item.data || "").trim(),
      outcomes
    };
  }).filter(item => Object.keys(item.outcomes).length > 0);

  const grouped = new Map();
  const ungrouped = [];
  for (const item of observed) {
    if (!item.bancada || !item.litologia) {
      ungrouped.push(item);
      continue;
    }
    const key = normalized(item.bancada) + "::" + normalized(item.litologia);
    if (!grouped.has(key)) grouped.set(key, {
      bancada: item.bancada,
      litologia: item.litologia,
      records: []
    });
    grouped.get(key).records.push({
      data: item.data || null,
      outcomes: item.outcomes
    });
  }

  const groups = [...grouped.values()].map(group => ({
    ...group,
    records: group.records.sort((a, b) => String(a.data || "").localeCompare(String(b.data || "")))
  }));

  const warnings = [
    "Comparação limitada a resultados qualitativos registrados; não há distribuição granulométrica quantitativa uniforme em todos os registros.",
    "Mesmo bancada e litologia não comprovam equivalência de geometria, estrutura do maciço, condição de face, perfuração, carregamento ou condições operacionais.",
    "Não há pontuação, ranking ou conclusão automática de melhor/pior desempenho."
  ];
  if (ungrouped.length) warnings.push("Registros sem identificação simultânea de bancada e litologia foram mantidos fora dos grupos comparáveis.");
  if (groups.every(group => group.records.length < 2)) warnings.push("Não há grupo com dois ou mais registros identificados na mesma bancada e litologia para comparação histórica direta.");

  return {
    totalRecords: source.length,
    recordsWithOutcomes: observed.length,
    excludedRecords: source.length - observed.length,
    groups,
    ungrouped,
    warnings,
    descriptiveOnly: true
  };
}


/**
 * Consolida custos históricos registrados no módulo Gestão de Custos.
 * Só calcula custo/t quando todos os grupos de custo e a massa estão informados.
 * Só agrupa registros com período, critério de apuração, escopo e cobertura idênticos.
 * Não corrige inflação, não estima custos ausentes e não conclui superioridade técnica.
 */
export function summarizeEconomicHistory(records = []) {
  const source = Array.isArray(records) ? records : [];
  const costFields = [
    ["custoPerfuracao", "Perfuração"],
    ["custoExplosivos", "Explosivos"],
    ["custoAcessorios", "Acessórios"],
    ["custoCarregamento", "Carregamento"],
    ["custoEquipamentos", "Equipamentos"],
    ["custoTransporte", "Transporte"],
    ["outrosCustos", "Outros custos"]
  ];
  const evaluated = source.map((record, index) => {
    const item = record || {};
    const supplied = costFields.filter(([key]) => hasValue(item[key]));
    const invalid = supplied.filter(([key]) => {
      const value = Number(item[key]);
      return !Number.isFinite(value) || value < 0;
    });
    const total = invalid.length ? null : supplied.reduce((sum, [key]) => sum + Number(item[key]), 0);
    const tons = hasValue(item.producaoToneladas) ? Number(item.producaoToneladas) : null;
    const validTons = tons !== null && Number.isFinite(tons) && tons > 0;
    const completeCostBreakdown = supplied.length === costFields.length && invalid.length === 0;
    const valid = supplied.length > 0 && invalid.length === 0 && validTons && completeCostBreakdown;
    return {
      index,
      id: item._id || null,
      bancada: String(item.bancada || "").trim() || null,
      date: String(item.data || "").trim() || null,
      period: String(item.periodo || "").trim() || null,
      scope: hasValue(item._projectId) ? String(item._projectId).trim() : null,
      allocationMethod: String(item.criterioApuracao || "").trim() || null,
      currency: "BRL",
      costCategories: supplied.map(([key]) => key),
      totalCost: total,
      tons: validTons ? tons : null,
      costPerTon: valid ? total / tons : null,
      completeCostBreakdown,
      valid,
      missingCostCategories: costFields.filter(([key]) => !hasValue(item[key])).map(([, label]) => label),
      errors: [
        ...invalid.map(([key]) => key + ": valor inválido ou negativo."),
        ...(validTons ? [] : ["Produção/massa em toneladas ausente ou inválida."]),
        ...(supplied.length ? [] : ["Nenhuma categoria de custo informada."])
      ]
    };
  });
  const usable = evaluated.filter(item => item.valid);
  const groupKey = item => JSON.stringify([
    item.currency, item.period, item.scope, item.allocationMethod,
    [...item.costCategories].sort()
  ]);
  const grouped = new Map();
  for (const item of usable) {
    if (!item.period || !item.scope || !item.allocationMethod) continue;
    const key = groupKey(item);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(item);
  }
  const comparableGroups = [...grouped.values()]
    .filter(group => group.length > 1)
    .map(group => ({
      basis: {
        currency: "BRL",
        period: group[0].period,
        scope: group[0].scope,
        allocationMethod: group[0].allocationMethod,
        costCategories: group[0].costCategories.slice().sort()
      },
      records: group.map(item => ({
        id: item.id, bancada: item.bancada, date: item.date,
        totalCost: item.totalCost, tons: item.tons, costPerTon: item.costPerTon
      }))
    }));
  const warnings = [
    "Valores históricos são apresentados em BRL conforme os campos do módulo operacional; não há correção monetária ou ajuste inflacionário.",
    "Registros só são agrupados quando período, escopo, critério de apuração e categorias de custo preenchidas coincidem.",
    "Custo por tonelada é calculado apenas com todas as categorias de custo e massa positiva informadas; dados parciais não são tratados como custo total.",
    "Comparabilidade econômica não demonstra equivalência geológica, operacional ou de desempenho do desmonte."
  ];
  if (evaluated.some(item => !item.valid))
    warnings.push("Há registros incompletos ou inválidos; eles permanecem listados, mas não entram nos grupos comparáveis.");
  if (!comparableGroups.length)
    warnings.push("Não há dois ou mais registros com base econômica completa e idêntica para comparação histórica.");
  return {
    totalRecords: source.length,
    usableRecords: usable.length,
    excludedRecords: evaluated.length - usable.length,
    records: evaluated,
    comparableGroups,
    warnings,
    descriptiveOnly: true
  };
}


/**
 * Vincula registros operacionais ao mesmo evento por identificação exata
 * de bancada e data. A vinculação organiza evidências; não comprova causalidade
 * nem equivalência técnica entre eventos.
 */
export function summarizeOperationalEventHistory({
  postDetonation = [], drilling = [], drillingQuality = [], vibration = [], costs = []
} = {}) {
  const sources = [
    ["Pós-Detonação", postDetonation],
    ["Perfuração", drilling],
    ["Controle de Qualidade da Perfuração", drillingQuality],
    ["Sismografia", vibration],
    ["Gestão de Custos", costs]
  ];
  const normalize = value => String(value ?? "").trim().toLocaleLowerCase("pt-BR");
  const groups = new Map();
  const unlinked = [];
  for (const [module, records] of sources) {
    (Array.isArray(records) ? records : []).forEach((record, index) => {
      const item = record || {};
      const bancada = String(item.bancada || "").trim();
      const data = String(item.data || "").trim();
      if (!bancada || !data) {
        unlinked.push({ module, index, id: item._id || null, bancada: bancada || null, date: data || null,
          reason: !bancada && !data ? "Bancada e data ausentes" : !bancada ? "Bancada ausente" : "Data ausente" });
        return;
      }
      const key = normalize(bancada) + "::" + data;
      if (!groups.has(key)) groups.set(key, { bancada, date: data, records: [] });
      groups.get(key).records.push({
        module,
        id: item._id || null,
        index,
        bancadaOriginal: bancada,
        litologia: String(item.litologia || "").trim() || null
      });
    });
  }
  const moduleNames = sources.map(([module]) => module);
  const linkedGroups = [...groups.values()].map(group => {
    const moduleCounts = Object.fromEntries(moduleNames.map(module => [
      module, group.records.filter(record => record.module === module).length
    ]));
    const modules = moduleNames.filter(module => moduleCounts[module] > 0);
    return {
      ...group,
      modules,
      moduleCounts,
      modulesWithoutRecord: moduleNames.filter(module => moduleCounts[module] === 0),
      records: group.records
    };
  }).sort((a, b) => a.date.localeCompare(b.date) || a.bancada.localeCompare(b.bancada, "pt-BR"));
  const multiModuleGroups = linkedGroups.filter(group => group.modules.length > 1);
  const identityReviewGroups = linkedGroups.map(group => ({
    ...group,
    lithologyVariants: [...new Set(group.records.map(record => record.litologia).filter(Boolean))]
  })).filter(group => group.lithologyVariants.length > 1);
  const benchIdentityReviewGroups = linkedGroups.map(group => ({
    ...group,
    benchLabelVariants: [...new Set(group.records.map(record => record.bancadaOriginal).filter(Boolean))]
  })).filter(group => group.benchLabelVariants.length > 1);
  const repeatedModuleGroups = linkedGroups.map(group => ({
    ...group,
    repeatedModules: group.modules.filter(module => group.records.filter(record => record.module === module).length > 1)
  })).filter(group => group.repeatedModules.length > 0);
  return {
    totalRecords: sources.reduce((sum, [, records]) => sum + (Array.isArray(records) ? records.length : 0), 0),
    linkedRecords: linkedGroups.reduce((sum, group) => sum + group.records.length, 0),
    unlinkedRecords: unlinked.length,
    eventGroups: linkedGroups,
    multiModuleGroups,
    identityReviewGroups,
    benchIdentityReviewGroups,
    repeatedModuleGroups,
    unlinked,
    warnings: [
      "Vínculo realizado somente por correspondência exata de bancada e data; nomes ou datas divergentes permanecem separados.",
      "A correspondência organiza registros do mesmo evento, mas não comprova equivalência geológica, operacional, causalidade ou comparabilidade de desempenho.",
      "Registros sem bancada e data identificáveis permanecem listados como não vinculados.",
      "Mais de um registro do mesmo módulo na mesma bancada e data é sinalizado para conferência; o sistema não os deduplica nem presume que sejam evidências independentes.",
      "A lista de módulos sem registro associado representa somente a cobertura encontrada nos dados disponíveis; não indica ausência obrigatória nem falha operacional.",
      "Divergência de litologia em registros associados à mesma bancada e data é sinalizada para conferência da identificação; o sistema não escolhe uma versão nem presume erro.",
      "Variações de grafia (maiúsculas/minúsculas) da identificação da bancada são sinalizadas para conferência; o agrupamento não corrige nem escolhe uma grafia."
    ],
    descriptiveOnly: true
  };
}

/**
 * Organiza caracterizações históricas por bancada.
 * Divergências são diferenças documentadas entre fichas, não inferências de mudança física.
 */
export function summarizeGeologicalHistory(records = []) {
  const source = Array.isArray(records) ? records : [];
  const fields = [
    ["material","Litologia / material"],["grauAlteracao","Grau de alteração"],
    ["resistencia","Condição / resistência aparente"],["fraturas","Fraturamento observado"],
    ["orientacaoFraturas","Orientação das fraturas"],["falhas","Falhas / planos de fraqueza"],
    ["detalheFalhas","Descrição de falhas"],["trincas","Trincas"],
    ["detalheTrincas","Descrição de trincas"],["agua","Condição de água"],
    ["condicaoFace","Condição da face"],["crista","Condição da crista"],
    ["condicaoPe","Condição do pé"],["relevo","Relevo / topografia"],
    ["descricaoMaterial","Descrição do material"]
  ];
  const normalize = value => String(value ?? "").trim().toLocaleLowerCase("pt-BR");
  const snapshots = source.map((record,index) => {
    const item = record || {};
    const bancada = String(item.codigo || item.bancada || item.frente || "").trim();
    const values = Object.fromEntries(fields.filter(([key])=>hasValue(item[key]))
      .map(([key,label])=>[key,{label,value:String(item[key]).trim()}]));
    return {index,id:item._id||null,bancada,
      date:String(item.data||item.dataCaracterizacao||item.dataInspecao||"").trim()||null,values};
  }).filter(item=>Object.keys(item.values).length>0);
  const grouped = new Map(), ungrouped = [];
  for (const item of snapshots) {
    if (!item.bancada) { ungrouped.push(item); continue; }
    const key = normalize(item.bancada);
    if (!grouped.has(key)) grouped.set(key,{bancada:item.bancada,records:[]});
    grouped.get(key).records.push(item);
  }
  const groups = [...grouped.values()].map(group=>{
    const ordered=group.records.slice().sort((a,b)=>
      String(a.date||"9999-99-99").localeCompare(String(b.date||"9999-99-99"))||a.index-b.index);
    const divergences=[];
    for(let i=1;i<ordered.length;i++){
      const previous=ordered[i-1],current=ordered[i];
      if(!previous.date||!current.date||previous.date===current.date)continue;
      const differences=Object.keys(previous.values).filter(key=>current.values[key]&&
        normalize(previous.values[key].value)!==normalize(current.values[key].value))
        .map(key=>({key,label:current.values[key].label,previous:previous.values[key].value,current:current.values[key].value}));
      if(differences.length)divergences.push({fromDate:previous.date,toDate:current.date,
        fromRecordId:previous.id,toRecordId:current.id,differences});
    }
    const dates=ordered.map(item=>item.date).filter(Boolean);
    return {bancada:group.bancada,records:ordered,divergences,
      repeatedDates:[...new Set(dates.filter((date,index)=>dates.indexOf(date)!==index))],
      undatedRecords:ordered.filter(item=>!item.date).length};
  });
  const warnings=[
    "O histórico reúne caracterizações pela identificação da bancada; cada registro mantém sua própria data e evidência.",
    "Divergências entre fichas indicam diferenças registradas, não comprovam alteração física do maciço nem identificam quando ou por que ela ocorreu.",
    "Uma caracterização não é automaticamente atribuída a uma detonação: a proximidade de datas não comprova que represente as condições do evento.",
    "Não há classificação geomecânica, cálculo de RMR/Q/GSI, inferência causal ou recomendação operacional."
  ];
  if(ungrouped.length)warnings.push("Caracterizações sem identificação de bancada foram mantidas separadas e não entraram nos grupos históricos.");
  if(groups.every(group=>group.records.length<2))warnings.push("Não há bancada com duas ou mais caracterizações identificadas para examinar divergências históricas.");
  return {totalRecords:source.length,recordsWithCharacterization:snapshots.length,
    excludedRecords:source.length-snapshots.length,groups,ungrouped,warnings,descriptiveOnly:true};
}
