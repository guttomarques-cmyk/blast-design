import { defineConfig } from "vite";
import { resolve } from "node:path";

// O aplicativo principal e a Engenharia de Fragmentação são páginas HTML distintas.
// Declarar ambas como entradas garante que fragmentacao.html exista no diretório dist.
// Production builds never include the administrative lab. Explicit opt-in is for isolated tests only.
const includeSandboxLab = process.env.CF_PAGES_BRANCH === "fix/comercial-homologacao-isolada" || process.env.BD_BUILD_SANDBOX_LAB === "1";
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(process.cwd(), "index.html"),
        fragmentacao: resolve(process.cwd(), "fragmentacao.html"),
        planos: resolve(process.cwd(), "planos.html"),
        ...(includeSandboxLab ? {sandboxLab: resolve(process.cwd(), "homologacao-comercial.html")} : {})
      }
    }
  }
});
