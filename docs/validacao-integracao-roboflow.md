# Verificação da integração Roboflow SAM 3

A rota pública da produção Pages `/api/fragmentacao/health` devolveu 404 (página HTML de VitePress), não a API. O código de fragmentação está em branches de desenvolvimento, não na versão main consultada. Não é seguro concluir que a chave está incorreta a partir desse 404.

O SAM 3 genérico hospedado pelo Roboflow aceita segmentação por conceito em `POST https://serverless.roboflow.com/sam3/concept_segment`, modelo `sam3/sam3_final`, polígonos e autenticação Bearer. O modelo não é específico de rochas e exige validação com amostras reais.

## Validação em prévia (sem alterar produção)
1. Usar uma prévia que contenha o Worker e as funções da branch de fragmentação. Verificar o endereço exato da prévia. GET sem sessão para `/api/fragmentacao/health` deve retornar JSON HTTP 401; HTML/404 indica roteamento incorreto.
2. No projeto Cloudflare que serve esse endereço, conferir a presença de `ROBOFLOW_API_KEY` como segredo de runtime no ambiente de prévia. Pages e Workers são ambientes distintos; a presença do segredo em um não implica disponibilidade no outro. Nunca copiar chave para Git, frontend ou chat.
3. Entrar com administrador ativo no BLAST DESIGN, abrir Engenharia de Fragmentação pelo aplicativo e obter o health autenticado. `configured_unverified` confirma somente o binding, não autorização no Roboflow nem inferência.
4. Com fotografia de campo autorizada, selecionar imagem, calibrar referência e executar a IA. Registrar código HTTP, modelo/versão, ID de inferência quando presente e contagem de máscaras. Contornos e estatísticas são preliminares; zero fragmentos válidos não significa ausência de rocha.
5. Revisar sobreposições, omissões, fragmentos parcialmente ocultos, área aparente e calibração. Uma previsão com vários contornos é mantida como uma única instância, usando o maior contorno e sinalizando revisão; isso pode subestimar a área.
6. Validar build e testes, depois comparar prévia com produção estável antes de qualquer merge. Se Pages estiver usando VitePress e o repositório fornecer Vite multi-page, não alterar o build de produção sem confirmar escopo e compatibilidade.

Referências oficiais:
- https://docs.roboflow.com/guides/run-model-serverless-api
- https://developers.cloudflare.com/pages/functions/bindings/
- https://developers.cloudflare.com/workers/static-assets/binding/

## 18/12/2026 — nova validação da prévia

O usuário apresentou a tela de Variáveis e segredos com valor criptografado após o cadastro no ambiente de prévia. Solicita-se nova implantação desta branch para carregar a configuração de runtime. O nome completo, o binding em execução e a inferência real ainda precisam de confirmação. Nenhuma alteração de código funcional ou publicação na main é realizada nesta revisão.
