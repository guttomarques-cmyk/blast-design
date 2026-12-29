import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../src/engenharia-inteligente.js", import.meta.url), "utf8");

test("essential technical fields remain present; alternative costs share ledger categories", () => {
  const fields = [...source.matchAll(/\$\{(?:field|fieldList|area|select)\("([^"]+)"/g)].map(match => match[1]).sort();
  assert.match(source,/COST_CATEGORIES\.map\(\(\[key,label\]\)=>field\(alternativeKey\(key\),/);
  assert.match(source,/name="altBaseEquivalente"/);
  assert.deepEqual(fields, ["aberturaDescontinuidades","altProducao","alteracaoRocha","amostrasFragmentacao","bitAtual","cenarioNome","condicaoAguaGeomecanica","condicaoFuracao","confianca","d10Observado","d50Observado","d80Observado","dataCaracterizacao","dataMedicaoFragmentacao","direcaoMergulho","espacamentoDescontinuidades","fonteCaracterizacao","fonteDados","fonteMedicaoFragmentacao","malhaAtual","mergulhoDescontinuidades","metaVariacao","metodoCaracterizacao","metodoFuracao","metodoMedicaoFragmentacao","modelos","numeroFogos","objetivo","percentualFinosObservado","percentualMatacoesObservado","persistenciaDescontinuidades","preenchimentoDescontinuidades","premissas","referenciaRevisao","referencias","responsavel","revisorTecnico","rqdObservado","statusRevisao","tipoDescontinuidade","ucsObservada","vidaBit"]);
});

test("optional panels default closed in simplified mode and open in advanced mode", () => {
  const panels = [...source.matchAll(/<details class="ei-panel[^"]*"[^>]*>/g)];
  assert.equal(panels.length, 11);
  for (const [tag] of panels) assert.ok(tag.includes('${nivel==="avancado"?"open":""}'));
  assert.equal([...source.matchAll(/<\/details>/g)].length, panels.length);
});

test("simplified shortcuts use the existing form and report actions", () => {
  assert.match(source, /id="ei-form"/);
  assert.match(source, /type="submit">Gerar análise e relatório<\/button>/);
  assert.match(source, /id="ei-history-shortcut"/);
  assert.match(source, /form\.onsubmit=async event=>/);
  assert.match(source, /out\.querySelector\("#ei-save"\)\.onclick=/);
  assert.match(source, /heading\.after\(actions\)/);
  assert.match(source, /new FormData\(form\)/);
});

