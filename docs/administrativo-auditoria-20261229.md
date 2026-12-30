# Correções administrativas — integração em 29/12/2026
Integra o patch administrativo do pacote de auditoria de 29/12, que se aplicou sem conflitos na main 8ede11b. Mantém dados reais e ambiente oficial intactos quanto a permissões, credenciais e preços.
- Paridade do roteamento Worker com as funções Pages: handlers comerciais existentes continuam somente leitura e rotas comerciais desconhecidas falham com JSON 404. A configuração no repositório direciona a API ao Worker, não altera implantações ativas do Worker.
- Dados e respostas financeiras são descartados ao trocar de usuário, sair/suspender a página; não se modifica nem se paga assinatura.
- Layout administrativo responsivo com identificação e botões longos; atualização fixada do fflate 0.8.2 para 0.8.4 (GHSA-px8p-9vwx-vf98, CVE-2026-45820). CI ganha auditoria de dependência com severidade moderada ou superior.
- Revalidação local: 23 testes específicos de sessão, faturamento, diagnóstico e roteamento aprovados. O CI integral deve aprovar antes de integrar.
- Cabe ao ambiente oficial realizar diagnóstico de leitura após a publicação. Sem cobrança real, migração de banco ou alteração de credenciais.
