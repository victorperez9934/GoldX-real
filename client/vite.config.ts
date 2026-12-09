import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [
    {
      name: "goldx-vite-client-placeholder",
      transform(code, id) {
        if (id.includes("vite/dist/client/client.mjs") && code.includes("__SERVER_FORWARD_CONSOLE__")) {
          return code.replaceAll("__SERVER_FORWARD_CONSOLE__", "false");
        }
      },
    },
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(rootDir, "src"),
    },
  },
  envDir: path.resolve(rootDir, ".."),
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://localhost:4000",
        changeOrigin: true,
      },
    },
  },
});
