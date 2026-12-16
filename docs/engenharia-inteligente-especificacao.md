# BLAST DESIGN — Engenharia Inteligente

## Decisão de produto aprovada

Um único produto BLAST DESIGN, com módulos independentes e dados compartilhados segundo as permissões existentes. A Engenharia Inteligente possui dois níveis de utilização e dois modos de engenharia:

| Nível | Embocamento | Bancada em Operação |
|---|---|---|
| Simplificado | Cadastro orientado, diagnóstico de dados, indicadores e relatório resumido | Cadastro da situação existente, diagnóstico, comparação econômica e relatório resumido |
| Avançado | Memória técnica, referências, hipóteses, incertezas e trilha de revisão | Memória técnica, histórico, comparação de cenários, premissas econômicas e trilha de revisão |

## Objetivo funcional

O usuário informa os dados disponíveis sobre projeto, bancada, litologia, maciço, geometria, perfuração, equipamentos, resultados observados e custos. O sistema deve:

1. Verificar consistência, unidades, campos ausentes e qualidade das fontes.
2. Identificar se os dados são suficientes para cada tipo de análise.
3. Calcular somente indicadores cuja base de dados esteja disponível e cuja fórmula esteja documentada.
4. Comparar cenários tecnicamente elegíveis e economicamente comparáveis.
5. Expor premissas, limitações, sensibilidade e incerteza.
6. Gerar relatório técnico preliminar com os dados de entrada, resultados, fontes, versão do modelo e estado de revisão.
7. Preservar o resultado e o histórico de revisão no registro do projeto.

## Modos de engenharia

### Embocamento

Primeira detonação ou primeira aplicação em uma frente sem histórico comparável. Deve aceitar dados de mapeamento, observações geológicas, sondagens, testemunhos e caracterização geomecânica. A ausência de histórico deve ser explícita e elevar a incerteza; o sistema não deve preencher lacunas com valores presumidos.

### Bancada em Operação

Avalia uma situação existente com base nos dados informados e nos resultados medidos. Deve comparar o cenário de referência com alternativas candidatas, incluindo impacto em fragmentação, perfuração, produtividade e custo total, sem otimizar uma etapa isoladamente.

## Biblioteca de modelos

A biblioteca deverá catalogar, no mínimo, Langefors–Kihlström, Ash, Kuz-Ram e Cunningham, além de métodos complementares de caracterização geomecânica e avaliação de fragmentação.

Antes de ativar qualquer modelo em cálculo de produção, cada implementação deve possuir:
- referência bibliográfica e edição verificável;
- domínio de aplicação e condições de validade;
- definições de variáveis, unidades e conversões;
- equações implementadas e testes independentes;
- requisitos de dados de entrada;
- limitações, sensibilidade e incerteza;
- versão, data de revisão e responsável pela validação.

A seleção de um modelo na interface, isoladamente, não significa que ele seja aplicável ou esteja validado para um caso concreto.

## Otimizador de custos

Comparar o custo global do processo, conforme a disponibilidade de dados:
- perfuração e ferramentas;
- manutenção e produtividade;
- insumos e serviços de desmonte;
- carregamento e transporte;
- britagem e processamento;
- matacões, retrabalho e perdas;
- produção efetivamente medida.

Indicadores devem informar período, moeda, unidade, origem dos preços, critério de rateio e massa de referência. Cenários sem dados equivalentes não devem ser apresentados como comparação conclusiva.

## Automação de cadastros e preenchimento

A interface deve priorizar seleção e reaproveitamento, reduzindo digitação repetitiva:

- **Geologia:** listas para litologia, condição do maciço, alteração, água, estruturas e dureza; campo livre para observações e situações não catalogadas.
- **Geometria:** dimensões numéricas medidas, com listas para orientação da face, condição da face, crista e face livre.
- **Perfuração:** diâmetros sugeridos em lista pesquisável que também aceita valor personalizado; método e condição de furação em listas; equipamento e bit com sugestões editáveis.
- **Histórico:** listas para ocorrência de matacões, finos, uniformidade e origem dos dados; quantidades e massas permanecem numéricas.
- **Economia:** categorias de custos já organizadas; valores, período e massa de referência são informados pelo usuário ou recuperados de um registro anterior. Nunca presumir preço ou custo.
- **Reaproveitamento:** seletor para carregar dados de uma análise salva anteriormente. O usuário pode revisar e alterar os campos antes de gerar um novo registro; o relatório anterior permanece preservado.
- **Exceções:** opções “Outro / informar”, campos de observação e listas editáveis devem permitir situações que não estejam no catálogo.
- **Rastreabilidade:** valores recuperados de registros anteriores devem continuar sujeitos à conferência do usuário. A interface não deve apresentar sugestões de catálogo como dados medidos ou validados.

