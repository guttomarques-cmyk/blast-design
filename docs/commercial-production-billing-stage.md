# Blast 360 — etapa de cobrança comercial, isolada e desativada

A conexão real de leitura do Asaas foi confirmada na versão oficial em 29/12/2026. Este conjunto não cria cobrança, não vincula assinatura a conta, não concede direito, não altera registros legados e não deve ser aplicado ao banco oficial antes de revisão. A PR #64 continua laboratório; não é base de implantação.

## Implementação desta etapa
- Contrato de preço no catálogo oficial (mensal e anual), payload de checkout hospedado, redirecionamentos fixos, verificação de identificadores e referência. Cartão permanece exclusivamente no Asaas; rota POST de criação implementada, mas bloqueada pelo código mesmo que a flag seja configurada.
- Verificação de assinatura e pagamentos por GET de produção, sem aceitar dados financeiros do navegador ou do webhook. Rejeita resultados incompletos, preço/ciclo divergentes, IDs cruzados, estorno e cobrança não comprovada. Gera apenas `verified_candidate`, nunca um direito. O vencimento delimita o ciclo; casos de calendário/alterações ambíguas ficam para validação. Checkout e assinatura de produção ainda precisam de homologação do contrato com o provedor.
- Reserva de pedido por identidade confirmada, aceita somente preços server-side e versão de termos; um pedido aberto por titular (inclusive resultado desconhecido). RPCs restritas ao serviço; nenhuma concessão a anon/authenticated. A entrada registra apenas identificador/tipo/recurso do evento, com deduplicação. Um resultado desconhecido não permite nova cobrança.
- Rota de webhook desativada por padrão, somente origem oficial, autenticação por segredo próprio, corpo limitado, sem registrar dados de cliente/cartão. A confirmação retornada significa somente armazenamento de evento, nunca crédito ou acesso. Não configurar token nem flag de recebimento até aplicar a migração revisada e validar uma fixture em ambiente temporário.

## Bloqueios para habilitar vendas reais
1. Aprovar termos e política comercial, cancelamento, reembolso e privacidade; versionar o consentimento e oferecer checkout autenticado. Separar explicitamente a credencial de escrita da já validada credencial de leitura; manter saques desativados. Não usar o segredo da Sandbox na produção.
2. O serviço de criação consome a reserva transacional, e não repete POST; falta implementar recuperação automática do resultado incerto e liberar a rota após revisão. Validar callback, retorno do checkout, expiração, cancelamento, pagamentos e tipos de evento com API de teste real.
3. Processador e reconciliador duráveis com leases, retry, estado confirmado e resposta a estornos/chargebacks; vincular somente checkout próprio a assinatura e pagamento por GET autenticado. Provisão transacional ao titular, revisão/renovação de cobertura e revogação; não criar perfil legado nem mapear dados existentes. Testes de atraso e concorrência no banco descartável.
4. Concluir e provar o escopo de funcionalidades faturadas (incluindo croqui, PDF, anexos, limites e isolamento). Integrar a UI de contratação, equipe e login; manter acesso isolado do legado e não anunciar suporte offline comercial sem implementação.
5. Homologar ponta a ponta no Sandbox e verificar migrações/segredos e gates na prévia, sem cobrança real de teste. Só então aprovar o lançamento real e abrir vendas.

Documentação do Asaas: https://docs.asaas.com/docs/checkout-com-assinatura-recorrente ; https://docs.asaas.com/docs/receba-eventos-do-asaas-no-seu-endpoint-de-webhook ; https://docs.asaas.com/reference/listar-cobrancas-de-uma-assinatura .
