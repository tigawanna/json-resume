import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    exclude: ["**/node_modules/**", "**/dist/**", "src/**/*.integration.test.ts"],
  },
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
