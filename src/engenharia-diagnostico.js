/**
 * Triagem documental da bancada.
 * Verifica presença e consistência básica dos dados; não dimensiona nem aprova
 * malhas, bitolas, cargas ou sequências de iniciação.
 */
const present = value => value !== undefined && value !== null && String(value).trim() !== "";
const positive = value => present(value) && Number.isFinite(Number(value)) && Number(value) > 0;

export function evaluateBenchReadiness(data, mode = "embocamento") {
  const checks = [
    { label: "Identificação da bancada", ok: present(data.projeto) && present(data.bancada), detail: "Projeto e frente identificados." },
    { label: "Caracterização geológica", ok: present(data.litologia) && present(data.maciço) && present(data.estrutura), detail: "Litologia, condição do maciço e estruturas registradas." },
    { label: "Condição geotécnica e água", ok: present(data.alteracao) && present(data.agua) && present(data.dureza), detail: "Alteração, água e dureza registradas." },
    { label: "Geometria da bancada", ok: positive(data.altura) && positive(data.extensao) && positive(data.largura) && present(data.condicaoFace) && present(data.condicaoCrista), detail: "Dimensões e condições da face/crista registradas." },
    { label: "Dados de perfuração", ok: present(data.diametro) && positive(data.profundidade) && present(data.metodoFuracao) && present(data.equipamento), detail: "Bitola, profundidade, método e equipamento registrados." },
    { label: "Identificação e condição do bit", ok: present(data.bitAtual) && positive(data.vidaBit), detail: "Fabricante/modelo e vida útil observada informados." },
    { label: "Condições de campo", ok: present(data.faceLivre) && present(data.condicaoFuracao) && present(data.descontinuidades), detail: "Face livre, condição de furação e descontinuidades registradas." },
    { label: mode === "bancada" ? "Histórico de desempenho" : "Evidências de caracterização inicial",
      ok: mode === "bancada" ? (positive(data.numeroFogos) && present(data.historico)) : (present(data.descricao) || present(data.historico)),
      detail: mode === "bancada" ? "Histórico comparável informado." : "Descrição ou evidência inicial registrada." }
  ];
  const missing = checks.filter(item => !item.ok).map(item => item.label);
  const completeness = Math.round(checks.filter(item => item.ok).length / checks.length * 100);
  const dimensionsValid = [data.altura, data.extensao, data.largura, data.profundidade]
    .every(value => !present(value) || positive(value));
  const warnings = [];
  if (!dimensionsValid) warnings.push("Há dimensão preenchida com valor inválido ou não positivo.");
  if (!present(data.malhaAtual)) warnings.push("A configuração declarada da malha não foi informada.");
  if (!present(data.bitAtual)) warnings.push("O fabricante e o modelo do bit não foram identificados.");
  if (!present(data.referencias)) warnings.push("Não foram declaradas referências técnicas para revisão.");
  return {
    checks, missing, warnings, completeness,
    status: missing.length || warnings.length ? "PENDENTE DE DADOS / REVISÃO" : "DADOS REGISTRADOS — REVISÃO TÉCNICA OBRIGATÓRIA",
    conclusion: "Esta triagem verifica somente a presença e a consistência básica das informações. Não determina se a malha ou a bitola está dentro de um padrão, não recomenda alterações e não substitui avaliação geológica/geotécnica, critérios de projeto validados ou aprovação do responsável técnico."
  };
}
