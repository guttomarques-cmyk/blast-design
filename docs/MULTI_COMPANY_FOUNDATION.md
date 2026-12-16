# Fundação multiempresa — BLAST DESIGN

## Objetivo desta etapa
Preparar a base para várias pedreiras e mineradoras na mesma plataforma, com organizações isoladas e usuários vinculados por função.

## Modelo adicionado
- `bd_organizations`: cadastro da organização.
- `bd_organization_members`: associação usuário/organização e função.
- `bd_operational_records.organization_id`: vínculo opcional dos registros operacionais com uma organização.
- Funções SQL de verificação de associação e administração.
- Ao criar uma organização, o criador recebe automaticamente a função `owner`.

## Compatibilidade
- Registros antigos permanecem com `organization_id = NULL` e continuam sob as políticas atuais baseadas em `owner_id`.
- Nenhum registro é movido, apagado ou compartilhado automaticamente.
- As políticas RLS existentes são mantidas; esta etapa acrescenta políticas para a nova estrutura e para registros explicitamente vinculados a uma organização.
- O Portal do Cliente não é alterado.
- A migração não cria convites por e-mail nem cobrança/assinatura; esses fluxos serão etapas posteriores.

## Funções iniciais
`owner`, `admin`, `engineer`, `supervisor`, `technician`, `viewer`.

## Estado
Esta migração está versionada para revisão e teste. Não foi executada no Supabase de produção. Antes de ativar o compartilhamento no aplicativo, será necessário testar a migração em ambiente controlado e implementar a seleção da organização e o fluxo seguro de convite/ativação de membros.

## Próximas entregas da implementação
1. Tela para criar e selecionar a organização ativa.
2. Associação de registros operacionais à organização selecionada.
3. Convite/ativação de colaboradores por fluxo autenticado, sem inserir UUIDs manualmente.
4. Permissões por função nos módulos e nas ações.
5. Testes de isolamento entre duas organizações e de compatibilidade com contas antigas.
