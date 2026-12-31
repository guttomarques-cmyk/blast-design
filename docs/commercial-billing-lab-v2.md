# Laboratório financeiro v2 — somente Sandbox

**Não mesclar esta branch na main.** O endpoint aceita apenas o alias lab-billing-v2.blast-design-br.pages.dev e o administrador de homologação designado. O banco operacional e o Asaas de produção não recebem gravações.

A migração `commercial_billing_v2_sandbox_only` foi aplicada ao projeto Sandbox mzoxzumlpdvekeqqihov, derivada da fundação comercial e das duas migrações da PR #105 (estado production substituído por sandbox, com guarda de projeto histórico). Foi simulada com rollback antes de aplicação; 15 tabelas RLS, registros antigos preservados. A conta sintética não é um usuário real e não pode entrar por senha. 

O teste de conciliação consulta diretamente o Asaas Sandbox, não confia no callback do browser. A contratação oficial, SMTP e entrega de credenciais continuam sujeitos à validação separada. Nunca divulgar segredos ou dados de pagamento.


## Revisão de integridade — 31/12/2026

A conciliação exige a mesma sessão de checkout, cobrança, assinatura e cliente nas consultas independentes ao provedor, além da correspondência do pedido persistido. Listas incompletas, IDs divergentes e eventos sem lease não são reportados como acesso liberado. O retorno distingue pagamento verificado de atualização de estado não ativo. 15 testes Node do laboratório aprovados com respostas sintéticas (criação, recuperação, confirmação, pendência, estorno/cancelamento, divergências e repetição). Estes ensaios não substituem a execução do novo fluxo real no Asaas Sandbox. Nenhum segredo, usuário, pagamento, pedido ou banco real alterado; manter esta PR isolada e não mesclar à main.
