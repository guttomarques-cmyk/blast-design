import { defineConfig } from "vite";
import { resolve } from "node:path";

// O aplicativo principal e a Engenharia de Fragmentação são páginas HTML distintas.
// Declarar ambas como entradas garante que fragmentacao.html exista no diretório dist.
export default defineConfig({
  // The elevation worker lazily loads raster codecs; ES modules support its chunks.
  worker: { format: "es" },
  build: {
    rollupOptions: {
      output: {
        // Separate the two largest independent interfaces so changes to one
        // module do not invalidate the entire application bundle.
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          const path=id.replace(/\\/g,"/");
          if(path.endsWith("/src/engenharia-inteligente.js"))return "engineering-workspace";
          if(path.endsWith("/src/croqui.js"))return "croqui-workspace";
        }
      },
      input: {
        main: resolve(process.cwd(), "index.html"),
        biblioteca: resolve(process.cwd(), "biblioteca.html"),
        fragmentacao: resolve(process.cwd(), "fragmentacao.html"),
        planos: resolve(process.cwd(), "planos.html"),
        contratacao: resolve(process.cwd(), "contratacao.html"),
        diagnosticoFinanceiro: resolve(process.cwd(), "diagnostico-financeiro.html"),
        faturamentoAdministrativo: resolve(process.cwd(), "faturamento-administrativo.html")
      }
    }
  }
});

