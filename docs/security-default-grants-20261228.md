# Reforço de permissões padrão e proteção HTTP
28/12/2026. Migração registrada em deployments e aplicada ao banco oficial.
- Revogadas concessões anônimas desnecessárias em 17 tabelas; nenhuma possuía política permissiva para anon/PUBLIC. Revogadas nove concessões de gravação de authenticated já bloqueadas pelas políticas existentes. RLS e dados preservados.
- Novos objetos de postgres no schema public não recebem permissões de clientes implicitamente; funções novas deixam de receber EXECUTE de PUBLIC por padrão global. Novas migrações devem declarar GRANTs conforme seu contrato. Defaults de service_role e objetos de outros proprietários/infraestrutura gerenciada não alterados.
- Validação transacional antes e após implantação: todas as tabelas públicas sem privilégios anon, direitos autenticados necessários preservados, convite inválido rejeitado, admin autorizado. Criação de tabela, sequência e função de prova confirmou defaults fechados; objetos foram revertidos.
- Cabeçalhos de proteção de assets estáticos Cloudflare Pages/Workers: no-referrer, nosniff, SAMEORIGIN e CSP frame-ancestors/base-uri. Incorporação de outras origens passa a ser proibida; iframe de mesma origem é mantido. As respostas dinâmicas das APIs não recebem esses cabeçalhos via _headers.
- Arquivos _headers e _redirects são metadados Cloudflare e não devem ser solicitados pelo precache PWA. Hash de versão ainda inclui os metadados. Teste isolado valida o inventário.
- Advisor Supabase: 1 alerta restante (proteção nativa contra senhas vazadas no plano Free). Sem contratação de plano, alterações técnicas ou dados persistentes.
- Testes SQL não substituem teste E2E com usuários reais; confirmação HTTP dos cabeçalhos requer implantação e consulta do ambiente publicado.
