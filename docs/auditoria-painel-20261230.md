# Auditoria das tarefas do painel — 30/12/2026

Base auditada: `d647a80c235d190c181ad4f69ae3bc3fcac0e5dd` (main).
Os 19 itens abertos no painel eram exemplos; sua presença não comprovava defeito, implantação ou teste realizado. Esta lista verifica o código, sem usar dados reais, e mantém as validações de campo/publicação separadas.

| Tarefa | Resultado técnico e próximo controle |
|---|---|
| Sobreposição no croqui 3D | Algoritmo de rótulos e testes existentes; validação de 415 marcadores incluída na suíte de navegador. Saída de tela cheia reforçada. |
| Observações dos furos no PDF | Renderização por furo e apêndice para notas longas cobertos pelos testes; validar PDF visual no navegador. |
| Lote de várias fotos | Fluxo de até 10 amostras independentes e testes simulados existentes. Não usa dados reais de clientes nem executa cobrança de IA. Validar a integração real em ambiente autorizado. |
| Campos de caracterização da rocha | Ajuda e unidades existentes; glossário alfabético com uma única fonte de texto. |
| Consulta de normas offline | Há catálogo offline e armazenamento de PDF público importado; testes de filtros e formatos. Validar IndexedDB e recarga no navegador. |
| Planos no celular | Estilos responsivos existentes; validar visual e botões da página informativa. Não ativa cobrança. |
| Campos duplicados na qualidade | Referências vinculadas, inspeção própria, registro histórico e ocorrências separados; campos complementares identificados como opcionais. Não altera critérios técnicos. |
| Histórico separado do relatório final | Seleção em massa não inclui mais rascunhos nem croquis arquivados; seleção individual preservada. |
| Permissões dos pedidos | Módulo antigo Pedidos de Serviço desativado na navegação; dados históricos preservados. Não o reativar. Área comercial existente demanda teste de perfil, quando aplicável. |
| Rascunhos de engenharia | Rotina de armazenamento segregado por conta e projeto, com testes preexistentes. |
| Legenda do croqui 2D | Cores restauradas com validação e rótulos escapados; dados de desenho preservados. |
| Contraste da fragmentação | Contornos com traço de fundo e números com contorno escuro. |
| Fotos e legendas no PDF | Regras de paginação e testes existentes; conferir PDF renderizado. |
| Favoritos das normas | Pastas separadas de favoritos e PDFs no aparelho, com busca e filtros combináveis. |
| Isolamento por empresa | Testes de permissão de interface existentes; RLS de produção e sessão real não verificados neste ciclo. |
| Resumo de presença | Contagem, data e distinção entre seleção atual e presença salva; testes existentes de PDF excluindo ausentes. |
| Unidades nos registros de qualidade | Referência documental e unidades já definidas; campos opcionais esclarecidos e datas reais validadas. |
| Busca por número do pedido | Pedido de Serviço removido por solicitação anterior. Não criar/reintroduzir módulo desativado. Confirmar somente busca administrativa se houver escopo autorizado. |
| Exportação de análises de fragmentação | Relatório, JSON e evidência individual existentes; testes de integridade. Verificar exportação visual e conexão real antes de aprovação. |
| Títulos dos documentos | A biblioteca usa quebra de palavras e títulos responsivos; revisar visualmente telas estreitas. |
| Gravação de formulários | Testes de integridade, escopo, revisão e preservação; conferir fechar/reabrir no navegador, sem usar dados reais. |

Também revisados, embora aparecessem como exemplos publicados: rascunhos, favoritos, tela cheia e glossário. A presença no PDF, a página de planos e a data da operação têm implementação existente ou melhoria nesta revisão; publicação real ainda precisa de evidência.

## Evidências locais

- 348/348 testes na base.
- 356/356 testes após as correções (8 novos testes de regressão).
- `npm run build` concluído; 52 recursos no manifesto offline.
- Sem alterações de schema, permissões, cobrança, banco de produção ou registros reais.
- Chromium local incompleto; suíte visual não concluída neste ambiente. Executar o workflow de validação e verificar implantação antes de afirmar publicação.
- Não é uma certificação de engenharia, segurança de campo ou validação de infraestrutura externa.
