# Auditoria de cadastros e responsabilidades dos módulos

Base auditada: `main` no commit `9fac9c4ea9789efe68ae9f4613aea8fc9e9e2a86`.

## Objetivo

Cada informação operacional deve ter um único módulo de origem. Os demais módulos devem consultar e referenciar esse dado, sem pedir novo preenchimento. Não remover campos que representem medições, momentos ou responsabilidades diferentes.

## Fonte oficial por domínio

| Domínio | Módulo responsável | Uso pelos demais |
|---|---|---|
| Identificação do empreendimento/cliente | Projetos | Referência de contexto |
| Identificação, geologia, geometria e condição física da frente | Bancadas | Engenharia, Croqui, perfuração, inspeções e relatórios consultam a bancada |
| Execução da perfuração (equipamento, diâmetro, profundidade e quantidade) | Perfuração | Engenharia e relatórios consultam o registro escolhido |
| Desenho/representação e dados espaciais do croqui | Croqui de Perfuração | Comparativos e inspeções consultam o croqui; não duplicar sua geometria |
| Conferência e medição de qualidade | Controle de Qualidade da Perfuração | Engenharia e relatórios consultam resultados |
| Diferenças entre planejado e executado | Comparativo Planejado × Executado | Resultado de comparação, sem recadastrar a origem |
| Registro de carregamento | Carregamento | Relatórios consultam o registro |
| Resultado observado após o desmonte | Pós-Detonação | Engenharia e relatórios consultam o resultado |
| Medições de vibração e rastreabilidade do instrumento | Sismografia | Pós-Detonação e relatórios referenciam a medição; preservar os contextos próprios |
| Custos efetivamente lançados | Gestão de Custos | Engenharia compara indicadores a partir dos lançamentos existentes |
| Análises, critérios, premissas e conclusões | Engenharia Inteligente | Referencia dados operacionais e registra apenas o que é próprio da análise |

## Sobreposições encontradas

- Bancadas e Engenharia: litologia/material, alteração, resistência/dureza, água, estruturas/fraturas, altura, extensão, largura, face livre e condições da face.
- Perfuração e Engenharia: equipamento, diâmetro e profundidade. A Engenharia também possui dados que o cadastro operacional ainda não coleta (bit/fabricante, método, condição e vida útil); esses campos adicionais não devem ser confundidos com repetição.
- Controle de Qualidade e Engenharia: diâmetro, equipamento, profundidade e identificação da bancada. Planejado e executado precisam permanecer distintos.
- Croqui e Engenharia: altura e geometria/descrição da malha. O croqui contém estado visual e espacial próprio; não deve ser apagado nem substituído por um texto duplicado.
- Pós-Detonação e Engenharia: litologia, fragmentação, matacões, finos e observações. Na Engenharia esses itens devem ser apresentados como evidência referenciada, não como novo cadastro do mesmo resultado.
- Sismografia e Pós-Detonação: vibração, frequência, distância e identificação do equipamento. Manter Sismografia como registro metrológico detalhado; Pós-Detonação pode vincular uma medição, sem criar uma segunda medição.
- Gestão de Custos e Engenharia: custos de perfuração, carregamento, transporte, processamento e produção. Gestão de Custos é a fonte dos lançamentos; Engenharia pode calcular uma comparação sem solicitar novamente os mesmos valores.
- O responsável e a data aparecem em vários módulos. Não são necessariamente duplicação: identificam quem fez cada atividade e quando. Não centralizar nem sobrescrever a autoria de cada registro.

## Regras de refatoração

1. Usar identificadores e vínculos explícitos entre projeto, bancada e registros relacionados.
2. Selecionar registros existentes e exibir seus dados como referência; não copiar silenciosamente nem transformar campos ausentes em zero.
3. Permitir atualização somente no módulo que é dono do dado. Na tela consumidora, oferecer navegação/atalho para editar a origem.
4. Diferenciar planejado, executado, medido, observado e estimado.
5. Preservar os dados históricos e o formato dos relatórios já salvos.
6. Não alterar SQL, RLS, Portal do Cliente ou políticas de acesso nesta refatoração.
7. Fazer a migração em etapas, com testes de compatibilidade e revisão antes de qualquer merge.

## Escopo de implementação

Esta auditoria é o mapa de referência. A remoção de campos repetidos só pode acontecer depois de a tela consumidora conseguir localizar e vincular os registros de origem. A primeira entrega deve implementar a seleção/referência dos registros existentes; a etapa seguinte remove os inputs duplicados e mantém no módulo consumidor apenas dados específicos da análise.
