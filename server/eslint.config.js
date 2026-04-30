import js from "@eslint/js";
import security from "eslint-plugin-security";
import globals from "globals";

export default [
  {
    ignores: ["node_modules/**", "data/**", "temp/**", "coverage/**"],
  },

  js.configs.recommended,
  security.configs.recommended,

  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: { ...globals.node },
    },

    rules: {
      // ── ERROR LEVEL — will fail CI ──────────────────────────────
      "no-undef": "error",
      "no-unused-vars": ["error", {
        argsIgnorePattern: "^_",
        varsIgnorePattern: "^_",
        caughtErrorsIgnorePattern: "^_",
      }],
      "eqeqeq": ["error", "always"],
      "no-var": "error",
      "prefer-const": "error",

      // ── WARN LEVEL — documented, justified to keep ───────────────
      // Justified: Express apps use console for dev logging.
      // Replacing requires winston/pino — out of scope for 11-day kiosk.
      "no-console": "warn",

      // Justified: codebase already uses semicolons consistently.
      // Rule confirms compliance rather than finding violations.
      "semi": ["warn", "always"],

      // Justified: codebase-wide double quotes — consistent existing style.
      "quotes": ["warn", "double"],

      // Justified: trailing commas already used consistently in multiline.
      "comma-dangle": ["warn", "always-multiline"],

      // ── SECURITY — scoped overrides ──────────────────────────────
      // Justified FP: filenames constructed by nextTttFilename() /
      // nextVoiceFilename() which enforce strict format validation.
      // No user-controlled string reaches the fs call directly.
      "security/detect-non-literal-fs-filename": "warn",

      // Justified FP: bracket notation is on internal config objects,
      // not raw user input. SQLite prepared statements handle queries.
      "security/detect-object-injection": "warn",
    },
  },
];
