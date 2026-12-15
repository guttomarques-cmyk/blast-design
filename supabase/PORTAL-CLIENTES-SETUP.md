# Portal do Cliente — BLAST DESIGN

Esta etapa prepara a estrutura de banco de dados para empresas, perfis, projetos publicados, atribuição individual de projetos, permissões de visualização/download e arquivos privados.

## Ativação necessária
1. Criar um projeto Supabase.
2. Executar supabase/portal-clientes.sql no SQL Editor.
3. Configurar VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY nas variáveis de ambiente de build do Cloudflare.
4. Nunca expor a chave service_role no navegador.
5. Criar o primeiro usuário pelo Supabase Auth e promover o perfil a admin conforme comentário no final do SQL.
6. Criar a empresa COPLAN, convidar usuários pelo fluxo seguro do Supabase Auth, associar os perfis à empresa e atribuir somente os projetos autorizados.
7. Testar com duas contas cliente distintas antes de liberar o portal.

## Modelo de acesso
- Administrador: gerencia empresas, usuários, projetos, publicação e permissões.
- Cliente: leitura somente dos projetos atribuídos; downloads dependem das permissões do projeto e do arquivo.
- A separação é aplicada por RLS no banco, não apenas por filtros de interface.

## Limitação atual
A aplicação ainda salva os módulos operacionais em localStorage e não está conectada a este banco. Os projetos existentes não ficam disponíveis online automaticamente. A próxima etapa é integrar autenticação e interface do portal, migrar os projetos selecionados para bd_portal_projects.payload e gerar links assinados temporários para arquivos privados. Não armazenar senhas em tabelas próprias.