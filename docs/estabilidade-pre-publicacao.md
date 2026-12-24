# Estabilidade pré-publicação — fase 1

- O build gera um inventário de arquivos estáticos e um cache identificado pelo conteúdo do build. O service worker instalado não mistura versões e só elimina caches anteriores do BLAST DESIGN. Não intercepta APIs, consultas, autenticação nem caminhos desconhecidos.
- A migração local considera somente chaves com prefixo `blast-design-`. Não move chaves de sessão Supabase, não restaura tokens antigos e preserva cópias divergentes. Usuários cuja sessão já foi removida por versão anterior podem precisar entrar novamente; os registros existentes não são apagados.
- Build reproduzível com package-lock e npm ci; CI também no main, Node 24.
- Validação local: testes automatizados existentes, testes de regressão de cache/migração, compilação.
- Antes de implantação: confirmar acesso em aparelho novo, atualização de aparelho existente, primeira instalação e uso offline, retorno de conexão e ausência de perda de registros; verificar preview do Cloudflare. Nenhuma migração SQL ou alteração de parâmetros técnicos nesta fase.
