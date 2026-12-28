# Biblioteca de Normas e Legislação

Revisão editorial: 28/12/2026. Catálogo público, sem dados de projetos, credenciais ou cobrança.

- NRs: índice oficial do MTE e páginas específicas verificadas. NR-02 e NR-27 são históricas/revogadas. [Índice MTE](https://www.gov.br/trabalho-e-emprego/pt-br/acesso-a-informacao/participacao-social/conselhos-e-orgaos-colegiados/comissao-tripartite-partitaria-permanente/normas-regulamentadora/normas-regulamentadoras-vigentes).
- NRM: índice da Portaria DNPM 237/2001 na ANMlegis; os 22 títulos são entradas de referência, não afirmação de vigência integral. A Resolução ANM 68/2021, alterada pela 104/2022, revoga os itens NRM 20.4 e 20.5.
- COLOG 147: ato de 21/11/2019, publicado em 22/11/2019. A [legislação oficial do Siscomex/DFPC](https://www.gov.br/siscomex/pt-br/legislacao/dfpc) lista o ato. A [Consulta Pública 08/2026](https://brasilparticipativo.presidencia.gov.br/processes/consulta-147-compl?locale=pt-BR) propõe revisão; a minuta não equivale a revogação. Não foi localizada revogação definitiva nas fontes consultadas. Confirmar DOU/DFPC antes de aplicar.
- ABNT: referência bibliográfica e catálogo oficial, sem hospedagem, extração ou importação de PDFs protegidos. Referências verificadas no catálogo, na [certificação ABNT](https://abnt.org.br/certificacao/sistema/) e em publicações governamentais.

## Offline e limites
O Vite gera biblioteca.html e o inventário estático existente do service worker inclui os assets. O catálogo funciona após a instalação do cache da versão. Favoritos são locais ao navegador, não associados a projeto ou conta. PDFs públicos são obtidos pelo usuário na fonte oficial e importados individualmente, armazenados no IndexedDB independente, com limite de 20 MB por arquivo, validação superficial de assinatura PDF e tratamento de erro. O app não verifica conteúdo, edição ou autenticidade e não redistribui os PDFs. Limpar os dados do navegador remove favoritos e cópias locais. Nenhum documento remoto é automaticamente copiado. O ambiente comercial permanece online-only para seus dados privados; apenas esta página pública de referência funciona offline. Nenhum banco ou política de acesso foi alterado.

## Manutenção
Atualizar REVIEW_DATE e a data visível na página a cada conferência editorial. Verificar fontes, alterações, revogações e prazos; não aplicar status de vigência por inferência. Executar npm test, npm run build e npm run test:browser antes da publicação.
