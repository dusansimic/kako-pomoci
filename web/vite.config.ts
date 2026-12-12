import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vitest/config"

const apiTarget = `http://127.0.0.1:${process.env.API_PORT ?? 8080}`

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        // Vendor chunks that change rarely. Browsers keep them cached between deploys.
        codeSplitting: {
          groups: [
            {
              name: "react",
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 30,
            },
            {
              name: "router",
              test: /node_modules[\\/]react-router[\\/]/,
              priority: 30,
            },
            {
              name: "rpc",
              test: /node_modules[\\/](@bufbuild|@connectrpc|@tanstack[\\/]query-core|@tanstack[\\/]react-query)[\\/]/,
              priority: 30,
            },
            {
              name: "i18n",
              test: /node_modules[\\/](i18next|react-i18next)[\\/]/,
              priority: 30,
            },
          ],
        },
      },
    },
  },
  server: {
    proxy: {
      "/api": apiTarget,
      "/auth": apiTarget,
    },
  },
  test: {
    environment: "happy-dom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/gen/**", "src/components/ui/**", "src/test/**"],
      reporter: ["text-summary", "lcov"],
    },
  },
})
