# Topografia e Volumetria 3D

## Entrada e processamento
- O DJI Mini 3 pode fornecer imagens JPEG originais para fotogrametria. Preserve EXIF, mantenha sobreposição e cobertura da superfície, respeite o plano de segurança e utilize referências dimensionais e pontos de controle independentes quando disponíveis.
- O Blast 360 **não hospeda** um motor de fotogrametria. Processe as imagens em seu OpenDroneMap/WebODM (ou outro software que exporte DSM) e importe o DSM GeoTIFF. Opcionalmente use a interface NodeODM com um servidor dedicado, HTTPS, autenticação por token e CORS para a origem do aplicativo. O token não é persistido. O arquivo GCP TXT é opcional. O conector solicita DSM e pacote de saída; valide a compatibilidade de cada servidor antes de enviar fotos reais.
- O modelo GeoTIFF deve ter banda única, projeção identificada em metros, grade regular norte-acima e cotas em metros. Não é possível inferir as unidades verticais de todos os arquivos; a confirmação documental é obrigatória. O ASCII ESRI requer identificação do sistema de coordenadas. Raster angular, rotacionado, acima de 64 MB ou 2 milhões de células é rejeitado. Recorte para o estoque sem reduzir resolução.
- A base deve ser uma cota conhecida de terreno plano ou um raster de terreno/levantamento anterior rigorosamente alinhado no mesmo referencial; DTM automaticamente inferido sob material não é necessariamente a base real. Não invente a cota. Para comparação de superfícies, a referência raster é obrigatória.
- Desenhe um polígono simples, ou selecione a grade inteira apenas se ela representar exatamente a área medida.
- As fotografias são enviadas somente ao servidor autorizado informado pelo operador, após confirmação; não são enviadas ao Supabase. Não compartilhe um token de servidor entre empresas não relacionadas.

## Método de cálculo e verificação
O cálculo integra a diferença de cota por célula, multiplicando pelo peso da área de interseção com o polígono. Volumes acima/abaixo da base são separados e a diferença líquida representa acréscimos menos reduções. A escala por referência de distância corrige uniformemente X/Y/Z, por isso área varia com s² e volume com s³. Correção uniforme não corrige deformações; valide com pontos independentes. Densidade aparente é informada, jamais presumida.

Não há preenchimento artificial de NoData. Qualquer falta de cobertura significativa bloqueia salvamento e relatório técnico. O modelo visual é agregado para manter o arquivo leve (não usado no volume). O registro conserva os resultados, geometria do contorno, datas, metadados e hashes SHA-256 dos arquivos; guarde os arquivos-fonte num repositório próprio para reproduzir o cálculo. O JSON é a memória de cálculo, não o raster original. O PDF inclui a imagem 3D real, legenda, volume abaixo da imagem e rastreabilidade. A verificação é declarada; não há certificado de precisão nem margem de erro automaticamente inventada.

## Implantação
A migração `supabase/volumetry-module-compatibility.sql` amplia somente o CHECK de módulos operacionais. RLS, usuários, registros, permissões e tabelas não são alterados. A área usa o fluxo legado/administrativo com persistência local e sincronização existente. A área comercial isolada não recebe o novo módulo até que o contrato RPC e sua autorização sejam homologados de forma independente.
