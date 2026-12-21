# Fase 1 — integridade de registros e persistência
Base: commit f67cd06. Escopo: registros, armazenamento, fila e compatibilidade do esquema; sem alterar lógica técnica, permissões existentes, segredo de IA ou configuração de implantação.

## O que mudou
- Gravação local do registro e da fila em uma transação IndexedDB confirmada antes de apresentar sucesso.
- A sincronização é assíncrona; "salvo no aparelho" não significa "enviado à nuvem". O indicador mostra o total pendente, problemas do servidor e permite nova tentativa.
- Operações de uma conta não são enviadas por outra. Uma confirmação de uma versão anterior não elimina atualização mais recente. Falhas de rede ou servidor preservam a fila. Falhas isoladas de esquema não bloqueiam outras operações.
- Leitura dos próprios registros do administrador, paginada. Mescla por identificador e prevalência de operações pendentes, inclusive exclusões.
- Registro da fragmentação reutiliza o mesmo identificador em uma repetição após falha ou resposta tardia.
- Migração SQL compatibiliza os nomes do esquema com os módulos atuais e conserva os nomes históricos. O esquema de novas instalações também foi atualizado.

## Implantação (somente após aprovação)
1. Não executar SQL nem fazer merge durante a prévia. A prévia pode confirmar a gravação local, mas o Supabase real pode rejeitar módulos se a restrição antiga ainda estiver ativa. Não usar dados reais na validação.
2. No Supabase de teste, conferir os CHECKs e nomes atuais e produzir backup. Verificar se a restrição original tem o nome `bd_operational_records_module_check`. Se diferente ou personalizada, revisar antes de continuar.
3. Aplicar `supabase/operational-records-module-compatibility.sql` em teste. A transação falha integralmente em caso de CHECK adicional não previsto ou registros incompatíveis; preserva dados, RLS e permissões.
4. Verificar a gravação autenticada de todos os módulos documentais, o histórico e a sincronização. Conferir contagem de registros antes/depois e validar que usuário de outra empresa não acessa os dados.
5. Somente com autorização separada, repetir a verificação e a migração no banco de produção, depois publicar a versão aprovada.

## Aceitação manual pendente
- Criar projeto fictício online; verificar a mensagem de armazenamento local e esperar a fila ficar vazia. Reabrir em outro aparelho.
- Desconectar, cadastrar registro fictício, fechar e reabrir; reconectar e conferir exatamente um registro por identificador.
- Simular erro SQL no banco de teste; verificar que continua no histórico local e aparece pendente. Corrigir o erro e tentar novamente.
- Testar espaço insuficiente, troca de conta, registros volumosos e atualização/exclusão na mesma conta. Inspecionar o IndexedDB real, não apenas a simulação de testes.
- Testar integração com a tela de Engenharia Inteligente e a ponte da Fragmentação; conferir persistência do registro, sem confundir com anexos fotográficos, que ficam para a fase 2.

## Limites
- Testes Node exercitam a lógica com armazenamento simulado; não substituem testes IndexedDB e Supabase reais.
- Sincronização de versões concorrentes entre dispositivos, recuperação de registros legados sem marcação de origem, biblioteca técnica e croqui (persistência própria), fotografias/PDF, revisão de permissões e PWA são etapas de validação e melhorias separadas. A recuperação automática de registros locais sem correspondência remota conserva o comportamento anterior para não descartar registros antigos possivelmente não sincronizados; exclusões feitas noutro dispositivo requerem revisão específica antes de uso multiusuário.
- Migração não foi executada em nenhum banco. Não há garantia de que a restrição documentada seja a aplicada em produção.
