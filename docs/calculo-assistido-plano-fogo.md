# BLAST DESIGN — Cálculo Assistido de Plano de Fogo

## Decisão de produto
O recurso pertence exclusivamente ao fluxo da **Engenharia Inteligente**. Não será criado um módulo isolado nem um segundo cadastro de bancada.

A experiência preserva os dois níveis (Simplificado e Avançado) e os dois modos (Embocamento e Bancada em Operação). O recurso deve reutilizar os dados e vínculos já existentes nos módulos de bancada, perfuração, controle de qualidade, pós-detonação, sismografia, custos e biblioteca técnica.

## Experiência prevista
1. O usuário escolhe nível e modo da Engenharia Inteligente.
2. Reaproveita os registros existentes e complementa apenas os dados ausentes.
3. A pré-análise identifica campos ausentes, unidades, origem, método, data, responsável e qualidade documental.
4. A memória técnica organiza premissas, referências, limitações, incertezas e dados de entrada.
5. Indicadores descritivos que possuam fórmula documentada podem ser apresentados separadamente dos parâmetros de projeto.
6. O relatório preliminar registra versão, dados de origem, pendências, revisão e aprovação formal.

## Escopo implementado nesta etapa
- Integração de uma ação de pré-análise dentro do formulário atual da Engenharia Inteligente.
- Regras de prontidão diferentes para Simplificado/Avançado e Embocamento/Bancada em Operação.
- Recomposição dos campos a partir dos registros atualmente vinculados, limpando valores de fontes removidas ou substituídas.
- Aproveitamento do diâmetro, equipamento e profundidade executada registrados no Controle de Qualidade da Perfuração.
- Identificação de divergências entre fontes e reunião de evidências históricas com indicação do módulo de origem.
- Identificação explícita de pendências e alertas.
- Testes unitários das regras de prontidão e reconciliação de fontes.
- Proveniência individual por campo na matriz de rastreabilidade, incluindo módulo e identificador do registro quando disponíveis.
- Dicionário de dados com campos canônicos, unidades, fontes, metadados e regras de conflito: [engenharia-inteligente-dicionario-dados.md](./engenharia-inteligente-dicionario-dados.md).
- Nenhum novo cadastro duplicado, migração SQL ou alteração de RLS.

## Política de ativação dos cálculos
A triagem cadastral não é um cálculo de projeto nem uma aprovação técnica. A existência de um modelo no catálogo não autoriza sua execução.

Qualquer modelo que possa gerar parâmetros operacionais de desmonte permanece desabilitado até que exista:
- referência bibliográfica e edição verificável;
- domínio de aplicação e hipóteses explícitas;
- definições de variáveis, unidades e conversões;
- implementação revisada por pares;
- casos de referência e testes independentes;
- análise de sensibilidade, limitações e incerteza;
- validação documentada por profissional habilitado.

Esta etapa não calcula nem recomenda geometria operacional da malha, carga explosiva, acessórios, iniciação, temporização ou sequência de detonação. Também não emite instruções prontas para execução. O sistema apoia a organização e a revisão técnica; a responsabilidade e aprovação permanecem com o profissional habilitado.

## Indicadores econômicos não operacionais — implementados nesta branch
- O subtotal parcial é identificado como tal; campo vazio não equivale a custo zero. Categorias sem ocorrência devem receber zero explícito.
- Custo por tonelada só é calculado quando todas as oito categorias de cada cenário foram informadas e a produção em toneladas é positiva.
- O lançamento de Gestão de Custos fornece os valores disponíveis; os complementos de bits/ferramentas, britagem/processamento e matacões/retrabalho são informados separadamente, sem presumir que categorias ausentes sejam zero.
- A composição de insumos (explosivos, acessórios e equipamentos) só é considerada completa quando os três valores de origem estão presentes e são válidos.
- Período, projeto/escopo e critério do cenário atual ficam visíveis para conferência; a alternativa exige os mesmos dados. A comparação também exige moeda e unidade de massa iguais (BRL e tonelada nesta versão).
- A comparação é bloqueada quando custos, produção ou qualquer dimensão da base estiver incompleta ou divergente.
- O relatório discrimina as oito categorias dos dois cenários, identifica o lançamento de Gestão de Custos vinculado, registra as bases usadas e reproduz premissas, origem predominante, qualidade declarada, limitações e referências informadas.
- Valores são econômicos/descritivos; não demonstram equivalência geológica, operacional ou superioridade técnica. Não há correção monetária, conversão ou estimativa de valores ausentes.

## Próximas etapas
1. Executar CI e build após as alterações do relatório.
2. Validar em preview os campos de base atual/alternativa, subtotal parcial, custo/t e bloqueio por divergência.
3. Conferir visualmente a tabela de categorias, a origem do lançamento, as premissas e a memória técnica no relatório, em desktop e mobile.
4. Submeter cada modelo de engenharia a validação independente antes de qualquer ativação.

## Preservação
- Não alterar a produção.
- Não fazer merge ou deploy sem autorização explícita.
- Não alterar configurações Cloudflare, SQL/RLS, Portal do Cliente ou módulos não relacionados.
- Preservar os fluxos, telas e dados já aprovados.


## Relatório profissional e governança documental — etapa em implementação
- Estados documentais disponíveis: Rascunho, Pendente de revisão, Revisado e Aprovado pelo responsável técnico.
- A revisão exige identificação do revisor e referência documental; a aprovação exige identificação do responsável técnico e referência.
- Quando os dados de identificação/referência não estão presentes, o estado solicitado é rebaixado para Pendente de revisão e o relatório explica a pendência.
- A trilha registra a geração do documento e a situação documental inicial, com ator, data/hora e referência informada.
- A versão do controle documental passa a 1.1; o registro é declaratório, não equivale a assinatura digital, certificação independente ou autorização de execução.
- A impressão foi ajustada para papel A4, margens, hierarquia de títulos, tabelas e prevenção de cortes em blocos relevantes. A exportação continua sendo realizada pelo diálogo de impressão do navegador (Salvar como PDF).
