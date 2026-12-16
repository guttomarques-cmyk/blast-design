# Fundação multiempresa — BLAST DESIGN

## Objetivo desta etapa
Preparar a base para várias pedreiras e mineradoras na mesma plataforma, com organizações isoladas e usuários vinculados por função.

## Modelo adicionado
- `bd_organizations`: cadastro da organização.
- `bd_organization_members`: associação usuário/organização e função.
- `bd_operational_records.organization_id`: vínculo opcional dos registros operacionais com uma organização.
- Funções SQL de verificação de associação e administração.
- Ao criar uma organização, o criador recebe automaticamente a função `owner`.
- A tela Empresas permite cadastrar organizações e consultar os vínculos existentes.
- O seletor na barra superior alterna entre o espaço pessoal e uma organização ativa.
- Os registros operacionais são consultados e gravados no espaço selecionado; a fila offline preserva o identificador da organização.
- Os caches locais dos módulos são separados por usuário e organização. Os caches pessoais anteriores são preservados e migrados sem copiar dados pessoais para uma organização.
- O Croqui também separa seus arquivos locais por organização. A sincronização documental do Croqui ainda permanece vinculada ao usuário responsável, não sendo compartilhada entre membros nesta etapa.
- A migração `20261217_organization_invitations.sql` adiciona convites com token aleatório, validade de sete dias e validação do e-mail da conta autenticada.

## Compatibilidade
- Registros antigos permanecem com `organization_id = NULL` e continuam sob as políticas atuais baseadas em `owner_id`.
- Nenhum registro é movido, apagado ou compartilhado automaticamente.
- As políticas RLS existentes são mantidas; esta etapa acrescenta políticas para a nova estrutura e para registros explicitamente vinculados a uma organização.
- O Portal do Cliente não é alterado.
- O fluxo de convite ainda não possui tela de emissão/aceite nem envio automático de e-mail.
- A entrada de colaboradores com perfil não administrativo ainda precisa ser habilitada no controle de acesso.
- Não há cobrança/assinatura nesta etapa.

## Funções iniciais
`owner`, `admin`, `engineer`, `supervisor`, `technician`, `viewer`.

## Estado
As migrações estão versionadas para revisão e teste. Não foram executadas no Supabase de produção. A interface inicial e a seleção do espaço de trabalho já estão no código; a compilação do aplicativo foi aprovada. O compartilhamento só ficará operacional após a aplicação controlada das migrações e os testes de segurança e isolamento.

## Próximas entregas da implementação
1. Concluir a tela de convite, aceite e gestão de membros.
2. Liberar o acesso de colaboradores conforme vínculo e função, mantendo o Portal do Cliente separado.
3. Completar a associação dos documentos do Croqui e demais dados auxiliares à organização.
4. Implementar permissões por função nos módulos e nas ações.
5. Testar isolamento entre duas organizações, sincronização offline e compatibilidade com contas antigas.
