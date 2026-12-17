# BLAST DESIGN — Dicionário de dados da Engenharia Inteligente

**Status:** versão inicial para revisão de produto e engenharia  
**Escopo:** contrato de dados, unidades, proveniência e regras de integração entre módulos.  
**Limite:** este documento não define nem calcula parâmetros operacionais de desmonte.

## 1. Princípios do contrato

1. O registro original de cada módulo é a fonte primária; a Engenharia Inteligente mantém uma visão consolidada para análise, sem sobrescrever a origem.
2. Cada valor consolidado deve poder ser rastreado ao módulo e ao registro de origem. Quando o registro não possuir identificador, data, método ou responsável, a ausência deve permanecer explícita.
3. Valores ausentes não são zero. Texto livre não deve ser convertido em número sem regra documentada.
4. Não converter unidades silenciosamente. Conversões só podem ocorrer quando a unidade de origem estiver explícita e a transformação for determinística e testada.
5. Dados planejados, medidos, executados e observados são conceitos distintos. Não substituir um pelo outro.
6. Divergências entre fontes devem ser apresentadas para revisão humana. A ordem de seleção não constitui critério técnico para escolher o valor correto.
7. A origem predominante declarada pelo usuário (fonteDados) não substitui a proveniência individual de cada campo.
8. A triagem de qualidade não equivale à validação do modelo, aprovação do projeto ou autorização de execução.

## 2. Dicionário canônico de campos

| Campo canônico | Descrição | Unidade / formato canônico | Fonte primária atual | Regra de integração |
|---|---|---|---|---|
| projeto | Projeto associado | Identificador/nome | Bancadas | Preservar identificador original |
| bancada | Código ou identificação da frente | Texto | Bancadas; demais módulos para conferência | Usar código, bancada ou frente conforme disponível; divergência gera alerta |
| litologia | Tipo de rocha | Vocabulário controlado/texto | Bancadas; Pós-Detonação | Não inferir litologia ausente |
| maciço | Condição/resistência aparente do maciço | Classificação/texto observado | Bancadas | Não converter classificação em parâmetro geomecânico |
| alteracao | Grau de alteração | Classificação/texto | Bancadas | Preservar categoria de origem |
| agua | Condição de água | Classificação/texto | Bancadas | Preservar categoria de origem |
| estrutura | Estruturas geológicas observadas | Texto/evidência | Bancadas | Reunir fraturas e falhas sem inferir orientação |
| descricao | Descrição geológica e observações | Texto | Bancadas | Preservar como evidência textual |
| altura | Altura da bancada | m | Bancadas | Só aceitar número com unidade confirmada |
| extensao | Extensão da frente | m | Bancadas | Só aceitar número com unidade confirmada |
| largura | Largura/profundidade da praça | m | Bancadas | Não confundir com afastamento ou espaçamento |
| diametro | Diâmetro de perfuração | mm como unidade normalizada; preservar também o valor original | Perfuração; Controle de Qualidade | Não converter se a unidade de origem não estiver explícita; opção Outro exige conferência |
| profundidade | Profundidade média/medida | m | Perfuração; profundidade executada da Qualidade | Manter planejada e executada separadas na evidência |
| equipamento | Equipamento de perfuração | Texto/catálogo | Perfuração; Controle de Qualidade | Preservar fabricante/modelo informado |
| fragmentacao | Resultado de fragmentação observado | Texto/medição | Pós-Detonação | Não estimar nem inferir distribuição granulométrica |
| historico | Evidências históricas consolidadas | Texto com módulo de origem | Qualidade, Pós-Detonação e Sismografia | Concatenar evidências com rótulo do módulo; não sobrescrever |
| numeroFogos | Quantidade de desmontes comparáveis | inteiro (contagem) | Informado na análise | Exigir critério de comparabilidade documentado |
| custoPerfuracao | Custo de perfuração | BRL (R$) | Gestão de Custos | Preservar período, escopo e método de apropriação |
| custoInsumos | Custos de explosivos, acessórios e equipamentos agregados | BRL (R$) | Gestão de Custos | Manter componentes originais no registro de origem |
| custoCarregamento | Custo de carregamento | BRL (R$) | Gestão de Custos | Preservar período e escopo |
| custoTransporte | Custo de transporte | BRL (R$) | Gestão de Custos | Preservar período e escopo |
| outrosCustos | Outros custos | BRL (R$) | Gestão de Custos | Descrever natureza e critério de apropriação |
| producaoCusto / toneladas | Massa de produção associada | t | Gestão de Custos | Não comparar custos unitários sem base de massa equivalente |
| premissasCustos | Critério de apuração econômica | Texto | Gestão de Custos | Necessário para interpretar comparabilidade |
| PPV | Velocidade de partícula de pico | mm/s | Sismografia | Preservar medição e metadados do instrumento |
| frequencia | Frequência dominante | Hz | Sismografia | Não misturar séries sem avaliar comparabilidade |
| distancia | Distância sensor–fonte | m | Sismografia | Manter ponto e referência de medição |
| D10Observado, D50Observado, D80Observado | Percentis granulométricos medidos | mm | Pós-Detonação / medição documentada | Exigir método de medição e conjunto coerente |
| percentualFinosObservado, percentualMatacoesObservado | Frações observadas | % | Pós-Detonação / medição documentada | Faixa de 0 a 100; método deve ser declarado |

### Campos cuja unidade não está garantida na origem

- Diâmetro em registros legados pode ser número simples ou descrição textual. Não interpretar 3 como polegadas ou milímetros sem metadado.
- Profundidade e dimensões em registros legados podem não carregar unidade junto ao valor. A unidade da tela de Engenharia Inteligente não prova a unidade usada no módulo de origem.
- Valores econômicos precisam de moeda, período, escopo e método de apropriação. A apresentação em R$ não comprova comparabilidade.
- Textos consolidados de evidência não devem ser tratados como valores numéricos.