A regra de experiência é “selecionar primeiro, complementar depois”. O modo simplificado exibe apenas os campos essenciais; o avançado disponibiliza os campos adicionais de memória técnica, fontes, qualidade dos dados e incertezas.

## Biblioteca técnica persistente

A Engenharia Inteligente possui uma biblioteca própria, independente dos registros operacionais existentes.

### Tipos de conteúdo
- **Catálogos personalizados:** litologia, condição do maciço, alteração, água, estruturas, dureza, condições geométricas, diâmetros, métodos de perfuração, equipamentos, bits, classificação de fragmentação e categorias do histórico.
- **Perfis reutilizáveis:** geologia, geometria, perfuração/equipamentos, histórico, estrutura econômica e cadastro completo.
- **Escopo geral:** itens disponíveis nos projetos do mesmo usuário.
- **Escopo do projeto:** itens visíveis somente no projeto ao qual foram vinculados.
- **Arquivamento:** remove o item das seleções futuras sem alterar relatórios ou análises antigas.
- **Preenchimento:** carregar um perfil apenas preenche os campos correspondentes; o usuário deve revisar os dados antes de gerar uma nova análise.
- **Economia:** perfis econômicos exigem confirmação explícita ao carregar; custos e massas precisam ser conferidos para o período da nova análise.
- **Rastreabilidade:** cada item registra categoria, nome, origem, revisão, escopo e datas de criação/atualização.

### Persistência e acesso
A tabela isolada `bd_engineering_library` armazena catálogos e perfis. A migração `supabase/engineering-library.sql` cria somente essa nova tabela e as políticas RLS próprias dela; não altera tabelas nem políticas existentes. O acesso inicial é restrito ao usuário autenticado proprietário do registro. A biblioteca local continua utilizável e sincroniza quando a tabela estiver configurada e houver conexão.

O escopo geral significa compartilhamento entre projetos da mesma conta. Compartilhamento multiusuário entre diferentes contas/colaboradores exige um modelo explícito de organização, membros e permissões; não deve ser simulado ampliando acesso entre usuários sem esse controle.

## Relatório automático

O relatório deve conter identificação, modo e nível, dados recebidos, qualidade/completude, caracterização, modelos e versões aplicados, cálculos reproduzíveis, cenários comparados, custos, limitações, incertezas, conclusão preliminar, evidências e campos de revisão/aprovação técnica. Deve permitir impressão ou exportação em PDF e manter histórico.

## Controles de segurança e governança

- A aplicação é ferramenta de apoio à decisão, não substitui o responsável técnico.
- Nenhum resultado deve ser rotulado como pronto para execução sem revisão e aprovação formal.
- Não gerar automaticamente instruções operacionais de carregamento, iniciação ou execução.
- Não inventar dados, parâmetros, normas, preços ou precisão.
- Referências normativas devem ser verificadas em fonte oficial e por edição/ano antes de serem incorporadas.
- Mudanças de modelo devem ser versionadas; análises antigas preservam a versão usada originalmente.
- A integração deve respeitar as permissões e políticas RLS existentes; esta entrega não altera políticas do Supabase.

## Estado da entrega e automação de cadastros

Na branch de correções/testes, a interface passou a incluir listas pré-definidas para os campos categóricos de geologia, geometria, perfuração e histórico, sugestões pesquisáveis para equipamento/bit/diâmetro, e reaproveitamento de campos de análises salvas. Campos numéricos de medidas e custos continuam exigindo valores reais; não são preenchidos por estimativa.

Implementada inicialmente na branch `feature/engenharia-inteligente`:
- entrada de dados para os dois modos e dois níveis;
- cadastro de geologia, geometria, perfuração, histórico e custos;
- cálculo de completude e indicadores econômicos básicos com dados informados;
- relatório preliminar imprimível;
- persistência usando o fluxo existente de registros.

Ainda pendente:
- comparação estruturada entre cenários;
- motor de modelos matemáticos validado;
- catálogo técnico de bits/equipamentos com dados de fabricantes;
- análise de fragmentação e calibração com resultados de campo;
- relatório PDF com layout documental definitivo;
- validação técnica dos catálogos e inclusão de fontes confiáveis de fabricante/equipamento;
- biblioteca persistente de cadastros compartilhados por projeto/cliente, com permissões adequadas;
- relatório PDF com layout documental definitivo;
- testes funcionais em dispositivos e validação com usuários.

A primeira entrega não prescreve malha, bit, carga ou sequência operacional. A implementação desses componentes depende de especificação técnica, fontes verificadas, testes e validação por profissional habilitado.
