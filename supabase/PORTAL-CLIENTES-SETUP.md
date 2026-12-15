# Portal do Cliente — BLAST DESIGN

## O que já está no aplicativo
- Entrada "Portal do Cliente" na barra superior.
- Login por Supabase Auth.
- Área administrativa para cadastrar empresas, vincular usuários, publicar projetos, atribuir permissões e enviar PDFs/imagens.
- Área do cliente para consultar projetos publicados e arquivos liberados.
- A separação entre empresas é aplicada pelas políticas RLS do banco.

## Ativação inicial obrigatória
1. No Supabase, abra Authentication → Users → Add user e crie seu usuário administrador com seu e-mail e uma senha forte.
2. Copie o UUID desse usuário.
3. No SQL Editor, execute o comando abaixo, substituindo o UUID e o nome:
   `insert into public.bd_profiles(user_id,full_name,role,company_id,active) values ('UUID_DO_ADMIN','Administrador BLAST DESIGN','admin',null,true);`
4. Execute também o arquivo `supabase/portal-clientes-seguranca.sql` no SQL Editor. Ele corrige a política de leitura dos arquivos para exigir autorização explícita de download.
5. Abra o aplicativo, clique em Portal do Cliente e entre com o usuário administrador criado no passo 1.
6. Cadastre a empresa (ex.: COPLAN).
7. Para cada cliente, crie o usuário em Authentication → Users, copie o UUID e use o formulário "Vincular usuário cliente" no portal.
8. Cadastre os projetos, atribua acesso ao usuário e publique somente quando estiver revisado.

## Como cadastrar clientes
Por segurança, a criação de contas de autenticação não é feita pelo navegador do aplicativo. O administrador cria o usuário em Supabase Authentication → Users e depois vincula o UUID à empresa no Portal do Cliente. Nunca peça ou armazene a senha do cliente no BLAST DESIGN.

## Limitações importantes desta primeira integração
- Os cadastros antigos dos módulos operacionais continuam no armazenamento local do aparelho. Eles não são sincronizados nem publicados automaticamente.
- O formulário de projeto do portal permite cadastrar título, descrição e um resumo técnico; ainda não importa automaticamente um projeto completo, croqui 2D/3D ou relatórios dos módulos antigos.
- Os arquivos enviados ficam no bucket privado. O link temporário só é emitido para usuários com projeto publicado e permissões de visualização/download.
- A política de arquivos exige projeto com downloads habilitados, usuário atribuído com can_download e arquivo marcado como downloadable.
- Antes de uso real, testar com duas contas de empresas diferentes e confirmar que uma não consegue consultar os projetos da outra.

## Segurança
- A chave publishable pode estar no frontend; nunca exponha Secret key ou service_role.
- Não armazene senhas em tabelas próprias.
- RLS deve permanecer habilitado nas tabelas do portal e o bucket bd-client-files deve permanecer privado.

## Convites temporários de demonstração
1. No Supabase → SQL Editor, execute `supabase/demo-invitations.sql` uma única vez.
2. Entre no BLAST DESIGN com o usuário administrador do Portal do Cliente.
3. Na barra superior, use **Convites demo** e escolha 10, 15 ou 30 minutos.
4. Copie o link ou envie diretamente pelo WhatsApp.
5. O cronômetro começa no primeiro acesso. O painel permite consultar e cancelar convites.

O convite é validado no Supabase e o prazo de expiração é registrado no banco. Durante a demonstração, os dados locais do navegador são isolados e restaurados ao encerrar/fechar a sessão; os dados criados durante a demonstração são descartados. O ambiente de demonstração não abre o Portal do Cliente. Não compartilhe links de demonstração em canais públicos.

A migração cria somente a tabela `bd_demo_invites` e funções RPC próprias do recurso. Ela não altera as tabelas nem as políticas RLS existentes do Portal do Cliente.
