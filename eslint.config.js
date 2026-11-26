import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "dist",
      "coverage",
      "docs",
      "tests/fixtures",
      // Unattended batch state (git-ignored; skill batch-tasks).
      ".batch",
      ".batch-*",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.node },
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    files: ["eslint.config.js", "bin/**/*.js", "scripts/**/*.js"],
    ...tseslint.configs.disableTypeChecked,
  },
);
