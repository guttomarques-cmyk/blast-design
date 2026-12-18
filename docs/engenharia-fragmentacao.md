# Engenharia de Fragmentação — arquitetura e validação

## Objetivo
Módulo independente do BLAST DESIGN para registrar imagens de pilhas detonadas, calibrar a escala por referência conhecida, organizar medições de fragmentos, produzir indicadores aparentes, visualizar classes configuráveis e manter histórico técnico.

## Arquitetura por camadas
1. **Aquisição** — múltiplas imagens gerais e aproximadas, identificação da câmera, data, posição/ângulo, condição de iluminação e observações.
2. **Calibração** — esfera ou objeto de dimensão conhecida no mesmo plano aproximado dos fragmentos; registrar diâmetro real, diâmetro em pixels, método e qualidade da referência.
3. **Processamento** — motor independente para pré-processamento, segmentação, contornos, correção de perspectiva quando houver referências suficientes e associação de fragmentos entre imagens.
4. **Medição** — diâmetro equivalente por área, Feret mínimo/máximo, circularidade e área projetada, sempre identificando qual métrica foi realmente obtida.
5. **Estatística** — histogramas, curva acumulada, percentis e classes. A base de ponderação (contagem, área ou massa) deve estar explícita.
6. **Apresentação** — imagem original e imagem anotada, legenda de cores configurável, filtros e painel de qualidade da amostra.
7. **Relatório** — PDF com identificação, imagens, calibração, metodologia, resultados, limitações, revisão e responsável.
8. **Histórico** — comparação por projeto, bancada, litologia, detonação, britador e período.

## Escopo desta primeira fundação
O motor atual implementa calibração, conversão de escala, diâmetro circular/equivalente, classificação configurável e percentis ponderados pela área projetada aparente. As medições de entrada são assistidas/manualizadas. Não existe, nesta etapa, segmentador automático de fragmentos validado nem estimativa mássica certificada.

## Integração e persistência — etapa atual

- A tela está integrada ao menu e ao ambiente do projeto, mantendo o motor granulométrico independente.
- A comunicação entre a tela incorporada e o aplicativo principal usa mensagens same-origin e validação da origem e da janela emissora.
- Os registros são armazenados como módulo operacional `Engenharia de Fragmentação`, reutilizando `bd_operational_records`, o cache local e a fila offline já existentes.
- Cada análise salva mantém identificação da operação, data, litologia, britador, abertura informada, parâmetros de calibração, limites de classificação, anotações, indicadores, versão e status preliminar de validação.
- O histórico é filtrado pelo projeto ativo. No acesso independente, apresenta o histórico geral do usuário.
- A sincronização informa separadamente quando o registro está na nuvem, aguardando sincronização ou restrito ao modo demonstrativo.
- Esta etapa **não armazena a fotografia original**: registra nome e dimensões da imagem, mas marca explicitamente `imageAttachmentStatus: original_photo_not_stored`. A preservação e o armazenamento privado das imagens, com política de acesso própria, continuam como etapa pendente.
- Nenhuma tabela existente, política RLS ou configuração de produção foi alterada nesta etapa.

## Princípios de medição
- A esfera deve estar aproximadamente no mesmo plano dos fragmentos avaliados. Diferença de distância da câmera introduz erro de escala.
- Evitar lente grande-angular próxima, perspectiva oblíqua, sombras fortes, reflexos, poeira, desfoque e fragmentos fortemente sobrepostos.
- Capturar imagens que representem diferentes regiões da pilha; não escolher somente a face mais favorável.
- Não contar o mesmo fragmento em imagens sobrepostas. Registrar a área coberta por cada foto e a estratégia de amostragem.
- Uma foto mede projeções; não revela profundidade, massa, densidade, faces ocultas ou blocos encobertos.
- P80 só pode ser interpretado em relação à base estatística explicitada. P80 ponderado por área aparente não deve ser apresentado como P80 mássico.
- Oversize é definido pela especificação do britador/processo, não por um tamanho universal.
- Limites verde/amarelo/vermelho são parâmetros operacionais configuráveis, nunca padrões universais.

