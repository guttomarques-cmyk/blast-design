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

export function assessDataQuality(sections = []) {
  const items = sections.flatMap(section =>
    (section.fields || []).map(field => {
      const present = hasValue(field.value);
      const sourceKnown = hasValue(field.source);
      const unitKnown = !field.requiresUnit || hasValue(field.unit);
      const valid = typeof field.validate === "function" ? field.validate(field.value) : true;
      let status = "complete";
      if (!present && field.required) status = "missing_required";
      else if (!present) status = "missing_optional";
      else if (!unitKnown) status = "missing_unit";
      else if (!valid) status = "invalid";
      else if (!sourceKnown) status = "source_unverified";
      return {
        key: field.key,
        label: field.label || field.key,
        section: section.id || section.label || "Geral",
        required: Boolean(field.required),
        status,
        valuePresent: present,
        sourceKnown,
        unitKnown,
        valid
      };
    })
  );

  const required = items.filter(item => item.required);
  const blocking = items.filter(item => ["missing_required", "missing_unit", "invalid"].includes(item.status));
  const completeRequired = required.filter(item => item.status === "complete").length;
  const readiness = blocking.length ? "insuficiente" :
    items.some(item => item.status === "source_unverified" || item.status === "missing_optional") ? "revisao_necessaria" : "pronto_para_revisao";

  return {
    items,
    total: items.length,
    required: required.length,
    completeRequired,
    blockingCount: blocking.length,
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
