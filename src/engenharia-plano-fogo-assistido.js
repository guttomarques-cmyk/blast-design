/**
 * Pré-análise de prontidão para a memória técnica de plano de fogo.
 *
 * Esta etapa verifica cadastro, proveniência e contexto. Não dimensiona malha,
 * carga, acessórios, temporização ou sequência de iniciação.
 */
const COMMON_FIELDS = [
  ["bancada", "Identificação da bancada"],
  ["litologia", "Litologia"],
  ["maciço", "Condição / resistência aparente do maciço"],
  ["altura", "Altura da bancada"],
  ["extensao", "Extensão da frente"],
  ["largura", "Largura da praça"],
  ["responsavel", "Responsável pela análise"]
];

const ADVANCED_FIELDS = [
  ["metodoCaracterizacao", "Método de caracterização"],
  ["fonteCaracterizacao", "Fonte da caracterização"],
  ["referencias", "Referências técnicas"]
];

const OPERATING_BENCH_FIELDS = [
  ["diametro", "Diâmetro de perfuração existente"],
  ["profundidade", "Profundidade medida/informada"],
  ["fragmentacao", "Resultado pós-detonação"],
  ["historico", "Histórico/evidências"],
  ["numeroFogos", "Quantidade de desmontes anteriores comparáveis"]
];

function present(value) {
  return value !== undefined && value !== null && String(value).trim() !== "";
}

/**
 * Combina os campos derivados dos registros vinculados.
 * Mantém o primeiro valor em caso de divergência e devolve conflitos
 * explícitos para revisão; evidências históricas são concatenadas.
 */
export function mergeLinkedSourceData(records = {}, fieldMaps = {}) {
  const values = {};
  const origins = {};
  const provenance = {};
  const conflicts = [];

  for (const [sourceType, record] of Object.entries(records)) {
    const mapping = fieldMaps[sourceType];
    if (!record || !mapping) continue;

    for (const [field, source] of Object.entries(mapping)) {
      const raw = typeof source === "function" ? source(record) : record[source];
      if (!present(raw)) continue;
      const value = String(raw).trim();
      const sourceField = typeof source === "string" ? source : null;
      const unitOriginal = sourceField
        ? record.unidades?.[sourceField] || record[sourceField + "Unidade"] || record[sourceField + "Unit"] || null
        : null;
      const sourceMeta = {
        sourceModule: sourceType,
        sourceRecordId: record._id || record.id || null,
        sourceLabel: record.codigo || record.bancada || record.frente || record.projeto || "Registro",
        sourceField,
        derivation: sourceField ? null : "função de mapeamento",
        capturedAt: record.data || record.dataInspecao || record.dataAnalise || record.created_at || record.createdAt || null,
        responsible: record.responsavel || record.responsavelTecnico || record.inspector || null,
        method: record.metodoMedicao || record.metodo || record.metodoCaracterizacao || null,
        unitOriginal,
        originalValue: raw,
        value
      };
      provenance[field] = [...(provenance[field] || []), sourceMeta];

      if (field === "historico") {
        values[field] = present(values[field])
          ? values[field] + "\n" + sourceType + ": " + value
          : sourceType + ": " + value;
        origins[field] = [...(origins[field] || []), sourceType];
        continue;
      }

      if (!present(values[field])) {
        values[field] = value;
        origins[field] = [sourceType];
        continue;
      }

      if (values[field] === value) {
        origins[field].push(sourceType);
        continue;
      }

      conflicts.push({
        field,
        values: [values[field], value],
        sources: [...origins[field], sourceType]
      });
    }
  }

  return { values, origins, provenance, conflicts };
}

export function assessBlastPlanReadiness(data = {}, { mode = "embocamento", level = "simplificado" } = {}) {
  const required = [...COMMON_FIELDS];
  if (level === "avancado") required.push(...ADVANCED_FIELDS);
  if (mode === "bancada") required.push(...OPERATING_BENCH_FIELDS);

  const blockers = required.filter(([key]) => !present(data[key])).map(([, label]) => label);
  const warnings = [];

  if (mode === "embocamento") {
    warnings.push("Embocamento: não há histórico comparável; a incerteza deve ser tratada explicitamente.");
  } else if (present(data.numeroFogos) && Number(data.numeroFogos) <= 0) {
    warnings.push("A quantidade de desmontes comparáveis deve ser maior que zero.");
  }

  if (!present(data.fonteDados)) {
    warnings.push("A origem predominante dos dados ainda precisa ser declarada.");
  }

  for (const [key, label] of [["altura", "altura"], ["extensao", "extensão"], ["largura", "largura"]]) {
    if (present(data[key]) && (!Number.isFinite(Number(data[key])) || Number(data[key]) <= 0)) {
      warnings.push("A " + label + " informada é inválida; confira o valor e a unidade.");
    }
  }
  if (mode === "bancada") {
    for (const [key, label] of [["profundidade", "profundidade"]]) {
      if (present(data[key]) && (!Number.isFinite(Number(data[key])) || Number(data[key]) <= 0)) {
        warnings.push("A " + label + " informada é inválida; confira o valor e a unidade.");
      }
    }
  }

  const completed = required.length - blockers.length;
  const ready = blockers.length === 0;
  return {
    mode,
    level,
    ready,
    status: ready ? "revisao_cadastral" : "dados_incompletos",
    label: ready ? "Dados cadastrados para revisão técnica" : "Dados insuficientes para avançar",
    summary: ready
      ? "A triagem cadastral foi concluída. Isso não valida o projeto nem habilita cálculos operacionais."
      : "Complete os campos essenciais indicados antes de encaminhar a memória técnica para revisão.",
    required: required.length,
    completed,
    blockers,
    warnings,
    operationalModelsEnabled: false
  };
}
