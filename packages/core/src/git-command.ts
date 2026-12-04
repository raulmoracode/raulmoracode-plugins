export type GitCommandKind = "git" | "gh";

export interface GitCommandInfo {
  readonly kind: GitCommandKind;
  readonly subcommand: string;
  readonly args: readonly string[];
  readonly raw: string;
  readonly readOnly: boolean;
  readonly mutating: boolean;
  readonly destructive: boolean;
}

const READ_ONLY_GIT = new Set([
  "status",
  "diff",
  "log",
  "show",
  "blame",
  "grep",
  "rev-parse",
  "rev-list",
  "ls-files",
  "ls-remote",
  "ls-tree",
  "cat-file",
  "describe",
  "shortlog",
  "whatchanged",
  "show-ref",
  "for-each-ref",
  "merge-base",
  "name-rev",
  "count-objects",
  "fsck",
  "help",
  "version",
  "show-branch",
  "range-diff",
  "archive",
  "bundle",
]);

const GIT_OPTIONS_WITH_VALUE = new Set([
  "-C",
  "-c",
  "--git-dir",
  "--work-tree",
  "--namespace",
  "--exec-path",
]);

const GIT_FLAGS = new Set([
  "--no-pager",
  "--paginate",
  "-p",
  "--bare",
  "--literal-pathspecs",
  "--no-optional-locks",
  "--version",
  "--help",
  "-h",
]);

const ENV_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
const COMMAND_PREFIXES = new Set(["sudo", "command", "env", "noglob", "time"]);

const GH_READ_ONLY = new Set([
  "pr view",
  "pr list",
  "pr checks",
  "pr diff",
  "pr status",
  "issue view",
  "issue list",
  "issue status",
  "repo view",
  "repo list",
  "release view",
  "release list",
  "run view",
  "run list",
  "run watch",
  "run download",
  "workflow view",
  "workflow list",
  "auth status",
  "config get",
  "config list",
]);

const GH_DESTRUCTIVE = new Set([
  "repo delete",
  "release delete",
  "secret remove",
  "variable remove",
  "workflow disable",
  "cache delete",
]);

function baseName(token: string): string {
  return token.split("/").pop() ?? token;
}

function stripCommandPrefixes(tokens: string[]): string[] {
  const result = [...tokens];
  let changed = true;

  while (changed && result.length > 0) {
    changed = false;
    const first = result[0];

    if (COMMAND_PREFIXES.has(first)) {
      result.shift();
      changed = true;
      continue;
    }

    if (ENV_ASSIGNMENT.test(first)) {
      result.shift();
      changed = true;
    }
  }

  return result;
}

function splitShell(command: string): string[] {
  const parts: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;

  for (let index = 0; index < command.length; index += 1) {
    const char = command[index];

    if (quote) {
      current += char;
      if (char === quote) {
        quote = null;
      }
      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }

    if (char === "\\") {
      current += char;
      if (index + 1 < command.length) {
        current += command[index + 1];
        index += 1;
      }
      continue;
    }

    if (char === ";" || char === "\n") {
      parts.push(current);
      current = "";
      continue;
    }

    if (char === "|" || char === "&") {
      if (command[index + 1] === char) {
        index += 1;
      }
      parts.push(current);
      current = "";
      continue;
    }

    current += char;
  }

  parts.push(current);
  return parts.filter((part) => part.trim().length > 0);
}

function tokenize(segment: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;

  for (let index = 0; index < segment.length; index += 1) {
    const char = segment[index];

    if (quote) {
      if (char === quote) {
        quote = null;
      } else {
        current += char;
      }
      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }

    if (char === "\\") {
      if (index + 1 < segment.length) {
        current += segment[index + 1];
        index += 1;
      }
      continue;
    }

    if (/\s/.test(char)) {
      if (current.length > 0) {
        tokens.push(current);
        current = "";
      }
      continue;
    }

    current += char;
  }

  if (current.length > 0) {
    tokens.push(current);
  }

  return tokens;
}

