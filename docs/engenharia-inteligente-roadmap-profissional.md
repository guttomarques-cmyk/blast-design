# BLAST DESIGN — Plano de evolução da Engenharia Inteligente

## Objetivo
Evoluir a Engenharia Inteligente de cadastro/relatório preliminar para uma plataforma de apoio à engenharia de minas, com análises reproduzíveis, modelos versionados, dados rastreáveis, comparação de cenários e revisão técnica.

## Arquitetura aprovada e preservada
- Um módulo Engenharia Inteligente.
- Dois níveis: Simplificado e Avançado.
- Dois modos: Embocamento e Bancada em Operação.
- Embocamento explicita ausência de histórico comparável e maior incerteza.
- Bancada em Operação utiliza dados medidos e histórico, sem tratar estimativas como medições.
- Nenhum módulo existente, tela aprovada, fluxo de dados ou permissão deve ser removido.
- Não alterar SQL/RLS, Portal do Cliente, configurações Cloudflare, build ou deploy sem autorização específica.

## Frentes de desenvolvimento

### 1. Fundação de engenharia e qualidade dos dados
- Dicionário de variáveis com unidade, origem, método de medição, data e responsável.
- Validação de unidade, faixa plausível, campos incompatíveis e dados conflitantes.
- Separação explícita entre medido, informado, estimado, importado e sugerido.
- Indicador de prontidão por análise, não apenas percentual de preenchimento.
- Bloqueio de conclusões quando os dados mínimos não forem suficientes.

### 2. Biblioteca de modelos e memória de cálculo
Modelos a catalogar: Langefors–Kihlström, Ash, Kuz-Ram e Cunningham.
Cada modelo precisa de referência bibliográfica/edição, domínio de validade, variáveis, unidades, equações, testes de referência, limitações, sensibilidade, versão e validação técnica.
Estado inicial: catalogado, não habilitado para cálculo até que documentação e testes independentes estejam completos. A seleção de um nome não pode simular cálculo.

### 3. Caracterização geológica e geomecânica
- Litologia, alteração, resistência/caracterização disponível, estruturas e orientação.
- Persistência, espaçamento e condição das descontinuidades, água e variabilidade espacial.
- Anexos/evidências e origem da classificação.
- Separar observação de campo de interpretação técnica.

### 4. Fragmentação e resultados observados
- Registro de distribuição granulométrica medida, método, escala, amostragem e qualidade da imagem/dado.
- Indicadores de uniformidade, finos, matacões e retrabalho com critérios explícitos.
- Comparação entre previsão e resultado real somente quando o modelo estiver validado e calibrado para o domínio.
- Histórico de calibração por litologia/condição do maciço, sem extrapolação silenciosa.

### 5. Perfuração, ferramentas e equipamentos
- Cadastro de fabricantes/modelos com fonte documental, revisão e validade.
- Registro de diâmetro, desvio, profundidade medida, produtividade, consumo e vida útil observada.
- Verificações documentais de compatibilidade e consistência; não inventar especificações nem substituir o fabricante.

### 6. Vibração e efeitos do desmonte
- Importação/registro de sismogramas e metadados do monitoramento.
- PPV, frequência, distância, localização, instrumento, calibração e qualidade do sinal.
- Relacionar medições com histórico do local e limites aplicáveis, sempre identificando a norma/edição validada.
- Diferenciar dado medido de estimativa/modelo.

### 7. Comparação técnica e econômica
- Comparar cenários com mesma base de massa, período, moeda, escopo e critério de rateio.
- Incluir perfuração, ferramentas, insumos, carregamento, transporte, britagem, retrabalho e perdas quando houver dados.
- Apresentar sensibilidade, limitações e indicadores ausentes.
- Não declarar vencedor técnico com base apenas em menor custo.

### 8. Relatório profissional e governança
- Identificação, revisão, dados, fontes, unidades, modelos/versões, memória reproduzível, incerteza, evidências e conclusão preliminar.
- Estados documentais: rascunho, pendente de revisão, revisado e aprovado pelo responsável técnico.
- Identificação do responsável/revisor, referência documental e trilha de auditoria com data/hora e ator.
- Análises antigas preservam a versão do modelo e os dados usados.
- Exportação PDF com paginação A4 e histórico de revisões; assinatura digital e integridade imutável exigem implementação específica e não são presumidas pelo registro textual.

## Política de ativação dos modelos
Nenhum modelo passa para estado operacional apenas por existir na biblioteca. Exigir fonte verificável, implementação revisada, testes com casos de referência, validação independente e aprovação de profissional habilitado. Enquanto isso, mostrar claramente "não implementado" ou "aguardando validação".

## Limites de segurança e responsabilidade
O software apoia a análise técnica e a rastreabilidade. Não substitui o responsável técnico. Não emitir plano pronto para execução nem instruções automáticas de carregamento, iniciação ou disparo. Qualquer conteúdo técnico de alto impacto exige revisão formal, documentação e aprovação do profissional habilitado e conformidade legal aplicável.

## Sequência de entrega
1. Fundação: contratos de dados, validação, prontidão e trilha de auditoria.
2. Resultados: fragmentação medida, perfuração, ferramentas e vibração.
3. Modelos: documentação, implementação controlada e testes independentes, um modelo por vez.
4. Cenários: comparação técnico-econômica com bases equivalentes.
5. Relatório: memória técnica definitiva e fluxo de revisão/aprovação.
6. Testes integrados, regressão e validação em desktop/celular.

Cada etapa será desenvolvida em branch própria ou commits isolados, revisada em PR e validada em preview. A produção permanece intocada até aprovação explícita.
