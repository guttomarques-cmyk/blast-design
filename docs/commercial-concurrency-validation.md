# Validação de concorrência e restauração comercial

Esta rotina usa exclusivamente PostgreSQL descartável em CI. Não executa contra o Supabase, não cria perfis reais, não utiliza dados ou segredos de produção e não valida capacidade comercial de ponta a ponta.

Após a fixture de isolamento original, cria 50 titulares e contas sintéticas. Cada uma de 50 conexões concorrentes cria e relê um projeto com mesmo identificador lógico em contas distintas, verifica idempotência e nega leitura/edição de outra conta. Após confirmar quantidades, gera backup local temporário, restaura em banco separado e testa novamente as 50 fronteiras de acesso. O artefato sintético é descartado.

Não equivale a simular 50 clientes reais no Cloudflare, validar entrega de correio, webhooks, processamento de arquivos, throughput da internet ou restaurar backup do Supabase oficial. A validação em homologação ponta a ponta continua obrigatória antes de confirmar capacidade de produção. Não executar em base persistente.
