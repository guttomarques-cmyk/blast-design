# Estabilidade do Portal e do PWA — 29/12/2026
Correção reaplicada à main 00050fb a partir da auditoria anterior #85, sem reverter a marca BLAST 360 ou os módulos posteriores.
- Portal: bloqueio de envio duplo por controle; respostas atrasadas deixam de modificar a tela após troca de sessão, saída ou nova consulta no painel de permissões. Mensagens pertencem ao contêiner corrente. Uma falha de saída deixa os dados fora da tela e exibe ação de recuperação.
- PWA: rota canônica /fragmentacao e endereço legado /fragmentacao.html passam a funcionar offline; API, origem externa, autorização, query strings e POST continuam fora do cache.
- Nenhuma alteração de banco, dados de campo, preços, segredos ou disponibilidade financeira. O backend continua responsável pela autorização.
- A recuperação de um upload cujo registro não pôde ser confirmado continua manual; a interface não dispara segunda gravação automática.
- Testes de unidade novos incluem troca de tela, envio concorrente, alternância de painel, exclusões de cache e rota canônica. CI deve validar a versão integral antes de publicação.
