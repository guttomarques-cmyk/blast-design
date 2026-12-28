import { defineConfig } from "vite";
import { resolve } from "node:path";

// O aplicativo principal e a Engenharia de Fragmentação são páginas HTML distintas.
// Declarar ambas como entradas garante que fragmentacao.html exista no diretório dist.
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(process.cwd(), "index.html"),
        biblioteca: resolve(process.cwd(), "biblioteca.html"),
        fragmentacao: resolve(process.cwd(), "fragmentacao.html"),
        planos: resolve(process.cwd(), "planos.html"),
        diagnosticoFinanceiro: resolve(process.cwd(), "diagnostico-financeiro.html"),
        faturamentoAdministrativo: resolve(process.cwd(), "faturamento-administrativo.html")
      }
    }
  }
});
