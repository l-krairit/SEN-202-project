import globals from "globals";

export default [
  {
    ignores: ["node_modules/**"],
  },
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: {
        ...globals.node,
        // k6 runtime constants — injected at execution time, not resolvable by ESLint
        __ENV: "readonly",
        __VU: "readonly",
        __ITER: "readonly",
      },
    },
    rules: {
      // ── ERROR LEVEL ──────────────────────────────────────────────
      "no-var": "error",
      "prefer-const": "error",
      // null: "ignore" because `val != null` in config.js is intentional —
      // it guards against both null AND undefined from k6 metric data.
      // Changing to `!== null` would miss undefined and cause .toFixed() to throw.
      // This is a valid JavaScript idiom; eqeqeq fires a false positive here.
      "eqeqeq": ["error", "always", { "null": "ignore" }],

      // ── WARN LEVEL ───────────────────────────────────────────────
      "semi": ["warn", "always"],
      "quotes": ["warn", "double"],
      // Justified: k6 uses console.log as its primary output mechanism.
      // There is no alternative logging API in the k6 runtime.
      "no-console": "warn",

      // ── INTENTIONALLY DISABLED for k6 environment ────────────────
      // k6 runtime globals (http, check, sleep, group, SharedArray, etc.)
      // are injected by the k6 engine and are not resolvable by ESLint.
      // Enabling no-undef would produce hundreds of false positives.
      "no-undef": "off",

      // Softened: k6 uses `export let options = {...}` as a required
      // convention for test configuration — looks unused to ESLint.
      "no-unused-vars": "warn",
    },
  },
];
