import { defineConfig, transformWithEsbuild } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  base: "./",
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
  plugins: [
    {
      name: "source-jsx-loader",
      enforce: "pre",
      async transform(code, id) {
        if (id.includes("/src/") && id.endsWith(".js") && code.includes("<")) {
          return transformWithEsbuild(code, id, {
            loader: "jsx",
            jsx: "automatic",
          });
        }
      },
    },
    react(),
  ],
  resolve: {
    alias: {
      "@supabase/app": path.resolve("src/supabase/app.js"),
      "@supabase/auth": path.resolve("src/supabase/auth.js"),
      "@supabase/firestore": path.resolve("src/supabase/firestore.js"),
      "@supabase/storage": path.resolve("src/supabase/storage.js"),
      "@supabase/messaging": path.resolve("src/supabase/messaging.js"),
    },
  },
});