## Validação técnica antes de uso operacional
1. Montar conjunto de imagens representativas de diferentes litologias, tamanhos, condições de iluminação e geometrias.
2. Criar verdade de referência por delineamento manual revisado por mais de um avaliador.
3. Comparar detecção/segmentação: precisão, revocação, IoU/Dice e taxa de fragmentos não detectados/duplicados.
4. Comparar métricas granulométricas com método de referência adequado (peneiramento quando aplicável, levantamento físico ou protocolo validado para a operação).
5. Medir repetibilidade entre avaliadores, câmeras, distâncias e sessões.
6. Documentar incerteza, faixa de validade e critérios de rejeição de imagem.
7. Liberar automação somente após desempenho documentado e aprovação técnica formal.

## Dados recomendados por operação
- Cliente, projeto, pedreira, bancada, frente, data/hora e responsável.
- Litologia, alteração, umidade, condição de fraturamento e heterogeneidade.
- Identificação da detonação e vínculo com o registro de pós-detonação.
- Britador, abertura de alimentação, especificação do produto e limite operacional de oversize.
- Escala, tipo de referência, dimensão real, dimensão em pixels, plano de referência e qualidade da calibração.
- Imagens originais preservadas, metadados, hash, versões do processamento e alterações manuais.
- Método estatístico, unidade, base de ponderação, filtros, amostra e ressalvas.

## Segurança, privacidade e governança
- Não substituir aprovação do responsável técnico.
- Preservar imagem original e trilha de auditoria; anotações devem ser reversíveis.
- Separar dados informados, medidos, inferidos e calculados.
- Não misturar o motor granulométrico aos cálculos de plano de fogo.
- Armazenar imagens com controle de acesso, política de retenção e vínculo ao proprietário/projeto.
- Nenhum resultado preliminar deve ser rotulado como certificado ou validado.

## Próximas etapas
- Integrar a tela ao menu e ao fluxo de projetos.
- Implementar armazenamento de imagens e metadados com política de acesso revisada.
- Construir anotador de polígonos/contornos com overlay reversível.
- Avaliar modelos de segmentação e estratégia de inferência (cliente/servidor) após levantamento de custo, privacidade e dados de treinamento.
- Implementar relatório PDF e comparativos históricos.
- Executar testes automatizados, build, validação visual e protocolo de validação de campo.


## Integração inicial com Roboflow SAM 3

- Foram adicionadas Pages Functions same-origin em `/api/fragmentacao/health` e `/api/fragmentacao/segment`.
- A inferência inicial usa SAM 3 Concept Segmentation (PCS), com prompt textual configurável por `ROBOFLOW_SAM3_PROMPT` (padrão: `individual rock fragments`) e saída em polígonos.
- A chave `ROBOFLOW_API_KEY` é lida exclusivamente no servidor; não é enviada ao navegador nem armazenada no repositório.
- Os endpoints de saúde e inferência exigem sessão válida do Supabase e perfil administrativo ativo (`bd_profiles.role = admin`, `active = true`). A sessão de curta duração é solicitada ao aplicativo principal no momento da análise; chamadas anônimas ou de clientes são recusadas antes de consumir créditos do Roboflow.
- O endpoint limita imagens a 20 MB e aceita JPEG, PNG e WebP. As dimensões originais são enviadas como metadados para validar as coordenadas dos polígonos.
- O resultado é preliminar e requer revisão dos contornos. SAM 3 pré-treinado não é um modelo treinado especificamente para fragmentação de desmontes; não deve ser considerado validado para uso operacional.
- O endpoint de saúde confirma somente a presença da chave; não comprova conectividade nem sucesso de inferência. A integração só fica operacional após uma chamada real bem-sucedida ao Roboflow no ambiente Cloudflare que hospeda as Pages Functions. Para validar uma implantação de prévia, configure `ROBOFLOW_API_KEY` também no ambiente Preview; o segredo de Production é independente. A ausência do segredo retorna indisponibilidade explícita (503), sem simular segmentação.
- Antes de liberar uso técnico, testar com fotografias públicas e depois com imagens de campo autorizadas; medir precisão, revocação e IoU/Dice contra contornos revisados.
