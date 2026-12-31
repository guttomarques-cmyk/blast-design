# Blast 360 — auditoria transversal de 31/12/2026

Base: revisão 126, commit `b23864309c07a98481ae4efe4c0623a32376ab92`.
Escopo: software, documentação, armazenamento, autorização, acessibilidade e desempenho. Nenhuma alteração nos cálculos técnicos, critérios de campo, cobrança ou infraestrutura produtiva.

## Correções verificáveis

- Evidências dos relatórios: desenhos armazenados são renderizados como imagens SVG inertes, não como HTML ativo. Fotos aceitam somente URLs de dados de imagem raster; a ausência de uma evidência é indicada explicitamente. O croqui não insere coordenadas ou URLs de fotos não escapadas no HTML.
- Biblioteca técnica: salvamento ou arquivamento e fila offline na mesma transação IndexedDB; revisão pendente tem precedência sobre uma leitura remota antiga. Arquivar um cadastro ainda não enviado mantém o cadastro inativo ao sincronizar. Campos locais (como `_id`) não são enviados como colunas da tabela. Leituras paginadas pelo proprietário; falha de gravação não é apresentada como sucesso.
- Interface: controles de formulários e ações com alvos táteis maiores, texto responsivo e sem alterar os controles do desenho ou a impressão; nomes e arquivos de saída da marca Blast 360. Chaves de armazenamento, URLs de implantação, identificação PWA e grupo Asaas permanecem os mesmos. O exportador de registros locais não é anunciado como backup completo do servidor.
- Desempenho: as interfaces maiores estão em chunks separados com inventário offline regenerado. Maior chunk JS desceu de 552,84 kB a aproximadamente 240 kB (não significa redução equivalente dos bytes de primeira instalação).
- Regressões: 6 novos testes Node, validação de SVG como imagem no Chromium e navegação por todas as 15 abas em duas larguras de celular. Nenhum dado de cliente utilizado nos testes.

## Cobertura da revisão

| Área | Verificação |
|---|---|
| Dashboard e Projetos | Navegação, registros sintéticos, carteira, arquivamento e separação por projeto. |
| Bancadas | Cadastro e vínculo ao projeto; impressão documental. |
| Croqui | 415 IDs sintéticos, apresentação 2D/3D, rótulos e tela cheia; PDF real e evidências inertes. |
| Engenharia Inteligente | Rascunho, integridade do registro e biblioteca durável. |
| Engenharia de Fragmentação | Lote simulado de 10 fotos, falha parcial, reprocessamento individual, histórico e PDF. |
| Topografia e Volumetria 3D | Arquivo GeoTIFF de teste, histórico e exportação por projeto. Não é calibração/validação de campo. |
| Qualidade; Planejado × Executado; Pós-Detonação | Registros sintéticos, ocorrências, revisões, vínculos e relatórios. |
| Sismografia, Custos e Equipe | Navegação e cadastro/relatórios conforme cobertura de testes; CSV de custos e presença sem ausentes. |
| Relatórios; Normas; Configurações | PDF com imagens, seleção por projeto, consulta/favoritos offline, transparência sobre cópia local. |
| Comercial; Portal | Cadastro, recuperação de senha, isolamento de interface, permissões simuladas, página de planos responsiva; nenhum pagamento real. |
| Pedidos de Serviço | Módulo continua removido da navegação; histórico preservado. |

## Evidências e limites

- Base: 356 testes Node aprovados; revisão: 362 testes Node aprovados. Build e suíte funcional Chromium local aprovados em dados sintéticos; verificação de largura adicional em 360/412 px sem excedentes.
- npm audit: zero vulnerabilidades conhecidas no lockfile auditado.
- Supabase oficial: projeto ACTIVE_HEALTHY; consulta somente leitura confirmou 22/22 tabelas públicas com RLS, 0 com SELECT de anon; coluna revision_history presente. Advisor: sem alerta de saúde; aviso de proteção de senhas vazadas desativada (recurso condicionado ao plano); uma tabela privada de pedidos desativados com RLS sem política e uma FK sem índice; índices sem uso observado não foram removidos. Não alteramos permissões nem o banco.
- Pendências externas: teste autenticado ponta a ponta com duas empresas reais, validação de campo por responsável técnico, IA e topografia em dados reais, e homologação comercial com cobrança/provisionamento reais controlados. As simulações não comprovam esses resultados. Sincronização concorrente entre dispositivos e recuperação de registros legados ainda precisam de testes específicos; não se deve declarar certificação ou garantia de ausência de falhas.

A publicação precisa do workflow e da confirmação do provedor de implantação após o merge.
