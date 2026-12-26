# BLAST DESIGN — Asaas Sandbox: fase 1

Esta fase adiciona a página de simulação de planos e diagnóstico autenticado de conexão de leitura. Não cria conta, cobrança, assinatura, webhook, permissões ou acesso aos módulos. Não publica em produção. Os preços e limites são propostas de lançamento.

## Teste na prévia
1. Usar a implantação de prévia do projeto Cloudflare Pages (ou do Worker, se for o ambiente da prévia). Confirmar que o próprio ambiente contém `ASAAS_API_KEY` (segredo da conta Sandbox) e `ASAAS_API_URL=https://api-sandbox.asaas.com/v3` (texto). Não copiar a chave para o repositório. A configuração de Production não é automaticamente a de Preview. Uma nova implantação da prévia pode ser necessária após salvar os segredos.
2. Acessar `/planos`. Testar as simulações mensal/anual em tela pequena e desktop.
3. Entrar no aplicativo com a conta de administração já existente; abrir **Planos e assinaturas** no menu (rota `/planos`) e selecionar **Testar conexão de homologação**.
4. O servidor valida a sessão e o perfil administrativo ativo via Supabase e realiza GET na listagem de assinaturas do Sandbox, com limite de uma entrada. A resposta do provedor é descartada e retorna apenas resultado do diagnóstico. O teste exige permissão de leitura de assinaturas. Requisições sem autorização, URLs alternativas, produção e redirecionamentos ficam bloqueados.
5. Uma conexão confirmada prova somente a leitura autenticada; não comprova recebimento de pagamentos ou renovação.

## Registro da configuração de homologação — 24/12/2026
- O Pages `blast-design-br` tem configurações independentes de Production e Preview; existe também um Worker com o mesmo nome. Não confundir os recursos.
- O painel do proprietário mostrou o segredo criptografado e a URL Sandbox no ambiente Preview após o cadastro. Uma nova publicação da branch `feature/comercial-asaas-sandbox` é necessária para carregar as variáveis. A autenticação com o Asaas ainda deve ser confirmada no diagnóstico, sem exibir credenciais.
- Manter `main` e o Worker de produção sem alterações durante esta validação.

## Barreiras antes da próxima fase
- Não conceder perfis de administrador a assinantes. O perfil atual de cliente do Portal é uma função distinta de um operador de empresa.
- Os registros operacionais usam `owner_id` e o Portal usa `company_id`. Não habilitar contratação até modelar locatários e membros, migrar explicitamente a titularidade, revisar RLS, arquivos, dados locais, filas offline, APIs técnicas e limites por plano; executar testes adversariais entre empresas e entre papéis.
- Usar checkout hospedado no Sandbox; não receber cartões no BLAST DESIGN. Persistir tentativas e referências próprias; preços calculados no servidor. Verificar assinatura pelos IDs vinculados ao locatário, conciliar valor e situação direto com o provedor; idempotência e tratamento de eventos fora de ordem, reembolsos e inadimplência.
- Autenticar webhooks com segredo separado; nunca liberar acesso apenas com a resposta do navegador, com criação de assinatura ou com evento não verificado.
- Definir regras de cancelamento, retenção/exportação, suporte, limites de IA e processo de teste de 50 usuários; revisar requisitos de cobrança da Google Play separadamente.
- Só habilitar checkout real depois de testes reais no Sandbox, políticas e validação de isolamento. A configuração existente nunca permite conexão de produção pelo diagnóstico.
 
Referências: https://docs.asaas.com/docs/authentication-2 e https://docs.asaas.com/reference/listar-assinaturas.

## Fase 2 — checkout recorrente restrito (Sandbox)
- Disponível apenas para administradores ativos na origem exata da prévia brasileira. A contratação pública, a produção e qualquer concessão de acesso permanecem bloqueadas. Não envia dados pessoais ou cartão; o pagamento de teste é hospedado pelo Asaas.
- Preços definidos no servidor, assinatura mensal/anual por cartão de teste, reserva antes da chamada e somente uma tentativa aberta por administrador. Se a resposta for incerta, não há repetição automática. O registro de teste pertence ao usuário autenticado por RLS, possui prova HMAC derivada e não é fonte de autorização. A chave do Asaas nunca sai do servidor.
- Aplicar `supabase/commercial-sandbox-checkouts.sql` apenas ao projeto brasileiro. A tabela é aditiva e não modifica o Portal, os registros, perfis ou permissões existentes. Não armazena dados de cartão nem dados do pagador. O teste SQL verificou RLS, bloqueio de outro proprietário, duplicata, valor adulterado e rollback. O teste com uma segunda identidade não substitui auditoria multiempresa com múltiplos assinantes reais.
- O retorno do checkout nunca confirma pagamento. A conciliação manual consulta cobranças da tentativa assinada diretamente no Sandbox e verifica vínculo ao checkout, recorrência, valor e status. A observação não autoriza nada e não substitui webhooks autenticados, processamento idempotente, reembolso, renovação e migração de locatários.
- A etapa futura exige papéis separados de administrador, assinante e membro de empresa; políticas por locatário, limites, histórico de pagamento confiável e regras de ativação revogáveis testadas entre empresas. Não liberar contratação pública antes dessas validações.

