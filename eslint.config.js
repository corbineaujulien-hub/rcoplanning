import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", ".oj-cache"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": "off",
      // Dates de jour (AAAA-MM-JJ) : lecture et écriture uniquement via src/utils/dates.ts
      "no-restricted-syntax": ["error",
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=1][arguments.0.type='Literal'][arguments.0.raw=/^['\"]/]",
          message: "new Date('…') lit le texte en UTC : utiliser parseLocalDate() de src/utils/dates.ts.",
        },
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=1][arguments.0.type='TemplateLiteral']",
          message: "new Date(`…`) lit le texte en UTC : utiliser parseLocalDate() de src/utils/dates.ts.",
        },
        {
          selector: "CallExpression[callee.property.name=/^(slice|substring|substr|split)$/][callee.object.type='CallExpression'][callee.object.callee.property.name='toISOString']",
          message: "toISOString() est en UTC : pour une date de jour, utiliser toLocalISODate() de src/utils/dates.ts.",
        },
      ],
      "no-restricted-imports": ["error", {
        paths: [{
          name: "date-fns",
          importNames: ["parseISO", "parse"],
          message: "Lire les dates avec parseLocalDate() de src/utils/dates.ts.",
        }],
      }],
    },
  },
  {
    // Seul module autorisé à lire et écrire les dates ; les tests peuvent construire des instants de référence.
    files: ["src/utils/dates.ts", "src/test/**/*.{ts,tsx}"],
    rules: { "no-restricted-syntax": "off", "no-restricted-imports": "off" },
  },
);
