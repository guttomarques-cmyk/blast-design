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
1. Rodar CI com PostgreSQL descartável, inclusive os casos de isolamento e transições.
2. Provisionar um **banco/ambiente Sandbox separado** antes de configurar o webhook e a chave dedicada `BD_SANDBOX_WEBHOOK_TOKEN` (não confundir com a API key); não usar segredo de produção para testes. O adaptador exige `BD_SANDBOX_LIFECYCLE_PROJECT_REF` de outro projeto Supabase e `BD_SANDBOX_LIFECYCLE_DB_SECRET` dedicado, distinto do segredo do ledger anterior; rejeita o projeto ativo conhecido. Preparar cópia explícita de registros de teste assinados neste ambiente, sem dados operacionais nem identidade real de cliente. Validar correspondência entre ambiente e chaves. `BD_SANDBOX_LIFECYCLE_ENABLED=1` somente nessa implantação segregada.
3. Implementar executor periódico com retentativas, monitoramento, reconciliação dos eventos pendentes/sem vínculo e atualização periódica das cobranças e assinatura; hoje a repetição de evento pendente dispara nova tentativa, mas não há scheduler independente. A janela de frescor evita liberação indefinida se não houver atualização.
4. Validar pagamento positivo, renovação, inadimplência, cancelamento, reembolso e reentrega de webhook com Asaas Sandbox real (simulações unitárias não substituem prova externa).
5. Migrar dados operacionais legados para empresa de maneira explícita, com auditoria dos vínculos; aplicar papéis e limites em todas as APIs reais (inclusive offline, portal, arquivos e IA). A base sombra ainda não controla essas APIs, não oferece gestão completa de assentos nem faturamento real. Não atribuir registros por heurística.
6. Revisar tratamento de preço/alteração de plano, período, recuperação de chave e janela de cobertura com casos reais; confirmar UX e auditoria. Só após todas as verificações passar ao ambiente oficial.

Nenhuma cobrança, assinatura real, concessão de acesso operacional ou mudança no banco ativo é autorizada por este código.
