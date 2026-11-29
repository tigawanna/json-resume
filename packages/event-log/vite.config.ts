import { defineConfig } from "vite-plus";

export default defineConfig({
  build: {
    lib: {
      entry: ["src/index.ts"],
      formats: ["es"],
    },
    rolldownOptions: {
      external: [/^@repo\/db/, /^drizzle-orm/, /^pg$/],
    },
    minify: false,
    emptyOutDir: true,
    sourcemap: true,
  },
});