function hasForceFlag(args: readonly string[]): boolean {
  return args.some(
    (arg) =>
      arg === "-f" ||
      arg === "--force" ||
      arg.startsWith("--force-with-lease") ||
      arg === "--force-if-includes" ||
      /^-[a-zA-Z]*f/.test(arg),
  );
}

function classifyGit(
  subcommand: string,
  args: readonly string[],
): {
  readOnly: boolean;
  destructive: boolean;
} {
  if (!subcommand || READ_ONLY_GIT.has(subcommand)) {
    return { readOnly: true, destructive: false };
  }

  switch (subcommand) {
    case "branch": {
      const deleteForce =
        args.includes("-D") || (args.includes("--delete") && args.includes("--force"));
      const mutatingFlags = [
        "-d",
        "-D",
        "--delete",
        "-m",
        "-M",
        "--move",
        "-c",
        "-C",
        "--copy",
        "-u",
        "--set-upstream-to",
        "--unset-upstream",
        "--edit-description",
      ];
      const readOnlyOption = args.some((arg) =>
        [
          "-a",
          "--all",
          "-r",
          "--remotes",
          "-v",
          "-vv",
          "--verbose",
          "--list",
          "-l",
          "--show-current",
        ].includes(arg),
      );
      const readOnlyQuery = args.some((arg) =>
        [
          "--contains",
          "--no-contains",
          "--merged",
          "--no-merged",
          "--points-at",
          "--format",
        ].includes(arg),
      );
      const readOnly =
        args.length === 0 ||
        (readOnlyOption && !args.some((arg) => mutatingFlags.includes(arg))) ||
        (readOnlyQuery && !args.some((arg) => mutatingFlags.includes(arg)));
      return { readOnly, destructive: deleteForce && !readOnly };
    }
    case "tag": {
      const readOnly =
        args.length === 0 ||
        args.some((arg) =>
          ["-l", "--list", "-v", "--verify", "--contains", "--points-at", "--format"].includes(arg),
        );
      const destructive = args.includes("-d") || args.includes("--delete");
      return { readOnly, destructive };
    }
    case "remote": {
      const readOnly =
        args.length === 0 || ["-v", "--verbose", "show", "get-url"].includes(args[0] ?? "");
      const destructive = ["remove", "rm", "prune"].includes(args[0] ?? "");
      return { readOnly, destructive };
    }
    case "stash": {
      const readOnly = args.length === 0 || ["list", "show"].includes(args[0] ?? "");
      const destructive = ["drop", "clear"].includes(args[0] ?? "");
      return { readOnly, destructive };
    }
    case "config": {
      const readOnly =
        args.length === 0 ||
        args.some((arg) =>
          [
            "--get",
            "--get-all",
            "--get-regexp",
            "--list",
            "-l",
            "--show-origin",
            "--show-scope",
          ].includes(arg),
        );
      return { readOnly, destructive: false };
    }
    case "worktree": {
      const readOnly = args.length === 0 || args[0] === "list";
      const destructive = args[0] === "remove" && args.includes("--force");
      return { readOnly, destructive };
    }
    case "submodule": {
      const readOnly = args.length === 0 || ["status", "summary"].includes(args[0] ?? "");
      const destructive = args[0] === "deinit" && (args.includes("-f") || args.includes("--force"));
      return { readOnly, destructive };
    }
    case "reflog": {
      const readOnly = args.length === 0 || args[0] === "show";
      const destructive = ["expire", "delete"].includes(args[0] ?? "");
      return { readOnly, destructive };
    }
    case "reset": {
      const destructive = args.some((arg) => ["--hard", "--merge", "--keep"].includes(arg));
      return { readOnly: false, destructive };
    }
    case "clean":
      return { readOnly: false, destructive: hasForceFlag(args) };
    case "push": {
      const destructive =
        args.some(
          (arg) =>
            arg === "--delete" || arg.startsWith("--force") || arg === "-f" || arg.startsWith("+"),
        ) || hasForceFlag(args);
      return { readOnly: false, destructive };
    }
    case "checkout":
    case "restore": {
      const destructive = args.includes("--") || args.includes("-f") || args.includes("--force");
      return { readOnly: false, destructive };
    }
    case "filter-branch":
    case "filter-repo":
    case "prune":
      return { readOnly: false, destructive: true };
    case "update-ref":
      return { readOnly: false, destructive: args.includes("-d") || args.includes("--delete") };
    case "gc":
      return { readOnly: false, destructive: args.some((arg) => arg.startsWith("--prune=now")) };
    default:
      return { readOnly: false, destructive: false };
  }
}

