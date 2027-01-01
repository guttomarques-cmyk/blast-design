# BLAST 360 — controle de liberação comercial (31/12/2026)

**Decisão: não habilitar checkout público ou cobrança real até aprovação de todos os bloqueios.** Não mesclar integralmente a PR #64 (laboratório isolado). Não publicar minutas como contratos.

| Verificação | Evidência | Estado |
|---|---|---|
| Produção preservada | main fcc3c880; CI 362 testes e smoke em navegador referentes à versão anterior validada | Validado para esse commit |
| Isolamento | consulta no banco oficial: 22/22 tabelas públicas com RLS; zero com SELECT anon; ensaio sintético de 50 sessões | Validado nessas condições, não teste de carga real |
| Sincronização | teste automatizado de contextos independentes celular/desktop e fotos | Validado em simulação |
| Webhook sandbox | d3c3201: 11/11 testes unitários; função aplicada no banco de homologação após transação revertida; execute restrito a service_role; 0 resíduos | Código/migração validados |
| Cron sandbox | disparo controlado em 31/12 às 09:51 BRT: events=1, tenants=0, retry=0, unmatched=0, errors=0; sem acesso operacional | Validado |
| Processamento do evento de atraso | retentativa antecipada uma vez no sandbox após migração: confirmação de `ignored_non_recurring`, 8 eventos processados, 0 pendentes; 2 registros no ledger e 0 correspondentes ao evento avulso | Validado em homologação |
| Asaas oficial | diagnóstico autenticado de leitura e credencial separada verificados anteriormente | Conexão verificada; fluxo financeiro completo de produção não validado |
| Pagamento, liberação, renovação, estorno, suspensão, cancelamento | verificar ponta a ponta com casos controlados, sem cobrança de cliente real prematura | Bloqueante |
| E-mail transacional | SMTP padrão não serve a todos os destinatários; senha/cadastro possuem fluxos implementados | Bloqueante: configurar remetente autenticado e validar cadastro/recuperação |
| Backup/restauração | Free sem backup automático; restauração sintética validada; anexos exigem cópia independente | Bloqueante: definir destino protegido, orçamento e rotina, restaurar em ambiente isolado |
| Comercial e privacidade | minutas internas anexas | Bloqueante: dados reais do fornecedor, canais, limites/preços, revisão jurídica e aceite |
| Piloto | operação somente com empresas autorizadas; teste de uso real e tratamento de feedback | Bloqueante: selecionar participantes e validar |

## Critério final

1. Não usar segredos em documentação, GitHub ou logs. Configurar SMTP por painel seguro; validar entrega a usuário autorizado.
2. Backup separado do banco e objetos do Storage, criptografado em repositório de acesso restrito; comprovar restauração em projeto isolado, com inventário de objetos, permissões e períodos. Backup automático do banco, sozinho, não é cópia dos arquivos.
3. Aceitar clientes pagantes somente após verificar vínculo de cliente/assinatura, confirmação do provedor, isolamento e revogação, sem misturar laboratório com produção. Validar alertas e recuperação.
4. Piloto controlado, avaliação pelos responsáveis e evidência das funcionalidades administrativas, sem prometer segurança absoluta ou garantia de operação técnica.
5. Aprovação formal dos requisitos acima; publicar termos efetivos e preços aprovados. Registrar evidência, data, versão e rollback.

Documentação dos fornecedores: [SMTP Supabase](https://supabase.com/docs/guides/auth/auth-smtp), [backups Supabase](https://supabase.com/docs/guides/platform/backups).
