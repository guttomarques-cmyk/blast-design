import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/dashboard-refinement.css", import.meta.url), "utf8");
const dashboard = html.split('<div id="painel-original" class="bd-dashboard">')[1].split('<div id="app">')[0];
const visibleHome = dashboard.split('<details class="bd-dashboard-details">')[0];
const ids = (markup) => Array.from(markup.matchAll(/id="(metric-[^"]+)"/g), x => x[1]).sort();

test("Dashboard exibe apenas os três totais operacionais na entrada", () => {
  assert.deepEqual(ids(visibleHome), ["metric-bancadas", "metric-furos", "metric-projetos"]);
  assert.match(visibleHome, /<h1 id="bd-home-title">Central de operações<\/h1>/);
  assert.doesNotMatch(visibleHome, /Taxa de conformidade|Histórico de carregamento|Consumo de explosivos/);
});

test("Indicadores anteriores continuam disponíveis e recolhidos por padrão", () => {
  assert.match(dashboard, /<details class="bd-dashboard-details">\s*<summary>Indicadores detalhados<\/summary>/);
  assert.deepEqual(ids(dashboard), ["metric-bancadas", "metric-comparativos", "metric-conformativos",
    "metric-furos", "metric-inspecoes-avaliadas", "metric-posdetonacao", "metric-projetos",
    "metric-qualidade", "metric-relatorios", "metric-taxa-conformidade", "metric-ultima-operacao"]);
});

test("Atalhos visíveis apontam para módulos existentes na navegação", () => {
  const nav = html.split('<nav class="bd-nav" aria-label="Menu principal">')[1].split("</nav>")[0];
  const allowed = new Set(Array.from(nav.matchAll(/data-module="([^"]+)"/g), x => x[1]));
  const routes = Array.from(visibleHome.matchAll(/data-module="([^"]+)"/g), x => x[1]);
  assert.deepEqual(routes, ["Projetos", "Croqui de Perfuração", "Engenharia Inteligente", "Engenharia de Fragmentação", "Relatórios"]);
  assert.ok(routes.every(route => allowed.has(route)));
});

test("CSS do Dashboard inclui estados de foco e layout adaptável", () => {
  assert.match(css, /#painel-original \.bd-home-kpis\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css, /#painel-original \.bd-home-shortcuts\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /\.bd-dashboard-details summary:focus-visible/);
  assert.match(css, /\.bd-home-shortcuts \.bd-shortcut-card strong\{[^}]*white-space:normal/);
});


test("A nova capa usa a arte local inteira e não cobre o acesso aos projetos", () => {
  assert.match(visibleHome, /<img class="bd-home-cover" src="\/images\/blast360-cover\.webp"[^>]*width="1536" height="864"/);
  assert.match(visibleHome, /class="bd-hero-primary" data-module="Projetos"/);
  assert.match(css, /#painel-original \.bd-home-cover\{[^}]*object-fit:contain/);
  const asset = readFileSync(new URL("../public/images/blast360-cover.webp", import.meta.url));
  assert.equal(asset.toString("ascii", 0, 4), "RIFF");
  assert.equal(asset.toString("ascii", 8, 12), "WEBP");
});
