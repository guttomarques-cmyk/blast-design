# Estratégia de IA — Engenharia de Fragmentação

## Decisão de arquitetura
A IA será o modo principal; a medição assistida/manual será complementar para revisão e contingência. A interface nunca deve apresentar resultados simulados como inferência real.

## Abordagem recomendada
O problema exige **segmentação por instância**: cada fragmento visível deve ter sua própria máscara/contorno, não apenas uma máscara única de “rocha”. A saída preserva a identidade de cada bloco para calcular área projetada, diâmetros equivalentes e Feret quando suportado.

A literatura específica inclui redes U-Net/ResNet, segmentação por instância e adaptação de Segment Anything. Isso demonstra viabilidade, mas não garante disponibilidade/licença de pesos nem generalização para litologias e condições brasileiras:
- Bamford, Esmaeili e Schoellig (2021), *A deep learning approach for rock fragmentation analysis*, DOI 10.1016/j.ijrmms.2021.104839.
- Guo et al. (2023), *Size measurement of blasted rock fragments based on FRRSnet+*, DOI 10.1016/j.measurement.2023.113207.
- Zhao, Li e Yu (2024), *Identification of Rock Fragments after Blasting by Using Deep Learning-Based Segment Anything Model*, Minerals 14(7), 654.
- Liu et al. (2025), *Characterizing segregation in blast rock piles: A deep-learning approach leveraging aerial image analysis*, Powder Technology, 121244.

## Pipeline proposto
1. Pré-checagem: formato, resolução, nitidez, exposição, perspectiva, escala, oclusão e cobertura.
2. Calibração: esfera/objeto conhecido, posição relativa ao plano e qualidade. Uma única esfera não corrige perspectiva ou variação de profundidade.
3. Segmentação por instância: máscara individual, confiança por instância e regiões não analisáveis.
4. Pós-processamento: remoção de ruído, tratamento de instâncias encostadas e prevenção de duplicidade entre fotografias.
5. Medição 2D: área projetada, diâmetro circular equivalente e Feret quando a máscara permitir.
6. Estatística: curvas e percentis com base explícita (contagem/área); sem conversão automática para distribuição mássica.
7. Revisão humana: aceitar, dividir, unir, apagar, desenhar e corrigir máscaras; trilha de auditoria.
8. Relatório/histórico: originais, overlay, parâmetros, versão do modelo, confiança, correções e limitações.

## Estratégia de modelo
- Benchmark controlado de segmentadores por instância (por exemplo, YOLO-seg e arquiteturas U-Net/Mask R-CNN/variantes acadêmicas), priorizando bordas, fragmentos pequenos, inferência e custo.
- Modelos fundacionais de segmentação podem auxiliar anotação/proposta de máscaras; não assumir que reconhecem automaticamente todos os fragmentos.
- Treinar/fine-tunar com imagens de pilhas detonadas e máscaras individuais revisadas por especialistas.
- Separar treino, validação e teste por pilha/operação/cliente para reduzir vazamento de dados.
- Versionar dataset, pesos, configuração, métricas e limiar de confiança.
- Registrar licenças de dados, pesos e bibliotecas antes de uso comercial.

## Dataset de campo
Coletar imagens representativas de basalto, granito, arenito e outras litologias, com variação de tamanho, umidade, poeira, sombras, iluminação, distância, lente, resolução, ângulo, sobreposição e material parcialmente enterrado. As anotações devem conter polígonos por fragmento, regiões ignoradas, qualidade e revisão. Obter autorização para imagens de clientes.

## Métricas e validação
**Segmentação:** precisão, revocação, F1, IoU/Dice por instância, AP de máscara, omissões/duplicações e desempenho por tamanho/litologia.

**Granulometria:** erro absoluto/relativo de D10/D50/D80/D90 e Xmáx aparente; comparação de curvas e repetibilidade.

**Referência física:** peneiramento ou protocolo apropriado, explicitando se a referência é por massa, volume ou área. Métrica de máscara alta não garante percentil operacional correto.

**Liberação:** aprovação técnica documentada em conjunto independente e representativo. Até lá, mostrar “IA experimental — requer revisão” e manter medição assistida.

## Arquitetura de implantação
- Interface chama endpoint same-origin `/api/fragmentacao/segment`.
- Serviço executa modelo em ambiente apropriado (GPU/CPU), sem chave secreta no navegador.
- Endpoint `/api/fragmentacao/health` informa disponibilidade e versão.
- Contrato inclui `imageWidth`, `imageHeight`, `modelName`, `modelVersion`, `inferenceId`, `instances[]` (polígono, confiança, área) e `imageQuality`.
- Sem serviço/modelo pronto, informar indisponibilidade e oferecer modo assistido.
- Persistir originais, máscaras, versão do modelo e revisões com controle de acesso por projeto/cliente.

## Estado desta etapa
Adiciona contrato de integração e normalização de resposta, mas **não inclui pesos treinados nem serviço de inferência ativo**. Próximo marco: benchmark/dataset e endpoint com modelo selecionado e validado.