function parseGit(args: readonly string[], raw: string): GitCommandInfo {
  let index = 0;

  while (index < args.length) {
    const arg = args[index];

    if (GIT_OPTIONS_WITH_VALUE.has(arg)) {
      index += 2;
      continue;
    }

    if (
      arg.startsWith("--git-dir=") ||
      arg.startsWith("--work-tree=") ||
      arg.startsWith("--namespace=") ||
      arg.startsWith("--exec-path=")
    ) {
      index += 1;
      continue;
    }

    if (GIT_FLAGS.has(arg) || arg.startsWith("-")) {
      index += 1;
      continue;
    }

    break;
  }

  const subcommand = args[index] ?? "";
  const rest = args.slice(index + 1);
  const { readOnly, destructive } = classifyGit(subcommand, rest);

  return {
    kind: "git",
    subcommand,
    args: rest,
    raw: raw.trim(),
    readOnly,
    mutating: !readOnly,
    destructive,
  };
}

function parseGh(args: readonly string[], raw: string): GitCommandInfo {
  let index = 0;

  while (index < args.length) {
    const arg = args[index];

    if (arg === "--repo" || arg === "-R" || arg === "--hostname") {
      index += 2;
      continue;
    }

    if (arg.startsWith("--repo=") || arg.startsWith("--hostname=")) {
      index += 1;
      continue;
    }

    if (arg === "--help" || arg === "-h" || arg === "--version") {
      index += 1;
      continue;
    }

    if (arg.startsWith("-")) {
      index += 1;
      continue;
    }

    break;
  }

  const namespace = args[index] ?? "";
  const action = args[index + 1] ?? "";
  const rest = args.slice(index + 2);
  const subcommand = `${namespace} ${action}`.trim();

  if (namespace === "api") {
    const hasWrite = args.some((arg) =>
      ["-X", "--method", "-f", "--field", "-F", "--raw-field", "--input"].includes(arg),
    );
    return {
      kind: "gh",
      subcommand,
      args: rest,
      raw: raw.trim(),
      readOnly: !hasWrite,
      mutating: hasWrite,
      destructive: false,
    };
  }

  const readOnly = GH_READ_ONLY.has(subcommand) || namespace === "search";
  const destructive = GH_DESTRUCTIVE.has(subcommand);

  return {
    kind: "gh",
    subcommand,
    args: rest,
    raw: raw.trim(),
    readOnly,
    mutating: !readOnly,
    destructive,
  };
}

function parseSegment(segment: string): GitCommandInfo | null {
  const tokens = stripCommandPrefixes(tokenize(segment));
  if (tokens.length === 0) {
    return null;
  }

  const first = baseName(tokens[0]);
  if (first === "git") {
    return parseGit(tokens.slice(1), segment);
  }
  if (first === "gh") {
    return parseGh(tokens.slice(1), segment);
  }

  return null;
}

export function parseGitCommands(command: string): GitCommandInfo[] {
  return splitShell(command)
    .map(parseSegment)
    .filter((info): info is GitCommandInfo => info !== null);
}
