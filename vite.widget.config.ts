// Construction du script du widget (docs/reservation-widget.md §3.1 de l'API) :
// src/widget/loader.ts → dist/widget/v1.js, un seul fichier IIFE sans
// dépendance. Lancé après la construction du site (npm run build), sans vider
// dist/ ni recopier public/.
import { defineConfig } from "vite";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    outDir: "dist/widget",
    emptyOutDir: false,
    copyPublicDir: false,
    target: "es2018",
    sourcemap: false,
    lib: {
      entry: path.resolve(__dirname, "src/widget/loader.ts"),
      name: "WelloRestoWidget",
      formats: ["iife"],
      fileName: () => "v1.js",
    },
  },
});
