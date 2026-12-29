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
  "altCustoExplosivos", "altCustoAcessorios", "altCustoEquipamentos",
  "altura", "extensao", "largura", "profundidade", "vidaBit",
  "numeroFogos", "toneladas", "producaoCusto", "altProducao", "metaVariacao"
];

function readOptionalNumber(value, label) {
  if (value === "" || value === null || value === undefined) return 0;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(label + ": informe um número válido.");
  if (parsed < 0) throw new Error(label + ": não pode ser negativo.");
  return parsed;
}

function sumFields(data, fields) {
  const supplied=fields.filter(key=>data[key]!=null&&String(data[key]).trim()!=="");
  const total=supplied.reduce((sum,key)=>sum+readOptionalNumber(data[key],key),0);
  return supplied.length===fields.length&&Number.isFinite(total)?total:null;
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
  const currentTotal = sumFields(data, COST_FIELDS);
  const alternativeTotal = sumFields(data, ALTERNATIVE_COST_FIELDS);
  const currentTons = readOptionalNumber(data.producaoCusto, "Produção do cenário atual");
  const alternativeTons = readOptionalNumber(data.altProducao, "Produção do cenário alternativo");
  const currentPerTon = currentTotal!==null&&currentTons > 0&&Number.isFinite(currentTotal/currentTons) ? currentTotal / currentTons : null;
  const alternativePerTon = alternativeTotal!==null&&alternativeTons > 0&&Number.isFinite(alternativeTotal/alternativeTons) ? alternativeTotal / alternativeTons : null;
  const comparable = false; // Legacy categories have no proof of equivalent basis. Use linkedEconomics.
  const deltaPerTon = comparable ? alternativePerTon - currentPerTon : null;
  const percentageChange = comparable && currentPerTon > 0
    ? deltaPerTon / currentPerTon * 100 : null;
  return {
    currentTotal, alternativeTotal, currentTons, alternativeTons,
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
  const volume = values.reduce((product, value) => product * value, 1);
  return Number.isFinite(volume) ? volume : null;
}

