export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "type-enum": [
      2,
      "always",
      [
        "feat",
        "fix",
        "hotfix",
        "bugfix",
        "chore",
        "refactor",
        "docs",
        "test",
        "style",
        "perf",
        "build",
        "ci",
        "revert",
        "release",
        "spike",
        "experiment",
      ],
    ],
    "header-max-length": [2, "always", 100],
  },
};