## 3. Matriz de fontes e mapeamento atual

| Módulo de origem | Campos de origem utilizados atualmente | Campos canônicos preenchidos |
|---|---|---|
| Bancadas | codigo, bancada, frente, projeto, material, resistencia, grauAlteracao, agua, altura, extensao, largura, condicaoFace, fraturas, falhas, descricaoMaterial, orientacaoFraturas, detalheTrincas, detalheFalhas, observacoes | Identificação, projeto, litologia, maciço, alteração, água, dimensões, condição da face, estrutura e descrição |
| Perfuração | bancada, equipamento, diametro, profundidade | Bancada, equipamento, diâmetro e profundidade |
| Controle de Qualidade da Perfuração | bancada, equipamento, diametro, profundidadeExecutada, profundidade planejada/executada, quantidade, afastamento, espaçamento, inclinação, azimute, conformidade, desvios e ação corretiva | Identificação, equipamento, diâmetro, profundidade executada e histórico de inspeção |
| Pós-Detonação | bancada, litologia, fragmentacao, distribuição, deslocamento, piso, backbreak, projeção, ocorrências, observações e conclusão | Identificação, litologia, fragmentação e histórico |
| Gestão de Custos | bancada, custos de perfuração, explosivos, acessórios, equipamentos, carregamento, transporte, outros custos, produção e critério de apuração | Identificação, custos, produção e premissas econômicas |
| Sismografia | PPV, frequência, distância, sismógrafo, número de série, certificado/validade de calibração, ponto de monitoramento, critério de referência, resultado e observações | Histórico e evidências sismográficas |

Os nomes acima refletem o mapeamento existente no código no momento desta revisão. Mudanças no esquema de qualquer módulo devem atualizar esta matriz e seus testes na mesma alteração.

## 4. Metadados mínimos de proveniência por campo

Sempre que disponíveis, preservar:

- sourceModule: módulo de origem;
- sourceRecordId: identificador original do registro;
- sourceLabel: identificação legível do registro;
- sourceField: campo original utilizado;
- capturedAt: data/hora da captura ou medição;
- responsible: responsável pelo registro;
- method: método de medição/caracterização;
- unitOriginal: unidade explicitamente registrada na origem;
- unitCanonical: unidade canônica após conversão documentada;
- conversion: fator/regra e versão, quando houver conversão.

A ausência de qualquer metadado deve ser exibida como “não informado” ou “origem não verificada”; não preencher por inferência.

## 5. Regras de conflito e reconciliação

- Identificadores de bancada divergentes: não consolidar silenciosamente; sinalizar e exigir conferência.
- Dimensões, diâmetro ou profundidade divergentes: manter valores originais, informar módulos/IDs e solicitar revisão; não selecionar automaticamente o primeiro valor como tecnicamente correto.
- Evidências textuais: reunir por módulo e preservar o texto original.
- Dados planejados versus executados: manter separados e identificados.
- Dados sem unidade: não converter nem usar em cálculo dependente de unidade.
- Dados sem data: podem ser exibidos como histórico não datado, mas não entram em comparação cronológica sem ressalva.
- Dados de custos sem base equivalente: não apresentar como comparação conclusiva.

## 6. Lacunas identificadas para a próxima implementação

1. A matriz de qualidade e o relatório agora recebem proveniência por campo para os registros vinculados (módulo, ID, identificação, campo original, data, responsável, método e unidade quando disponíveis). Ainda é necessário validar a cobertura de todos os campos e preservar essa proveniência em revisões posteriores do documento.
2. A seleção da origem predominante (fonteDados) é declarativa e não substitui a matriz de fontes vinculadas.
3. Parte dos registros legados não informa unidade, método, data ou responsável no mesmo campo/objeto.
4. Diâmetro, dimensões e profundidades precisam de metadados explícitos de unidade antes de qualquer indicador que dependa de conversão.
5. A Gestão de Custos precisa preservar e comparar moeda, período, escopo e método de apropriação, não apenas totais.
6. Os campos de evidência concatenados devem manter referência aos IDs originais para permitir abrir o registro de origem.

## 7. Implementação registrada nesta revisão

- A consolidação de fontes retorna proveniência individual por campo, além dos valores, origens e conflitos.
- A matriz de rastreabilidade exibe os registros de origem e seus identificadores.
- Para dimensões e profundidades vindas de registros vinculados, a unidade só é considerada conhecida quando existe metadado explícito na origem; preenchimento manual usa a unidade indicada no formulário.
- Para diâmetro, a unidade só é reconhecida quando consta no metadado ou está explícita no texto do valor. Não há conversão automática.
- Campos sem metadados permanecem pendentes; não são completados por inferência.

## 8. Critério de aceite desta etapa

- O dicionário deve corresponder aos nomes de campo e mapeamentos reais.
- Nenhuma unidade deve ser presumida a partir de um número isolado.
- Cada fonte deve ser identificável por módulo e registro.
- Divergências e ausências devem permanecer visíveis.
- Não deve haver alteração nos registros originais, banco de dados, RLS ou produção.
- Nenhum modelo operacional deve ser habilitado por esta etapa.

## 9. Limites de segurança e responsabilidade

Este dicionário organiza dados observacionais e administrativos. Não dimensiona malha, carga explosiva, acessórios, iniciação, temporização ou sequência de detonação. Modelos técnicos permanecem desabilitados até documentação, testes independentes e validação formal por profissional habilitado.
