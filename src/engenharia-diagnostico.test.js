import test from "node:test";
import assert from "node:assert/strict";
import { evaluateBenchReadiness } from "./engenharia-diagnostico.js";

test("triagem identifica dados faltantes sem aprovar malha ou bitola", () => {
  const result = evaluateBenchReadiness({}, "embocamento");
  assert.equal(result.completeness, 0);
  assert.ok(result.missing.length > 0);
  assert.match(result.conclusion, /Não determina se a malha ou a bitola está dentro de um padrão/);
});

test("triagem registra completude documental quando os campos estão presentes", () => {
  const data = {
    projeto:"Pedreira teste", bancada:"Frente A", litologia:"Basalto", maciço:"Maciço compacto",
    estrutura:"Fraturas", alteracao:"Sã / pouco alterada", agua:"Seca", dureza:"Alta",
    altura:"15", extensao:"80", largura:"30", condicaoFace:"Regular", condicaoCrista:"Estável",
    diametro:"3 pol.", profundidade:"12", metodoFuracao:"Rotopercussiva", equipamento:"Perfuratriz X",
    bitAtual:"Fabricante/modelo X", vidaBit:"500", faceLivre:"Livre",
    condicaoFuracao:"Furação seca", descontinuidades:"Mapeadas", descricao:"Mapeamento inicial",
    malhaAtual:"Informada", referencias:"Referência técnica documentada"
  };
  const result = evaluateBenchReadiness(data, "embocamento");
  assert.equal(result.completeness, 100);
  assert.equal(result.status, "DADOS REGISTRADOS — REVISÃO TÉCNICA OBRIGATÓRIA");
  assert.match(result.conclusion, /não prescreve parâmetros operacionais/);
});

test("valores geométricos inválidos geram alerta, não recomendação operacional", () => {
  const result = evaluateBenchReadiness({ altura:"-1", extensao:"10", largura:"10" }, "bancada");
  assert.ok(result.warnings.some(item => item.includes("valor inválido")));
  assert.ok(!("recommendedPattern" in result));
});