### Resultado parcial da homologação
- Consulta autenticada de leitura bem-sucedida. As duas primeiras tentativas reais de criar checkout receberam rejeição HTTP 400; nenhum link ou pagamento confirmado. A resposta é classificada em categorias pré-definidas, sem expor conteúdo arbitrário do provedor.
- A recorrência de teste tem primeiro vencimento no dia seguinte e horizonte de 400 dias, incluindo renovação anual. São condições temporárias de teste, não condições comerciais finais.

### Ajuste ao schema OpenAPI do checkout
- O contrato publicado em https://docs.asaas.com/reference/criar-novo-checkout.md limita o nome do item a 30 caracteres, exige `imageBase64` e define datas de recorrência como `date` (AAAA-MM-DD). O checkout usa o ícone público do BLAST DESIGN (PNG em Base64), nome curto e datas de calendário no fuso de São Paulo. Teste de contrato cobre os seis combos plano/período; 208 testes passaram localmente.


### Ajuste de codificação da imagem
- A tentativa após a adequação ao schema avançou até a rejeição da imagem (HTTP 400, ação inválida). Experimentar o formato Data URI PNG (`data:image/png;base64,`) e classificar erros somente por rótulos fixos de codificação, tipo, dimensões e tamanho, sem repassar texto do provedor. Testes locais: 209 aprovados. A confirmação depende do próximo teste real.


### Correção do arquivo de imagem
- O segundo teste de imagem, em Data URI PNG, foi recusado com HTTP 400. A inspeção local com decodificador de imagens identificou erro CRC PLTE nos PNG originais de 192 e 512 pixels. O item agora usa um JPEG baseline sRGB 512×512 (16.282 bytes), renderizado do SVG original e validado por dois decodificadores. A codificação é Base64 puro conforme o contrato, com diagnóstico sanitizado por vocabulário fixo. 209 testes locais aprovados. Os arquivos de instalação existentes não foram alterados.

- O JPEG puro recebeu recusa explícita de extensão não suportada. Enviado o mesmo JPEG validado com MIME `data:image/jpeg;base64,` sem modificar o valor, o ciclo ou as condições de homologação. 209 testes locais aprovados.

- Mesmo com MIME explícito o JPEG sofreu recusa de extensão. Testar um PNG RGB verdadeiro de 512×512, renderizado do SVG original e decodificado com sucesso. Apenas se a API retornar HTTP 400, erro único `invalid_action` e extensão não suportada, experimentar uma vez o campo de imagem vazio, pois o guia oficial não lista imagem como obrigatória. A mesma referência e reserva são mantidas; não há repetição automática após resposta incerta. 210 testes locais aprovados.


### Resposta de criação recebida, URL ainda não confirmada
- O teste com PNG íntegro e alternativa limitada sem imagem deixou de retornar rejeição HTTP: o servidor recebeu resposta HTTP de sucesso, mas a validação anterior não conseguiu reconhecer o link. O registro permanece `unknown`, bloqueando novas criações por 65 minutos. Não foi possível recuperar o ID do retorno anterior, que não foi persistido, nem confirmar pagamento. Não alterar manualmente o registro para permitir uma nova tentativa antes da expiração.
- O guia oficial https://docs.asaas.com/docs/checkout-link-and-customer-redirection documenta resposta com apenas o ID e construção do link. A próxima versão aceita somente UUID válido retornado do endpoint Sandbox, gera URL canônica de Sandbox quando o link está ausente ou é uma URL canônica Asaas do mesmo ID, e rejeita domínios desconhecidos, estados inesperados ou referência incompatível. Nenhum acesso é liberado. 212 testes locais aprovados, compilação concluída. Ainda exige teste E2E após a tentativa anterior expirar.

### Novo teste autenticado e correção do contrato de URL — 25/12/2026
- A leitura autenticada foi confirmada na prévia brasileira. A criação de checkout respondeu novamente com ID válido, estado e referência aceitos, mas o formato do link não foi reconhecido. Nenhum pagamento foi confirmado. A tentativa ficou bloqueada conforme a reserva de 65 minutos.
- O guia oficial documenta a construção da URL usando o ID da criação. O servidor agora usa exclusivamente o ID válido da resposta do endpoint Sandbox autenticado para formar a URL fixa quando o link fornecido não é reconhecido. Nenhuma parte de uma URL não reconhecida é retornada ou persistida. Referência e estado continuam validados. Teste de regressão assegura destino fixo, ausência de acesso concedido e ausência de nova criação em repetição.
- O teste ao vivo do link e a conciliação continuaram pendentes; aguardar expiração da tentativa anterior. Não mesclar esta PR nem liberar checkout público antes da aprovação técnica.


