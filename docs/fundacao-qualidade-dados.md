# Fundação de qualidade dos dados — Engenharia Inteligente

## Objetivo
Padronizar a identificação dos campos e tornar explícita a rastreabilidade dos valores usados nas análises. Esta camada descreve a qualidade documental dos dados; não valida a verdade física de uma medição nem aprova parâmetros operacionais.

## Dicionário inicial
O dicionário do código identifica, para os principais campos, uma chave estável, rótulo, categoria, unidade padrão quando aplicável e natureza do dado.

Categorias cobertas:
- Identificação: projeto e bancada.
- Geologia: litologia e condição do maciço.
- Geometria: altura, extensão e largura.
- Perfuração: diâmetro e profundidade existentes.
- Resultado observado e histórico: resultado pós-detonação e evidências.
- Geomecânica: RQD, UCS, espaçamento, persistência, abertura, mergulho e direção de mergulho.
- Rastreabilidade e responsabilidade: método, fonte documental e responsável.

A unidade padrão é uma referência de apresentação, não uma conversão automática. O valor original e sua unidade declarada devem ser preservados.

## Metadados de proveniência
Para cada valor preenchido, a avaliação passa a conferir:
1. Origem ou referência do registro.
2. Tipo de fonte.
3. Método de obtenção/medição.
4. Data de captura ou registro.
5. Responsável pelo registro.

Quando algum metadado estiver ausente, o valor permanece visível e preservado, mas recebe estado de rastreabilidade incompleta. Não há preenchimento automático, inferência ou descarte do valor.

## Estados e prontidão
- Dados obrigatórios ausentes, unidade exigida ausente ou valor reprovado: bloqueio de prontidão.
- Valor preenchido sem origem: origem documental pendente.
- Origem presente com metadados complementares ausentes: rastreabilidade incompleta.
- Campos opcionais ausentes: revisão necessária, sem bloqueio automático.
- Pronto para revisão: campos avaliados sem pendências identificadas nesta checagem.

A prontidão é uma verificação de organização e consistência declarada. Não representa validação independente, certificação, aprovação do responsável técnico ou autorização de execução.

## Limites
- Não inferir zero para campo vazio.
- Não converter unidades silenciosamente.
- Não transformar dados informados em dados medidos.
- Não corrigir automaticamente conflitos entre fontes.
- Preservar origem, método, data, responsável e valor original para auditoria.
- Modelos de engenharia permanecem não implementados até documentação, testes independentes e validação profissional.
