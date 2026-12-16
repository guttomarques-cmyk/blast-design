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
    created_at: "2026-01-01T00:00:00.000Z", is_active: true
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
  assert.deepEqual(updated.payload, { litologia: "Basalto", dureza: "Alta" });
  assert.notEqual(updated.updated_at, undefined);
});

test("impede atualização de item que não seja perfil ou sem campos", () => {
  assert.throws(() => reviseLibraryProfile({ entry_type: "catalog_option" }, { payload: { litologia: "Basalto" } }), /perfil válido/);
  assert.throws(() => reviseLibraryProfile({ entry_type: "profile", name: "Perfil", revision: 1 }, { payload: {} }), /ao menos um campo/);
});
