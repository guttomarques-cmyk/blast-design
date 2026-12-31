// Final reports are scoped selections, not account-wide exports.
export function finalReportProject(projectId, projects) {
  if (typeof projectId !== "string" || !projectId) return null;
  return (Array.isArray(projects) ? projects : []).find(p => p?._id === projectId) || null;
}
export function finalReportChoices({projectId, projects, recordsByModule, storedDrawing, hasEvidence}) {
  const project = finalReportProject(projectId, projects);
  if (!project) return [];
  const choices = [], seen = new Set();
  const add = choice => { if (!seen.has(choice.key)) { seen.add(choice.key); choices.push(choice); } };
  for (const [module, rows] of Object.entries(recordsByModule || {})) {
    for (const record of Array.isArray(rows) ? rows : []) {
      if (!record || record._projectId !== project._id || typeof record._id !== "string" || !record._id) continue;
      add({key:JSON.stringify(["record",module,record._id]),kind:"record",module,record});
    }
  }
  if (typeof hasEvidence === "function") {
    for (const item of Array.isArray(storedDrawing?.arquivados) ? storedDrawing.arquivados : []) {
      if (typeof item?.id !== "string" || !item.id || !hasEvidence(item.croqui)) continue;
      add({key:JSON.stringify(["archive",item.id]),kind:"archive",record:item.croqui,archivedAt:item.arquivadoEm});
    }
    if (storedDrawing && hasEvidence(storedDrawing)) add({key:JSON.stringify(["draft"]),kind:"draft",record:storedDrawing});
  }
  return choices;
}
export function selectFinalReportChoices(choices, selectedKeys) {
  if (!Array.isArray(selectedKeys) || !selectedKeys.length) throw new Error("Marque pelo menos um registro para incluir no relatório.");
  const selected = new Set(selectedKeys), resolved = choices.filter(choice => selected.has(choice.key));
  if (resolved.length !== selected.size) throw new Error("A seleção mudou ou contém um registro indisponível. Reabra o relatório e confira a seleção.");
  return resolved;
}

// Bulk selection deliberately excludes every drawing snapshot. An archived
// drawing or open draft can still be chosen individually.
export function bulkFinalReportKeys(choices) {
  return (Array.isArray(choices) ? choices : []).filter(choice => choice.kind === "record").map(choice => choice.key);
}
