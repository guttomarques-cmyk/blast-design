/**
 * Pré-análise de prontidão para a memória técnica de plano de fogo.
 *
 * Esta etapa verifica cadastro, proveniência e contexto. Não dimensiona malha,
 * carga, acessórios, temporização ou sequência de iniciação.
 */
const COMMON_FIELDS = [
  ["bancada", "Identificação da bancada"],
  ["litologia", "Litologia"],
  ["maciço", "Condição do maciço"],
  ["altura", "Altura da bancada"],
  ["extensao", "Extensão da área"],
  ["largura", "Largura da área"],
  ["diametro", "Diâmetro de perfuração"],
  ["profundidade", "Profundidade registrada"],
  ["equipamento", "Equipamento de perfuração"]
];

const ADVANCED_FIELDS = [
  ["responsavel", "Responsável pela análise"],
  ["metodoCaracterizacao", "Método de caracterização"],
  ["fonteCaracterizacao", "Fonte da caracterização"],
  ["referencias", "Referências técnicas"]
];

function present(value) {
  return value !== undefined && value !== null && String(value).trim() !== "";
}

export function assessBlastPlanReadiness(data = {}, { mode = "embocamento", level = "simplificado" } = {}) {
  const required = [...COMMON_FIELDS];
  if (level === "avancado") required.push(...ADVANCED_FIELDS);
  if (mode === "bancada") {
    required.push(["numeroFogos", "Quantidade de desmontes anteriores"]);
  }

  const blockers = required.filter(([key]) => !present(data[key])).map(([, label]) => label);
  const warnings = [];
  if (mode === "embocamento") {
    warnings.push("Embocamento: não há histórico comparável; a incerteza deve ser tratada explicitamente.");
  } else if (!present(data.numeroFogos) || Number(data.numeroFogos) <= 0) {
    warnings.push("Bancada em Operação: histórico comparável ainda não foi demonstrado.");
  }
  if (!present(data.fonteDados)) {
    warnings.push("A origem documental de parte dos dados ainda precisa ser conferida.");
  }
  if (present(data.altura) && present(data.extensao) && present(data.largura)) {
    const dimensions = [data.altura, data.extensao, data.largura].map(Number);
    if (dimensions.some(value => !Number.isFinite(value) || value <= 0)) {
      warnings.push("Há dimensões inválidas; confira os valores e as unidades cadastradas.");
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
