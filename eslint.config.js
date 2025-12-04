import globals from "globals";
import pluginJs from "@eslint/js";
import tseslint from "typescript-eslint";
import unusedImports from "eslint-plugin-unused-imports";

export default [
  { files: ["**/*.{js,mjs,cjs,ts}"] },
  { languageOptions: { globals: globals.browser } },
  pluginJs.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: {
      "unused-imports": unusedImports
    },
    rules: {
      "no-async-promise-executor": "off",
      "no-var": "off",
      "no-cond-assign": "off",
      "no-unsafe-finally": "off",
      "no-redeclare": "off",
      "no-global-assign": "off",
      "@typescript-eslint/no-require-imports": "off",
      "no-fallthrough": "off",
      "no-prototype-builtins": "off",
      "no-case-declarations": "off",
      "@typescript-eslint/no-this-alias": "off",
      "no-func-assign": "off",
      "no-unreachable": "off",
      "no-undef": "off",
      "no-duplicate-case": "off",
      "no-extra-boolean-cast": "off",
      "no-constant-condition": "off",
      "no-constant-binary-expression": "off",
      "valid-typeof": "off",
      "no-empty": "off",
      "no-useless-escape": "off",
      "@typescript-eslint/no-unused-expressions": "off",
      "prefer-const": "off",
      "no-control-regex": "off", // This is fine, we'll (ab)use regexes a lot
      "no-unused-vars": "off", // or "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/no-unused-vars": "off",
      "unused-imports/no-unused-imports": "off",
      "unused-imports/no-unused-vars": [
        "warn",
        {
          vars: "all",
          varsIgnorePattern: "^_",
          args: "after-used",
          argsIgnorePattern: "^_"
        }
      ]
    }
  },
  {
    "parserOptions": {
      "ecmaVersion": 2021
    }
  }
];
