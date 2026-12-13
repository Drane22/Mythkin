import path from "path";
import { fileURLToPath } from "url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), viteSingleFile({ useRecommendedBuildConfig: false })],
  base: './',
  server: { watch: { ignored: ['**/.tools/**', '**/artifacts/**'] } },
  build: {
    // 3D model assets load individually; shared code and fonts stay inlined.
    assetsInlineLimit: (path) => !/\.(glb|bin)$/i.test(path),
    // Inlined JS resolves import.meta.url from index.html, so keep external
    // models beside that file rather than beside a removed assets/*.js chunk.
    assetsDir: '',
    cssCodeSplit: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
