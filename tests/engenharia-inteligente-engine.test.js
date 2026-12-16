import test from "node:test";
import assert from "node:assert/strict";
import {
  assessDataQuality, getEngineeringModel, canExecuteEngineeringModel, compareScenarioBasis
} from "../src/engenharia-inteligente-engine.js";

test("bloqueia prontidão quando falta dado obrigatório", () => {
  const result = assessDataQuality([{id:"geologia",fields:[
    {key:"litologia",value:"Basalto",required:true,source:"mapeamento"},
    {key:"estrutura",value:"",required:true}
  ]}]);
  assert.equal(result.readiness,"insuficiente");
  assert.equal(result.blockingCount,1);
});

test("exige unidade quando campo declara que precisa dela", () => {
  const result = assessDataQuality([{fields:[
    {key:"altura",value:15,required:true,requiresUnit:true,source:"medição"}
  ]}]);
  assert.equal(result.items[0].status,"missing_unit");
  assert.equal(result.readiness,"insuficiente");
});

test("marca origem não documentada para revisão", () => {
  const result = assessDataQuality([{fields:[
    {key:"litologia",value:"Granito",required:true}
  ]}]);
  assert.equal(result.readiness,"revisao_necessaria");
  assert.equal(result.completeRequired,0);
});

test("modelos catalogados não podem ser executados sem validação", () => {
  assert.equal(getEngineeringModel("kuz-ram").status,"catalogado_nao_implementado");
  assert.equal(canExecuteEngineeringModel("kuz-ram"),false);
  assert.equal(canExecuteEngineeringModel("modelo-inexistente"),false);
});

test("compara somente cenários com bases econômicas iguais", () => {
  const basis = {currency:"BRL",massUnit:"t",period:"2026-01",scope:"mina-a",allocationMethod:"por-tonelada"};
  assert.equal(compareScenarioBasis(basis,{...basis}).comparable,true);
  assert.equal(compareScenarioBasis(basis,{...basis,period:"2026-02"}).comparable,false);
});
