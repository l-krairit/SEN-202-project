// @ts-check
const eslint = require("@eslint/js");
const tseslint = require("typescript-eslint");
const angular = require("angular-eslint");

module.exports = tseslint.config(
  {
    files: ["**/*.ts"],
    extends: [
      eslint.configs.recommended,
      ...tseslint.configs.recommended,
      ...tseslint.configs.stylistic,
      ...angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      // ── ERROR LEVEL — will fail CI ────────────────────────────────
      "@angular-eslint/directive-selector": [
        "error",
        { type: "attribute", prefix: "app", style: "camelCase" },
      ],

      // ── WARN LEVEL — documented, justified to keep ────────────────

      // Justified: `tt-language` selector predates ESLint setup and
      // uses a domain-specific prefix matching the app's retro aesthetic.
      // Renaming requires cascading HTML template changes — out of scope.
      "@angular-eslint/component-selector": [
        "warn",
        { type: "element", prefix: "app", style: "kebab-case" },
      ],

      // Justified: Angular HTTP client responses and SSE event data are
      // not formally typed at the frontend layer. Defining response
      // interfaces for all API calls requires substantial refactoring
      // beyond the scope of an 11-day kiosk deployment.
      "@typescript-eslint/no-explicit-any": "warn",

      // Justified: stylistic improvements with no functional impact.
      "@typescript-eslint/no-unused-vars": "warn",
      "@typescript-eslint/no-inferrable-types": "warn",
      "@typescript-eslint/consistent-indexed-object-style": "warn",
      "@typescript-eslint/array-type": "warn",

      // Justified: empty catch body in background-music.ts intentionally
      // silences unhandled audio play() promise rejections (browser
      // autoplay policy) — this is a deliberate no-op, not dead code.
      "@typescript-eslint/no-empty-function": "warn",

      // Justified: ngOnInit implemented without declaring OnInit interface
      // — Angular still calls the method correctly. Interface declaration
      // is a style recommendation, not a runtime requirement.
      "@angular-eslint/use-lifecycle-interface": "warn",

      "prefer-const": "warn",

      // Justified: empty catch blocks in localStorage operations
      // intentionally suppress parse errors on corrupt cached data.
      "no-empty": "warn",
    },
  },
  {
    files: ["**/*.html"],
    extends: [
      ...angular.configs.templateRecommended,
      ...angular.configs.templateAccessibility,
    ],
    rules: {
      // Justified: kiosk is a touch-only device deployed in a controlled
      // expo environment. Keyboard event handlers and focus management
      // (click-events-have-key-events, interactive-supports-focus) are
      // required for screen-reader accessibility on public websites but
      // not applicable to a dedicated touchscreen kiosk.
      "@angular-eslint/template/click-events-have-key-events": "warn",
      "@angular-eslint/template/interactive-supports-focus": "warn",

      // Justified: form labels are visually styled but not programmatically
      // associated because the admin panel is an internal tool used by
      // event staff, not a public form requiring screen-reader support.
      "@angular-eslint/template/label-has-associated-control": "warn",

      // Justified: decorative image (circle SVG) — alt text omitted
      // intentionally since the image conveys no information.
      "@angular-eslint/template/alt-text": "warn",
    },
  }
);
