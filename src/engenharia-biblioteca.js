export const LIBRARY_CATEGORIES = {
  litologia: "Litologia",
  condicao_macico: "Condição do maciço",
  alteracao: "Grau de alteração",
  agua: "Condição de água",
  estrutura: "Estruturas geológicas",
  dureza: "Dureza",
  objetivo: "Objetivo da análise",
  orientacao_face: "Orientação da face",
  condicao_face: "Condição da face",
  condicao_crista: "Condição da crista",
  face_livre: "Condição da face livre",
  diametro: "Diâmetro de perfuração",
  metodo_furacao: "Método de perfuração",
  condicao_furacao: "Condição da furação",
  fragmentacao: "Classificação da fragmentação",
  equipamento: "Equipamentos de perfuração",
  bit: "Bits e ferramentas",
  matacoes: "Ocorrência de matacões",
  finos: "Ocorrência de finos",
  uniformidade: "Uniformidade",
  origem_historico: "Origem dos dados históricos"
};

export const PROFILE_FIELDS = {
  geologia: {
    label: "Perfil geológico",
    fields: ["litologia", "maciço", "alteracao", "agua", "estrutura", "dureza", "descricao"]
  },
  geometria: {
    label: "Perfil geométrico",
    fields: ["altura", "extensao", "largura", "orientacaoFace", "condicaoFace", "condicaoCrista", "faceLivre"]
  },
  furacao: {
    label: "Perfil de equipamento e perfuração",
    fields: ["profundidade", "diametro", "malhaAtual", "equipamento", "bitAtual", "metodoFuracao", "condicaoFuracao", "vidaBit", "descontinuidades"]
  },
  historico: {
    label: "Perfil histórico",
    fields: ["numeroFogos", "toneladas", "matacoes", "finos", "uniformidade", "origemHistorico", "historico"]
  },
  economia: {
    label: "Modelo de estrutura econômica",
    fields: ["custoPerfuracao", "custoBits", "custoInsumos", "custoCarregamento", "custoTransporte", "custoBritagem", "custoRetrabalho", "outrosCustos", "producaoCusto", "metaVariacao", "premissasCustos"]
  },
  completo: {
    label: "Modelo completo de cadastro",
    fields: ["litologia", "maciço", "alteracao", "agua", "estrutura", "dureza", "objetivo", "descricao", "altura", "extensao", "largura", "orientacaoFace", "condicaoFace", "condicaoCrista", "faceLivre", "profundidade", "diametro", "malhaAtual", "equipamento", "bitAtual", "metodoFuracao", "condicaoFuracao", "vidaBit", "descontinuidades", "numeroFogos", "toneladas", "matacoes", "finos", "uniformidade", "origemHistorico", "historico", "custoPerfuracao", "custoBits", "custoInsumos", "custoCarregamento", "custoTransporte", "custoBritagem", "custoRetrabalho", "outrosCustos", "producaoCusto", "metaVariacao", "premissasCustos"]
  }
};

export function createLibraryEntry({ entryType, category, name, description = "", payload = {}, projectId = null, source = "manual" }) {
  const cleanName = String(name || "").trim();
  if (!cleanName) throw new Error("Informe um nome para salvar na biblioteca.");
  if (!["catalog_option", "profile"].includes(entryType)) throw new Error("Tipo de item da biblioteca inválido.");
  if (!category) throw new Error("Selecione uma categoria da biblioteca.");
  return {
    id: "eil-" + Date.now() + "-" + Math.random().toString(36).slice(2),
    entry_type: entryType,
    category,
    name: cleanName,
    description: String(description || "").trim(),
    payload: payload && typeof payload === "object" ? payload : {},
    project_id: projectId || null,
    source,
    revision: 1,
    revision_history: [],
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
}


export function reviseLibraryProfile(existing, { name, description, payload } = {}) {
  if (!existing || existing.entry_type !== "profile") throw new Error("Selecione um perfil válido para atualizar.");
  const cleanName = String(name ?? existing.name ?? "").trim();
  if (!cleanName) throw new Error("Informe um nome para o perfil.");
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || !Object.keys(payload).length) {
    throw new Error("Preencha ao menos um campo antes de atualizar o perfil.");
  }
  const previousRevision = Math.max(1, Number(existing.revision) || 1);
  const revisionHistory = Array.isArray(existing.revision_history) ? existing.revision_history : [];
  const snapshot = {
    revision: previousRevision,
    name: existing.name || "",
    description: existing.description || "",
    payload: { ...(existing.payload || {}) },
    updated_at: existing.updated_at || existing.created_at || null,
    captured_at: new Date().toISOString()
  };
  return {
    ...existing,
    revision_history: [...revisionHistory, snapshot],
    name: cleanName,
    description: String(description ?? existing.description ?? "").trim(),
    payload,
    revision: previousRevision + 1,
    is_active: true,
    updated_at: new Date().toISOString()
  };
}

export function activeLibraryEntries(entries = []) {
  return (Array.isArray(entries) ? entries : []).filter(item => item && item.is_active !== false);
}

export function libraryOptions(entries, category, defaults = []) {
  const custom = activeLibraryEntries(entries)
    .filter(item => item.entry_type === "catalog_option" && item.category === category)
    .map(item => item.name);
  return [...new Set([...defaults, ...custom].map(value => String(value).trim()).filter(Boolean))];
}

export function visibleLibraryEntries(entries, projectId = null) {
  return activeLibraryEntries(entries).filter(item => !item.project_id || item.project_id === projectId);
}

export function profilePayload(formData, category) {
  const definition = PROFILE_FIELDS[category];
  if (!definition) throw new Error("Categoria de perfil inválida.");
  const payload = {};
  for (const field of definition.fields) {
    const value = formData[field];
    if (value !== undefined && value !== null && String(value).trim() !== "") payload[field] = value;
  }
  if (!Object.keys(payload).length) throw new Error("Preencha ao menos um campo antes de salvar o perfil.");
  return payload;
}

export function applyProfileToForm(form, entry) {
  if (!form || !entry || entry.entry_type !== "profile") return [];
  const applied = [];
  for (const [name, value] of Object.entries(entry.payload || {})) {
    const control = form.elements.namedItem(name);
    if (!control || value === null || typeof value === "object") continue;
    control.value = String(value);
    applied.push(name);
  }
  return applied;
}
