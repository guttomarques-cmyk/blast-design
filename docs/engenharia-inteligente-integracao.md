# Auditoria e integração da Engenharia Inteligente

A estrutura existente já contém modos Simplificado/Avançado, Embocamento/Bancada em Operação, catálogo e perfis com revisões, verificações documentais, indicadores de custo e geometria descritiva, comparação econômica declarada, fontes operacionais, relatório e memória técnica. Não foi criado outro módulo nem habilitado dimensionamento operacional.

## Alterações nesta etapa
- Projeto ativo: histórico de engenharia filtrado e novos registros salvos com o identificador do projeto.
- Comparação documental de até três análises salvas no modo Bancada em Operação, identificadas pela referência de malha/croqui declarada, sem classificação ou recomendação. Custos individuais em R$/t só quando todas as categorias são explícitas, massa é positiva e existe uma premissa econômica; não implica comparabilidade de períodos ou custos reais confirmados.
- Evidência fotográfica selecionável de registros de fragmentação do projeto ativo; percentis P20/P50/P80/P90 em cm por área projetada aparente e por foto, sem misturar com D10/D50/D80 mássicos nem inventar dados faltantes. Exibe identificação, data, contagem e versão.
- Os vínculos escolhidos são incluídos como snapshots compactos no registro e no relatório existente.
- Correção da chave interna de seleção de Bancadas; seleção de fontes preservada na troca de modo, correção de seleção vazia do histórico e tratamento de erros numéricos na prévia.
- Nenhuma mudança de esquema no Supabase, de autenticação, de interface dos outros módulos ou de configuração Cloudflare.

## Testes de aceitação manual (pendentes)
1. Em um projeto de teste, salvar análises de bancada com identificadores distintos e retornar à Engenharia Inteligente; selecionar até três registros e conferir as bases.
2. Vincular uma análise de fragmentação já gravada com duas fotos; conferir os resultados independentes e o registro no relatório.
3. Trocar modos e limpar formulário; conferir vínculos e ausência de mistura entre projetos.
4. Salvar relatório e reabrir histórico; verificar persistência e impressão PDF em desktop e celular.
5. Confirmar que custos sem categoria preenchida aparecem como indisponíveis e que nenhuma recomendação operacional é gerada.

Registros legados sem identificador de projeto não entram nas novas comparações ou evidências até serem associados por fluxo autorizado. O relatório existente continua sendo preliminar. A análise fotográfica não comprova peneiramento nem validação técnica. Não há publicação em produção nesta etapa.
