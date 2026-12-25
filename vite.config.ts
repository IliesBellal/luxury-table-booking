import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { resolveApiBase } from "./src/lib/apiBaseUrl";
import { withPolicy } from "./src/lib/csp";

/** Politique de sécurité de la page construite (le serveur de développement a besoin de scripts en ligne). */
function securityPolicy(mode: string): Plugin {
  return {
    name: "wr-security-policy",
    apply: "build",
    transformIndexHtml: (html) =>
      withPolicy(html, resolveApiBase(loadEnv(mode, __dirname, "VITE_").VITE_API_BASE_URL)),
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), securityPolicy(mode), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
