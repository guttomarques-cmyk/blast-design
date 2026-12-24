// Defesa adicional da interface: o Supabase continua sendo a autoridade.
export function clientProjectPermission(project, profile, access, company) {
  if (!project || !profile || !company || profile.role !== "client" ||
      profile.active !== true || company.active !== true ||
      project.published !== true || !profile.company_id ||
      project.company_id !== profile.company_id || company.id !== profile.company_id) return null;
  const permission = (Array.isArray(access) ? access : []).find(row =>
    row.project_id === project.id && row.user_id === profile.user_id && row.can_view === true
  );
  return permission || null;
}

export function canDownloadProjectFile(project, permission, file) {
  return !!project && !!permission && !!file &&
    permission.project_id === project.id && permission.can_view === true &&
    permission.can_download === true && project.published === true &&
    project.allow_downloads === true && file.project_id === project.id &&
    file.downloadable === true;
}

const SHARED_MODULES = new Set(["Bancadas","Perfuração","Carregamento","Projeto Visual 2D e 3D"]);
export function normalizeOperationalSummary(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap(row => {
    if (!row || !SHARED_MODULES.has(row.module)) return [];
    const count = Number(row.record_count);
    if (!Number.isSafeInteger(count) || count <= 0) return [];
    const date = row.last_recorded_at == null ? null : new Date(row.last_recorded_at);
    return [{ module: row.module, count, lastRecordedAt: date && Number.isFinite(date.getTime()) ? date.toISOString() : null }];
  });
}

export function hasConflictingOperationalLink(projects, operationalId, companyId, excludeProjectId = null) {
  if (!operationalId) return false;
  return (Array.isArray(projects) ? projects : []).some(project =>
    project.id !== excludeProjectId && project.operational_project_id === operationalId &&
    project.company_id !== companyId
  );
}
