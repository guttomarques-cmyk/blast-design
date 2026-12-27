# Ciclo comercial — homologação isolada

## Estado
Este conjunto acrescenta uma base de assinaturas **sintética**; não ativa o BLAST DESIGN oficial nem modifica o acesso aos módulos existentes. Não executar o SQL em banco ativo sem ambiente separado e migração revisada. O webhook fica desabilitado por padrão e só aceita a origem exata da prévia de homologação. Não criar outro checkout apenas para testar esta mudança.

- Catálogo mantido: Profissional (1 usuário, 10 projetos ativos, 20 análises/mês), Empresarial (10/50/100), Corporativo (50/ilimitados/500).
- Evento persistido antes do aceite; somente identificadores de evento/recurso, sem dados pessoais ou financeiros do corpo.
- Leitura autorizada da cobrança e assinatura na API Sandbox fixa; vínculo inicial somente com um checkout assinado, único, valor e período compatíveis. Não usa retorno do navegador como prova.
- Cobertura por ciclo verificado, negativa em atraso, estorno, cancelamento, ambiguidade ou falta de comprovação. Renovação futura pendente não corta a cobertura já paga. Janela conservadora de 48 horas sem observação atualizada: acesso sintético negado.
- Tabelas novas com RLS e sem grants a anon/authenticated; somente o servidor pode invocar RPCs. Alocação serializada por empresa e idempotente. Papéis de proprietário, gestor, membro e leitor; cotas de assento, projeto e IA.
- Notificação aceita não é pagamento confirmado nem ativação real.

## Homologação restante
1. Rodar CI com PostgreSQL descartável, inclusive os casos de isolamento e transições. A validação de navegador da PR também executa o build padrão (sem laboratório) e o build opt-in, com cenário anônimo na origem permitida totalmente interceptado localmente.
2. Provisionar um **banco/ambiente Sandbox separado** antes de configurar o webhook e a chave dedicada `BD_SANDBOX_WEBHOOK_TOKEN` (não confundir com a API key); não usar segredo de produção para testes. O adaptador exige `BD_SANDBOX_LIFECYCLE_PROJECT_REF` de outro projeto Supabase e `BD_SANDBOX_LIFECYCLE_DB_SECRET` dedicado, distinto do segredo do ledger anterior; rejeita ambos os projetos operacionais ativos (BR e geral). Preparar cópia explícita de registros de teste assinados neste ambiente, sem dados operacionais nem identidade real de cliente. Validar correspondência entre ambiente e chaves. `BD_SANDBOX_LIFECYCLE_ENABLED=1` somente nessa implantação segregada.
3. Executor periódico implementado no worker separado `commercial-sandbox-reconciler.js` (configuração `wrangler.commercial-sandbox.jsonc`, não implantada). Aplicar `commercial-sandbox-reconciliation.sql` após a base de ciclo no ambiente isolado. A fila usa leases de 5 minutos e retenta com backoff; a reconciliação de assinaturas conhecidas usa leases de 10 minutos, recupera a lista completa e paginada e renova a evidência a cada 12 horas; falhas retentam sem atualizar artificialmente a data da evidência. Um cron de 15 minutos processa lotes de até três eventos e duas empresas; capacidade adequada apenas à homologação pequena, revisar para escala real. Worker sem rota pública, desativado por padrão pelas duas flags. Configurar projeto isolado e segredos privados no worker dedicado e só então habilitar `BD_SANDBOX_LIFECYCLE_ENABLED` e `BD_SANDBOX_RECONCILE_ENABLED`. Não alterar a configuração de deploy oficial. A fila registra resultados mínimos; RPC service-only `bd_sb_reconciliation_health` retorna contagens. A janela de 48 horas sem evidência válida continua bloqueando o acesso sintético. Pagamentos iniciais ainda precisam de evento autenticado que vincule o checkout assinado; a recuperação periódica não adivinha nem cria novos vínculos.
4. Validar pagamento positivo, renovação, inadimplência, cancelamento, reembolso e reentrega de webhook com Asaas Sandbox real (simulações unitárias não substituem prova externa).
5. Migrar dados operacionais legados para empresa de maneira explícita, com auditoria dos vínculos; aplicar papéis e limites em todas as APIs reais (inclusive offline, portal, arquivos e IA). A base sombra ainda não controla essas APIs, não oferece gestão completa de assentos nem faturamento real. Não atribuir registros por heurística.
6. Revisar tratamento de preço/alteração de plano, período, recuperação de chave e janela de cobertura com casos reais; confirmar UX e auditoria. Só após todas as verificações passar ao ambiente oficial.

Nenhuma cobrança, assinatura real, concessão de acesso operacional ou mudança no banco ativo é autorizada por este código.

Referência: [Asaas — Listar cobranças](https://docs.asaas.com/reference/listar-cobrancas), [Cloudflare — Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/).

## Contrato de integração das cotas

`commercial-sandbox-entitlements.sql` acrescenta consulta de conta e liberação de vagas por arquivamento/remoção de membro. A API `/api/comercial/conta` verifica o JWT com o Auth **do projeto isolado**, exige `BD_SANDBOX_ENTITLEMENTS_ENABLED=1` e sua chave publicável `BD_SANDBOX_LIFECYCLE_PUBLISHABLE_KEY`. A identidade vem do servidor, jamais do corpo da requisição; plano, pagamento e limites vêm do banco. Resposta de consulta contém apenas papel, plano, situação e consumo do tenant solicitado se o ator for membro. A resposta sempre declara `operationalAccessGranted:false`.

Operações simuladas: `GET ?tenant=UUID`, `POST {tenantId,id,action}`, ações `allocate_project`, `archive_project`, `allocate_ai`, `add_member` (com `role`), `remove_member`. IDs de operação estáveis para idempotência. `409 limit` = cota atingida; `404 not_found` = ação não permitida ou recurso ausente sem revelar se existe; `503 unavailable` = não liberar. O endpoint não realiza perfuração, análise de IA, nem cria projetos operacionais. Não usar o sucesso de uma reserva sintética para liberar o aplicativo real.

### Integração operacional ainda pendente
- Antes de mudar qualquer tabela real, inventariar os registros, identificar o vínculo de cada projeto e seu proprietário usando IDs e uma atribuição explícita de empresa; conflitos e órfãos vão para revisão, nunca são inferidos por nome ou e-mail.
- Em um ambiente de teste com dados sintéticos, adaptar criação e arquivamento de projetos para reservar e consumir a vaga na mesma transação que grava o projeto real, não em chamadas independentes. A fila offline deve manter ID de operação estável, confirmar autorização e consumo no servidor durante sincronização e preservar o rascunho quando houver negativa.
- A autorização de cada leitura ou gravação deve combinar empresa, projeto, membro e papel no banco. Autorização global de administrador existente não deve substituir o vínculo explícito de cliente. O acesso ao portal e aos anexos deve ser validado independentemente em RLS e Storage.
- A contagem de IA deve ser aplicada no servidor antes de qualquer consumo da API de terceiro, com idempotência, estado de processamento, política de falha/reembolso de quota e proteção contra reexecução. Não confiar somente em um botão desabilitado.
- Cancelamento/atraso: oferecer consulta de situação e suporte à recuperação; decidir a política sobre leitura/exportação de dados próprios, sem apagar registros. Migrar e validar dados por empresa antes de impor bloqueios no aplicativo real.
- Validar regressões de todos os módulos e acesso cruzado, incluindo chamadas diretas pela API, portal e offline, além de conciliação de pagamento positivo real no Sandbox. Manter flags de cobrança e de autorização operacional desativadas até a conclusão.

