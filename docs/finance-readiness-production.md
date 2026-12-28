# Diagnóstico financeiro administrativo, produção
Em 28/12/2026 o Pages oficial ainda tinha ASAAS_API_URL apontando para o Sandbox. Os segredos de homologação não foram modificados.
Esta alteração adiciona apenas uma consulta de saúde autenticada e restrita ao host brasileiro oficial, sem checkout, pagamento, criação de assinatura, processamento de webhook ou direitos de acesso.
A credencial dedicada BD_ASAAS_PRODUCTION_READ_KEY deve ser criada na conta Asaas real com apenas SUBSCRIPTION:READ e guardada como Secret no ambiente Production do Pages; nunca em código, chat, logs ou Preview. Não reutilizar credencial Sandbox, não alterar as variáveis de homologação.
Acessar /diagnostico-financeiro após entrar como administrador e selecionar Verificar conexão. O resultado positivo comprova somente uma consulta autenticada ao Asaas de produção. A ausência da credencial, ambiente incorreto, falha de autorização e erros do provedor falham de modo fechado. Nenhum dado de clientes é devolvido.
Referências oficiais: https://docs.asaas.com/docs/chaves-de-api e https://docs.asaas.com/reference/listar-assinaturas.
