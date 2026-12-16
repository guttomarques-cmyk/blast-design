import test from "node:test";
import assert from "node:assert/strict";
import {
  createLibraryEntry, activeLibraryEntries, libraryOptions,
  visibleLibraryEntries, profilePayload, applyProfileToForm, reviseLibraryProfile
} from "../src/engenharia-biblioteca.js";

test("cria item de catálogo com escopo e metadados", () => {
  const item = createLibraryEntry({ entryType: "catalog_option", category: "litologia", name: "Gabro", projectId: "proj-1" });
  assert.equal(item.entry_type, "catalog_option");
  assert.equal(item.category, "litologia");
  assert.equal(item.name, "Gabro");
  assert.equal(item.project_id, "proj-1");
  assert.equal(item.is_active, true);
  assert.deepEqual(item.revision_history, []);
});

test("rejeita item sem nome e tipo desconhecido", () => {
  assert.throws(() => createLibraryEntry({ entryType: "profile", category: "geologia", name: " " }), /nome/);
  assert.throws(() => createLibraryEntry({ entryType: "unknown", category: "geologia", name: "Perfil" }), /inválido/);
});

test("combina catálogo padrão e opções personalizadas sem duplicar", () => {
  const entries = [
    { entry_type: "catalog_option", category: "litologia", name: "Gabro", is_active: true },
    { entry_type: "catalog_option", category: "litologia", name: "Basalto", is_active: true },
    { entry_type: "catalog_option", category: "litologia", name: "Granito", is_active: false }
  ];
  assert.deepEqual(libraryOptions(entries, "litologia", ["Basalto", "Granito"]), ["Basalto", "Granito", "Gabro"]);
});

test("mostra itens gerais e somente os itens do projeto ativo", () => {
  const entries = [
    { id: "global", is_active: true, project_id: null },
    { id: "current", is_active: true, project_id: "p1" },
    { id: "other", is_active: true, project_id: "p2" },
    { id: "inactive", is_active: false, project_id: null }
  ];
  assert.deepEqual(visibleLibraryEntries(entries, "p1").map(x => x.id), ["global", "current"]);
});

test("salva somente campos preenchidos no perfil", () => {
  const payload = profilePayload({ litologia: "Basalto", maciço: "Fraturado", altura: "", agua: null }, "geologia");
  assert.deepEqual(payload, { litologia: "Basalto", "maciço": "Fraturado" });
});

test("aplica perfil somente a campos existentes no formulário", () => {
  const controls = {
    litologia: { value: "" },
    maciço: { value: "" }
  };
  const form = { elements: { namedItem: name => controls[name] || null } };
  const applied = applyProfileToForm(form, {
    entry_type: "profile",
    payload: { litologia: "Basalto", "maciço": "Maciço compacto", unknown: "ignorar" }
  });
  assert.deepEqual(applied, ["litologia", "maciço"]);
  assert.equal(controls.litologia.value, "Basalto");
  assert.equal(controls["maciço"].value, "Maciço compacto");
});

test("atualiza perfil preservando identidade e incrementando revisão", () => {
  const original = {
    id: "profile-1", entry_type: "profile", category: "geologia",
    name: "Basalto padrão", description: "Perfil geológico",
    payload: { litologia: "Basalto" }, revision: 2, project_id: "p1",
    created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-02T00:00:00.000Z", is_active: true,
    revision_history: [{ revision: 1, name: "Nome inicial", payload: { litologia: "Basalto" } }]
  };
  const updated = reviseLibraryProfile(original, {
    name: "Basalto atualizado",
    payload: { litologia: "Basalto", dureza: "Alta" }
  });
  assert.equal(updated.id, original.id);
  assert.equal(updated.project_id, original.project_id);
  assert.equal(updated.created_at, original.created_at);
  assert.equal(updated.name, "Basalto atualizado");
  assert.equal(updated.revision, 3);
  assert.equal(updated.revision_history.length, 2);
  assert.equal(updated.revision_history[1].revision, 2);
  assert.equal(updated.revision_history[1].name, "Basalto padrão");
  assert.deepEqual(updated.revision_history[1].payload, { litologia: "Basalto" });
  assert.deepEqual(updated.payload, { litologia: "Basalto", dureza: "Alta" });
  assert.notEqual(updated.updated_at, undefined);
});

test("impede atualização de item que não seja perfil ou sem campos", () => {
  assert.throws(() => reviseLibraryProfile({ entry_type: "catalog_option" }, { payload: { litologia: "Basalto" } }), /perfil válido/);
  assert.throws(() => reviseLibraryProfile({ entry_type: "profile", name: "Perfil", revision: 1 }, { payload: {} }), /ao menos um campo/);
});


test("preserva snapshot da revisão anterior quando o perfil ainda não possui histórico", () => {
  const original = {
    id: "profile-legacy", entry_type: "profile", category: "geologia",
    name: "Perfil legado", description: "Cadastro antigo",
    payload: { litologia: "Granito" }, revision: 1, project_id: null,
    created_at: "2026-02-01T00:00:00.000Z", updated_at: "2026-02-02T00:00:00.000Z"
  };
  const updated = reviseLibraryProfile(original, { payload: { litologia: "Granito", dureza: "Alta" } });
  assert.equal(updated.revision, 2);
  assert.equal(updated.revision_history.length, 1);
  assert.equal(updated.revision_history[0].revision, 1);
  assert.equal(updated.revision_history[0].name, "Perfil legado");
  assert.deepEqual(updated.revision_history[0].payload, { litologia: "Granito" });
});


test("valida ciclo completo de perfil: criação, duas atualizações e recuperação JSON", () => {
  const created = createLibraryEntry({
    entryType: "profile",
    category: "geologia",
    name: "Perfil de validação",
    description: "Registro inicial",
    payload: { litologia: "Basalto", dureza: "Alta" },
    projectId: "projeto-validacao"
  });

  const firstUpdate = reviseLibraryProfile(created, {
    name: "Perfil de validação v2",
    description: "Primeira revisão",
    payload: { litologia: "Basalto", dureza: "Média" }
  });
  const secondUpdate = reviseLibraryProfile(firstUpdate, {
    name: "Perfil de validação v3",
    description: "Segunda revisão",
    payload: { litologia: "Granito", dureza: "Alta" }
  });

  // Simula a serialização JSON usada para transportar/persistir JSONB no Supabase.
  const recovered = JSON.parse(JSON.stringify(secondUpdate));

  assert.equal(created.revision, 1);
  assert.deepEqual(created.revision_history, []);
  assert.equal(secondUpdate.revision, 3);
  assert.equal(recovered.id, created.id);
  assert.equal(recovered.project_id, "projeto-validacao");
  assert.equal(recovered.created_at, created.created_at);
  assert.equal(recovered.name, "Perfil de validação v3");
  assert.deepEqual(recovered.payload, { litologia: "Granito", dureza: "Alta" });
  assert.equal(recovered.revision_history.length, 2);
  assert.equal(recovered.revision_history[0].revision, 1);
  assert.equal(recovered.revision_history[0].name, "Perfil de validação");
  assert.deepEqual(recovered.revision_history[0].payload, { litologia: "Basalto", dureza: "Alta" });
  assert.equal(recovered.revision_history[1].revision, 2);
  assert.equal(recovered.revision_history[1].name, "Perfil de validação v2");
  assert.deepEqual(recovered.revision_history[1].payload, { litologia: "Basalto", dureza: "Média" });
  assert.notEqual(recovered.updated_at, undefined);
  assert.equal(created.name, "Perfil de validação");
  assert.deepEqual(created.payload, { litologia: "Basalto", dureza: "Alta" });
});
