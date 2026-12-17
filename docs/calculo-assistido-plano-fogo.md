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

## Indicadores econômicos não operacionais — etapa em desenvolvimento
- O subtotal pode ser exibido com identificação explícita de composição parcial; campo vazio não equivale a custo zero.
- Custo por tonelada só é calculado quando todas as categorias previstas foram informadas e a produção em toneladas é positiva.
- Categorias sem ocorrência devem receber zero explícito. Complementos de bits/ferramentas, britagem/processamento e matacões/retrabalho ficam separados dos custos já agrupados no lançamento de Gestão de Custos, para reduzir risco de dupla contagem.
- A comparação entre cenário atual e alternativa exige custos completos, massa positiva e coincidência declarada de moeda, unidade de massa, período, escopo e critério de apuração.
- Valores de comparação são econômicos/descritivos; não demonstram equivalência geológica, operacional ou superioridade técnica.
- Não há correção monetária, conversão de moeda/unidade ou estimativa de valores ausentes.

## Próximas etapas
1. Validar em preview a apresentação de subtotal parcial, custo/t e pendências de composição.
2. Testar comparação com bases idênticas e com diferenças de período, escopo ou critério; a comparação deve ficar bloqueada quando houver divergência.
3. Avançar para memória técnica e relatório final, preservando a rastreabilidade e a revisão humana.
4. Submeter cada modelo de engenharia a validação independente antes de qualquer ativação.
5. Validar relatório, trilha de revisão e experiência desktop/mobile.

## Preservação
- Não alterar a produção.
- Não fazer merge ou deploy sem autorização explícita.
- Não alterar configurações Cloudflare, SQL/RLS, Portal do Cliente ou módulos não relacionados.
- Preservar os fluxos, telas e dados já aprovados.