### Separação do laboratório após PR #63
- A página pública `/planos` continua idêntica à versão informativa aprovada, sem checkout, sessão ou chamadas de API.
- O laboratório `/homologacao-comercial` tem entrada independente no build, incluída somente na branch de correção `fix/comercial-homologacao-isolada` via CF_PAGES_BRANCH ou build isolado explícito BD_BUILD_SANDBOX_LAB=1. A entrada não importa o cliente Supabase fora da origem fixa, e ambas as APIs negam outras origens antes de consultar sessão ou provedor.
- A branch de correção não altera dados, reservas, segredos ou o ambiente atualmente publicado. Os callbacks novos apontam para o laboratório; os históricos e tentativas anteriores não são reescritos. Não realizar nova tentativa automaticamente. Checkout pago real no Sandbox, isolamento multiempresa e autorização de papéis ainda exigem homologação.

- Pendência de segurança: o grant SQL existente permite ao próprio administrador atualizar o estado de sua linha diretamente. A prova impede uma conciliação forjada, mas não torna imutável a reserva contra alterações pelo proprietário. Antes de ampliar papéis ou cobrar de verdade, mover transições do ledger para operações exclusivamente autorizadas no servidor e testar tentativas adversariais. Não executar alterações manuais de reserva ou migração nesta etapa.

### Endurecimento das reservas (correção preparada, não aplicada)
- Auditoria somente leitura no catálogo do banco confirmou RLS e índice único ativos, porém `authenticated` ainda tem INSERT e UPDATE diretos. A correção proposta em `supabase/commercial-sandbox-ledger-hardening.sql` revoga essas permissões e as políticas de escrita direta, preserva leitura própria, dados, índice e reservas existentes. O bloco transacional aborta se sobreviverem permissões efetivas de escrita ou se faltar isolamento.
- A API exige um novo segredo Supabase `BD_SANDBOX_LEDGER_SECRET` (chave `sb_secret_...`) exclusivamente na prévia autorizada, nunca em produção ou no cliente. A chave tem privilégio elevado; deve ser dedicada, armazenada como segredo e rotacionável. A API continua verificando a sessão/administrador antes de escrever, restringe UPDATE ao proprietário e tentativa, usa o JWT do usuário para leitura sob RLS, e falha antes de chamar Asaas quando a escrita protegida não está disponível. Não enviar a chave ao Asaas.
- Ordem coordenada: validar SQL em banco isolado com usuários sintéticos, configurar somente a prévia autorizada e validar os grants, publicar a correção na prévia, aplicar a migração somente após aprovação técnica da operação, confirmar o bloqueio de escrita direta e repetir testes negativos; não alterar ou encerrar manualmente nenhuma tentativa. A versão anterior deixará de criar novas tentativas após a revogação, até a nova API estar configurada. Não mesclar esta PR em produção.
- A confirmação positiva do pagamento no Sandbox e o isolamento integral de empresas continuam pendentes. Não foi realizado novo checkout.

### Prévia de correção e diagnóstico
- Host exclusivo: https://fix-comercial-homologacao-is.blast-design-br.pages.dev/homologacao-comercial. Produção e outras origens continuam bloqueadas.
- A criação de tentativas fica desabilitada por padrão, inclusive com o segredo presente. A variável `BD_SANDBOX_CHECKOUT_ENABLED=1` só pode ser configurada na prévia após validação técnica e confirmação dos grants. O diagnóstico e o histórico não exigem essa variável. A indicação da presença do segredo não confirma sua validade nem a migração.

### Diagnóstico ao vivo (25/12/2026)
- A interface administrativa exibiu conexão autenticada Asaas Sandbox confirmada, histórico de tentativas disponível e nenhuma cobrança recorrente paga confirmada. A consulta anterior não reconheceu o segredo do ledger; após ajuste manual da configuração Cloudflare, esta revisão dispara nova prévia. Presença e validade do segredo ainda precisam ser verificadas. Criação permanece desabilitada, e não houve migração nem merge.

### Reconciliação somente leitura de tentativas anteriores
- A expiração local encerra a reserva e desabilita o link; não comprova a ausência de uma cobrança histórica. A consulta autenticada agora aceita registros `ready` ou `expired` do próprio administrador somente quando o ID, a URL Sandbox e a prova HMAC são válidos. O botão de consulta só aparece para registros verificáveis.
- A operação consulta exclusivamente `GET /v3/payments?checkoutSession=...` com o ID persistido e assinado. Não reabre, escreve, cancela, cobra ou cria outra tentativa. Respostas incompletas, cobranças múltiplas, valor incorreto ou estados não pagos não confirmam pagamento. A resposta nunca concede acesso ou retorna dados pessoais.
- Nenhuma confirmação financeira de ontem deve ser presumida: a nova consulta recupera a evidência do provedor, sem pedir que o usuário repita o checkout. Testes automatizados usam dados sintéticos; pagamento real simulado, webhooks e isolamento integral continuam exigindo verificação ao vivo antes da produção.
