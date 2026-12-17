/**
 * Indicadores descritivos e econômicos da Engenharia Inteligente.
 * Não executa dimensionamento ou recomendação operacional de desmonte.
 */
export const COST_FIELDS = [
  "custoPerfuracao", "custoBits", "custoInsumos", "custoCarregamento",
  "custoTransporte", "custoBritagem", "custoRetrabalho", "outrosCustos"
];
export const ALTERNATIVE_COST_FIELDS = [
  "altCustoPerfuracao", "altCustoBits", "altCustoInsumos", "altCustoCarregamento",
  "altCustoTransporte", "altCustoBritagem", "altCustoRetrabalho", "altOutrosCustos"
];
export const NUMERIC_FIELDS = [
  ...COST_FIELDS, ...ALTERNATIVE_COST_FIELDS,
  "altura", "extensao", "largura", "profundidade", "vidaBit",
  "numeroFogos", "toneladas", "producaoCusto", "altProducao", "metaVariacao"
];

function readOptionalNumber(value, label) {
  if (value === "" || value === null || value === undefined) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(label + ": informe um número válido.");
  if (parsed < 0) throw new Error(label + ": não pode ser negativo.");
  return parsed;
}

function summarizeCostSet(data, fields) {
  const supplied = fields.filter(key => data[key] !== "" && data[key] !== null && data[key] !== undefined);
  const invalid = supplied.filter(key => !Number.isFinite(Number(data[key])) || Number(data[key]) < 0);
  const missing = fields.filter(key => !supplied.includes(key));
  const subtotal = invalid.length ? null : supplied.reduce((sum, key) => sum + Number(data[key]), 0);
  return {
    subtotal: supplied.length && !invalid.length ? subtotal : null,
    complete: missing.length === 0 && invalid.length === 0,
    suppliedFields: supplied,
    missingFields: missing,
    invalidFields: invalid
  };
}

function compareEconomicBases(current = {}, alternative = {}) {
  const dimensions = ["currency", "massUnit", "period", "scope", "allocationMethod"];
  const differences = dimensions.filter(key =>
    !current[key] || !alternative[key] || current[key] !== alternative[key]
  ).map(key => ({ key, current: current[key] || null, alternative: alternative[key] || null }));
  return { comparable: differences.length === 0, differences };
}

export function validateNumericInputs(data, fields = NUMERIC_FIELDS) {
  const errors = [];
  for (const key of fields) {
    const value = data[key];
    if (value === "" || value === null || value === undefined) continue;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) errors.push(key + ": valor numérico inválido.");
    else if (parsed < 0) errors.push(key + ": valor não pode ser negativo.");
  }
  return errors;
}

export function calculateEconomics(data) {
  const current = summarizeCostSet(data, COST_FIELDS);
  const alternative = summarizeCostSet(data, ALTERNATIVE_COST_FIELDS);
  const currentTons = readOptionalNumber(data.producaoCusto, "Produção do cenário atual");
  const alternativeTons = readOptionalNumber(data.altProducao, "Produção do cenário alternativo");
  const currentBasis = {
    currency: "BRL",
    massUnit: "t",
    period: String(data.periodoCusto || "").trim(),
    scope: String(data.escopoCusto || "").trim(),
    allocationMethod: String(data.criterioCusto || "").trim()
  };
  const alternativeBasis = {
    currency: "BRL",
    massUnit: "t",
    period: String(data.altPeriodo || "").trim(),
    scope: String(data.altEscopo || "").trim(),
    allocationMethod: String(data.altCriterioApuracao || "").trim()
  };
  const basis = compareEconomicBases(currentBasis, alternativeBasis);
  const currentPerTon = current.complete && currentTons !== null && currentTons > 0
    ? current.subtotal / currentTons : null;
  const alternativePerTon = alternative.complete && alternativeTons !== null && alternativeTons > 0
    ? alternative.subtotal / alternativeTons : null;
  const comparable = currentPerTon !== null && alternativePerTon !== null && basis.comparable;
  const deltaPerTon = comparable ? alternativePerTon - currentPerTon : null;
  const percentageChange = comparable && currentPerTon > 0
    ? deltaPerTon / currentPerTon * 100 : null;
  return {
    currentTotal: current.subtotal,
    alternativeTotal: alternative.subtotal,
    currentCostComplete: current.complete,
    alternativeCostComplete: alternative.complete,
    currentMissingCostFields: current.missingFields,
    alternativeMissingCostFields: alternative.missingFields,
    currentInvalidCostFields: current.invalidFields,
    alternativeInvalidCostFields: alternative.invalidFields,
    currentTons, alternativeTons, currentBasis, alternativeBasis,
    basisComparable: basis.comparable,
    basisDifferences: basis.differences,
    currentPerTon, alternativePerTon, comparable, deltaPerTon, percentageChange
  };
}

export function calculateGeometricReference({ altura, extensao, largura }) {
  const dimensions = { altura, extensao, largura };
  const values = Object.entries(dimensions).map(([key, value]) => {
    const parsed = Number(value);
    if (value === "" || value === null || value === undefined || !Number.isFinite(parsed) || parsed <= 0) {
      return null;
    }
    return parsed;
  });
  if (values.some(value => value === null)) return null;
  return values.reduce((product, value) => product * value, 1);
}
