import js from "@eslint/js"
import globals from "globals"
import playwright from "eslint-plugin-playwright"
import tseslint from "typescript-eslint"
import { defineConfig, globalIgnores } from "eslint/config"

export default defineConfig([
  globalIgnores(["playwright-report", "test-results", ".auth"]),
  {
    files: ["**/*.ts"],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  {
    ...playwright.configs["flat/recommended"],
    files: ["tests/**/*.ts"],
  },
  {
    // The sign-in check lives in loginViaUi.
    files: ["tests/auth.setup.ts"],
    rules: { "playwright/expect-expect": "off" },
  },
])
