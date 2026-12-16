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
  const completeRequired = required.filter(item => item.status === "complete" || item.status === "source_unverified").length;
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
