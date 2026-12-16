# Fundação multiempresa — BLAST DESIGN

## Objetivo desta etapa
Preparar a base para várias pedreiras e mineradoras na mesma plataforma, com organizações isoladas e usuários vinculados por função.

## Modelo adicionado
- `bd_organizations`: cadastro da organização.
- `bd_organization_members`: associação usuário/organização e função.
- `bd_operational_records.organization_id`: vínculo opcional dos registros operacionais com uma organização.
- Funções SQL de verificação de associação e administração.
- Ao criar uma organização, o criador recebe automaticamente a função `owner`.
- A tela Empresas permite cadastrar organizações, consultar vínculos e visualizar a equipe.
- Proprietários e administradores podem gerar links individuais de convite com função e validade; o colaborador entra ou cria conta e só aceita o convite se estiver autenticado com o e-mail destinatário e confirmado.
- O seletor na barra superior alterna entre o espaço pessoal e uma organização ativa.
- Os registros operacionais são consultados e gravados no espaço selecionado; a fila offline preserva o identificador da organização.
- Os caches locais dos módulos são separados por usuário e organização. Os caches pessoais anteriores são preservados e migrados sem copiar dados pessoais para uma organização.
- O Croqui também separa seus arquivos locais por organização. A sincronização documental do Croqui ainda permanece vinculada ao usuário responsável, não sendo compartilhada entre membros nesta etapa.
- A migração `20261217_organization_invitations.sql` adiciona convites com token aleatório, validade de sete dias e validação do e-mail da conta autenticada.

## Compatibilidade
- Registros antigos permanecem com `organization_id = NULL` e continuam sob as políticas atuais baseadas em `owner_id`.
- Nenhum registro é movido, apagado ou compartilhado automaticamente.
- As políticas RLS existentes são mantidas; políticas restritivas adicionais exigem associação válida à organização para ler, inserir, alterar ou excluir registros com `organization_id`, evitando que políticas antigas baseadas somente em `owner_id` atravessem o isolamento.
- O Portal do Cliente não é alterado.
- O link de convite é gerado no aplicativo e deve ser compartilhado manualmente; envio automático por e-mail ainda não foi configurado.
- A autenticação permite o acesso de usuários com vínculo ativo. A função `viewer` já recebe telas em modo de consulta, sem formulários de gravação, exclusão ou edição do Croqui; as permissões mais granulares para engenheiros, supervisores e técnicos ainda serão refinadas.
- Não há cobrança/assinatura nesta etapa.

## Funções iniciais
`owner`, `admin`, `engineer`, `supervisor`, `technician`, `viewer`.

## Estado
As migrações estão versionadas para revisão e teste. Não foram executadas no Supabase de produção. A interface inicial e a seleção do espaço de trabalho já estão no código; a compilação do aplicativo foi aprovada. O compartilhamento só ficará operacional após a aplicação controlada das migrações e os testes de segurança e isolamento.

## Próximas entregas da implementação
1. Implementar permissões por função nos módulos e nas ações, incluindo modo de consulta.
2. Completar o compartilhamento dos documentos do Croqui entre membros da mesma organização.
3. Implementar revogação de convites e remoção/desativação de membros com trilha de auditoria.
4. Testar isolamento entre duas organizações, sincronização offline e compatibilidade com contas antigas.


## Gestão de equipe

A migração `20261218_organization_team_management.sql` adiciona operações protegidas no banco para cancelar convites pendentes e desativar membros. O proprietário não pode ser removido; administradores não podem remover outros administradores; a própria conta não pode se remover pela tela. A interface mostra ações apenas a quem tem permissão e atualiza a lista após a operação. A migração precisa ser aplicada após as migrações anteriores de multiempresa e convites.


## Migrações complementares de equipe e segurança

Aplicar, em ordem, após a fundação multiempresa e a migração de convites:

1. `20261218_organization_team_management.sql`: RPCs para revogar convites pendentes e desativar colaboradores, protegendo o proprietário e outros administradores.
2. `20261219_harden_organization_privileges.sql`: remove gravação direta em tabelas de membros, organizações e convites; as alterações passam pelas funções protegidas.
3. `20261220_organization_audit_log.sql`: registra criação, aceite e revogação de convites, entrada/desativação de membros e mudanças de função; administradores podem consultar as atividades recentes na tela Empresas.

Essas migrações ainda não foram aplicadas no banco de produção. A trilha registra eventos de equipe e convites, não alterações de dados operacionais dos módulos.
