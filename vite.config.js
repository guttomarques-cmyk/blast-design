import { defineConfig } from "vite";
import { resolve } from "node:path";

// O aplicativo principal, a Engenharia de Fragmentação e os planos são páginas HTML distintas.
// Declarar cada entrada garante a sua presença no diretório dist.
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(process.cwd(), "index.html"),
        fragmentacao: resolve(process.cwd(), "fragmentacao.html"),
        planos: resolve(process.cwd(), "planos.html")
      }
    }
  }
});
