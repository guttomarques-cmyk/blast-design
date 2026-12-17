# Protocolo de validação em campo

## Objetivo
Estabelecer evidência de desempenho antes de habilitar segmentação automática ou apresentar percentis como distribuição mássica.

## Plano mínimo
- Selecionar pilhas e litologias distintas, cobrindo fragmentos finos, intermediários e blocos graúdos.
- Fotografar regiões superior, central, inferior, laterais e pontos de transição, evitando duplicidade de fragmentos entre imagens.
- Registrar câmera, lente, distância, ângulo, iluminação, dimensão da esfera e posição relativa ao plano da pilha.
- Delinear manualmente contornos de referência por avaliadores independentes e registrar divergências.
- Comparar segmentação automática com referência usando precisão, revocação, IoU/Dice e erro de contagem.
- Comparar percentis com método de referência apropriado à operação, explicitando se a referência é por massa, volume ou área.
- Avaliar repetibilidade entre operadores e imagens; quantificar incerteza e critérios de rejeição.
- Definir limites de oversize com o cliente a partir do britador, abertura, fluxo e produto requerido.

## Critérios de bloqueio
Não liberar como resultado validado quando houver escala inadequada, esfera fora do plano, baixa resolução, desfoque, oclusão relevante, perspectiva extrema, cobertura insuficiente ou divergência acima do limite aprovado pela equipe técnica.

## Registro obrigatório
Guardar originais, hash, metadados, calibração, anotações, versão do motor, parâmetros, operador, data, resultados, limitações, revisão e aprovação técnica.

## Regra de comunicação
Até a validação formal, usar os termos “estimativa preliminar”, “diâmetro aparente” e “percentil ponderado por área projetada”. Não usar “granulometria mássica certificada” nem declarar precisão percentual sem estudo de validação.
