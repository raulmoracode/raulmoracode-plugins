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
]);

const GIT_OPTIONS_WITH_VALUE = new Set([
  "-C",
  "-c",
  "--git-dir",
  "--work-tree",
  "--namespace",
  "--exec-path",
  "--super-prefix",
  "--attr-source",
  "--config-env",
]);

const ENV_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
const RESERVED_COMMAND_PREFIXES = new Set([
  "if",
  "then",
  "elif",
  "else",
  "while",
  "until",
  "do",
  "!",
]);
const COMMAND_PREFIXES = new Set(["sudo", "command", "env", "noglob", "time", "timeout", "nice"]);

const PREFIX_OPTIONS_WITH_VALUE: Readonly<Record<string, ReadonlySet<string>>> = {
  sudo: new Set([
    "-u",
    "--user",
    "-g",
    "--group",
    "-h",
    "--host",
    "-p",
    "--prompt",
    "-C",
    "--close-from",
    "-r",
    "--role",
    "-t",
    "--type",
    "-U",
    "--other-user",
    "-D",
    "--chdir",
  ]),
  env: new Set(["-u", "--unset", "-C", "--chdir", "-S", "--split-string"]),
  time: new Set(["-o", "--output", "-f", "--format"]),
  timeout: new Set(["-k", "--kill-after", "-s", "--signal"]),
  nice: new Set(["-n", "--adjustment"]),
  command: new Set(),
  noglob: new Set(),
};

const PREFIX_POSITIONAL_VALUES: Readonly<Record<string, number>> = {
  timeout: 1,
};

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

const TAG_READ_ONLY_FLAGS = new Set([
  "-l",
  "--list",
  "-v",
  "--verify",
  "--contains",
  "--no-contains",
  "--merged",
  "--no-merged",
  "--points-at",
  "--format",
  "--sort",
  "--column",
]);

const TAG_MUTATING_FLAGS = new Set([
  "-d",
  "--delete",
  "-a",
  "--annotate",
  "-s",
  "--sign",
  "-u",
  "--local-user",
  "-f",
  "--force",
  "-m",
  "--message",
  "-F",
  "--file",
  "-e",
  "--edit",
]);

const CONFIG_WRITE_FLAGS = new Set([
  "--unset",
  "--unset-all",
  "--replace-all",
  "--add",
  "--rename-section",
  "--remove-section",
  "--edit",
  "-e",
]);

const CONFIG_READ_FLAGS = new Set([
  "--get",
  "--get-all",
  "--get-regexp",
  "--list",
  "-l",
  "--show-origin",
  "--show-scope",
]);

const CONFIG_VALUE_FLAGS = new Set(["-f", "--file", "--blob", "--type", "--default", "--comment"]);

const BRANCH_READ_ONLY_QUERY_FLAGS = [
  "--contains",
  "--no-contains",
  "--merged",
  "--no-merged",
  "--points-at",
  "--format",
];

const GH_BOOLEAN_FLAGS = new Set([
  "--help",
  "-h",
  "--version",
  "--draft",
  "--fill",
  "--web",
  "--verbose",
  "--silent",
  "--force",
  "--paginate",
  "--include",
  "--confirm",
  "--required",
  "--watch",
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
    const prefix = baseName(first);

    if (ENV_ASSIGNMENT.test(first) || RESERVED_COMMAND_PREFIXES.has(first)) {
      result.shift();
      changed = true;
      continue;
    }

    if (!COMMAND_PREFIXES.has(prefix)) {
      continue;
    }

    result.shift();
    changed = true;
    const valueOptions = PREFIX_OPTIONS_WITH_VALUE[prefix] ?? new Set<string>();
    let positionalValues = PREFIX_POSITIONAL_VALUES[prefix] ?? 0;

    while (result.length > 0) {
      const token = result[0];
      if (token === "--") {
        result.shift();
        break;
      }
      if (token.startsWith("-") && token !== "-") {
        result.shift();
        const splitString =
          prefix === "env" && (token === "-S" || token === "--split-string")
            ? result.shift()
            : prefix === "env" && token.startsWith("--split-string=")
              ? token.slice("--split-string=".length)
              : prefix === "env" && token.startsWith("-S") && token.length > 2
                ? token.slice(2)
                : undefined;
        if (splitString !== undefined) {
          result.unshift(...tokenize(splitString));
          continue;
        }
        if (valueOptions.has(token) && result.length > 0) {
          result.shift();
        }
        continue;
      }
      if (ENV_ASSIGNMENT.test(token)) {
        result.shift();
        continue;
      }
      if (positionalValues > 0) {
        result.shift();
        positionalValues -= 1;
        continue;
      }
      break;
    }
  }

  return result;
}

interface Substitution {
  inner: string;
  end: number;
}

function readParenCommand(input: string, start: number): Substitution {
  let depth = 1;
  let quote: '"' | "'" | null = null;
  let inner = "";

  for (let index = start; index < input.length; index += 1) {
    const char = input[index];

    if (quote === "'") {
      inner += char;
      if (char === "'") {
        quote = null;
      }
      continue;
    }

    if (quote === '"') {
      if (char === "\\" && index + 1 < input.length) {
        inner += char + input[index + 1];
        index += 1;
        continue;
      }
      inner += char;
      if (char === '"') {
        quote = null;
      }
      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      inner += char;
      continue;
    }

    if (char === "\\" && index + 1 < input.length) {
      inner += char + input[index + 1];
      index += 1;
      continue;
    }

    if (char === "(") {
      depth += 1;
      inner += char;
      continue;
    }

    if (char === ")") {
      depth -= 1;
      if (depth === 0) {
        return { inner, end: index + 1 };
      }
      inner += char;
      continue;
    }

    inner += char;
  }

  return { inner, end: input.length };
}

function readBacktick(input: string, start: number): Substitution {
  let inner = "";

  for (let index = start; index < input.length; index += 1) {
    const char = input[index];

    if (char === "\\" && index + 1 < input.length) {
      inner += char + input[index + 1];
      index += 1;
      continue;
    }

    if (char === "`") {
      return { inner, end: index + 1 };
    }

    inner += char;
  }

  return { inner, end: input.length };
}

function splitShell(command: string): string[] {
  const parts: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;

  const push = () => {
    if (current.trim().length > 0) {
      parts.push(current);
    }
    current = "";
  };

  for (let index = 0; index < command.length; index += 1) {
    const char = command[index];

    if (quote === "'") {
      current += char;
      if (char === "'") {
        quote = null;
      }
      continue;
    }

    if (quote === '"') {
      if (char === "\\" && index + 1 < command.length) {
        current += char + command[index + 1];
        index += 1;
        continue;
      }
      if (char === '"') {
        quote = null;
        current += char;
        continue;
      }
      if (char === "$" && command[index + 1] === "(") {
        const substitution = readParenCommand(command, index + 2);
        parts.push(...splitShell(substitution.inner));
        index = substitution.end - 1;
        continue;
      }
      if (char === "`") {
        const substitution = readBacktick(command, index + 1);
        parts.push(...splitShell(substitution.inner));
        index = substitution.end - 1;
        continue;
      }
      current += char;
      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }

    if (char === "\\" && index + 1 < command.length) {
      current += char + command[index + 1];
      index += 1;
      continue;
    }

    if (char === "$" && command[index + 1] === "(") {
      const substitution = readParenCommand(command, index + 2);
      parts.push(...splitShell(substitution.inner));
      index = substitution.end - 1;
      continue;
    }

    if (char === "`") {
      const substitution = readBacktick(command, index + 1);
      parts.push(...splitShell(substitution.inner));
      index = substitution.end - 1;
      continue;
    }

    if (char === ";" || char === "\n") {
      push();
      continue;
    }

    if (char === "|" || char === "&") {
      if (command[index + 1] === char) {
        index += 1;
      }
      push();
      continue;
    }

    if (char === "(" || char === ")" || char === "{" || char === "}") {
      push();
      continue;
    }

    current += char;
  }

  push();
  return parts;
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

    if (char === "<" || char === ">") {
      if (current.length > 0) {
        tokens.push(current);
        current = "";
      }
      let operator = char;
      while (index + 1 < segment.length && segment[index + 1] === char) {
        operator += segment[index + 1];
        index += 1;
      }
      if (
        index + 1 < segment.length &&
        (segment[index + 1] === "|" || segment[index + 1] === "&")
      ) {
        operator += segment[index + 1];
        index += 1;
      }
      tokens.push(operator);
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

function hasShortFlag(args: readonly string[], flag: string): boolean {
  return args.some(
    (arg) =>
      arg === `-${flag}` || (arg.startsWith("-") && !arg.startsWith("--") && arg.includes(flag)),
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
      const deleteFlag =
        hasShortFlag(args, "d") || hasShortFlag(args, "D") || args.includes("--delete");
      const deleteForce = deleteFlag && (hasShortFlag(args, "D") || hasForceFlag(args));
      const mutating =
        args.some((arg) => mutatingFlags.includes(arg)) ||
        deleteFlag ||
        hasForceFlag(args) ||
        hasShortFlag(args, "m") ||
        hasShortFlag(args, "M") ||
        hasShortFlag(args, "c") ||
        hasShortFlag(args, "C") ||
        hasShortFlag(args, "u");
      const readOnlyOption =
        args.some((arg) =>
          ["--all", "--remotes", "--verbose", "--list", "-l", "--show-current"].includes(arg),
        ) ||
        hasShortFlag(args, "a") ||
        hasShortFlag(args, "r") ||
        hasShortFlag(args, "v");
      const readOnlyQuery = args.some((arg) =>
        BRANCH_READ_ONLY_QUERY_FLAGS.some((flag) => arg === flag || arg.startsWith(`${flag}=`)),
      );
      const readOnly = args.length === 0 || ((readOnlyOption || readOnlyQuery) && !mutating);
      return { readOnly, destructive: deleteForce && !readOnly };
    }
    case "tag": {
      const deleteFlag = args.some(
        (arg) =>
          arg === "-d" ||
          arg === "--delete" ||
          (arg.startsWith("-") && !arg.startsWith("--") && arg.includes("d")),
      );
      const destructive = deleteFlag;
      const mutating = args.some(
        (arg) =>
          TAG_MUTATING_FLAGS.has(arg) ||
          arg.startsWith("--delete=") ||
          arg.startsWith("--annotate=") ||
          arg.startsWith("--sign=") ||
          arg.startsWith("--local-user=") ||
          arg.startsWith("--force") ||
          arg.startsWith("--message=") ||
          arg.startsWith("--file=") ||
          arg.startsWith("--edit=") ||
          (arg.startsWith("-") && !arg.startsWith("--") && /^-[a-zA-Z]*[dasufmeF]/.test(arg)),
      );
      const listMode = args.some(
        (arg) =>
          TAG_READ_ONLY_FLAGS.has(arg) || arg.startsWith("--format=") || arg.startsWith("--sort="),
      );
      const readOnly = !mutating && (args.length === 0 || listMode);
      return { readOnly, destructive };
    }
    case "remote": {
      const readOnly =
        args.length === 0 || ["-v", "--verbose", "show", "get-url"].includes(args[0] ?? "");
      const destructive = ["remove", "rm", "prune"].includes(args[0] ?? "");
      return { readOnly, destructive };
    }
    case "stash": {
      const action = args[0] ?? "";
      const readOnly = ["list", "show"].includes(action);
      const destructive = ["drop", "clear"].includes(action);
      return { readOnly, destructive };
    }
    case "archive":
      return { readOnly: args.includes("--list"), destructive: false };
    case "bundle": {
      const readOnly = ["list-heads", "verify"].includes(args[0] ?? "");
      return { readOnly, destructive: false };
    }
    case "config": {
      const write = args.some(
        (arg) =>
          CONFIG_WRITE_FLAGS.has(arg) ||
          arg.startsWith("--unset") ||
          arg.startsWith("--remove-section") ||
          arg.startsWith("--rename-section"),
      );
      const positional: string[] = [];
      for (let index = 0; index < args.length; index += 1) {
        const arg = args[index];
        if (CONFIG_VALUE_FLAGS.has(arg)) {
          index += 1;
          continue;
        }
        if (arg.startsWith("-")) {
          continue;
        }
        positional.push(arg);
      }
      const readOnly =
        !write && (positional.length <= 1 || args.some((arg) => CONFIG_READ_FLAGS.has(arg)));
      return { readOnly, destructive: false };
    }
    case "worktree": {
      const readOnly = args.length === 0 || args[0] === "list";
      const destructive = args[0] === "remove" && hasForceFlag(args);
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
    case "clean": {
      const dryRun = args.includes("--dry-run") || hasShortFlag(args, "n");
      return { readOnly: false, destructive: hasForceFlag(args) && !dryRun };
    }
    case "push": {
      const destructive =
        args.some(
          (arg) =>
            arg === "--delete" ||
            arg === "-d" ||
            arg === "--mirror" ||
            arg === "--prune" ||
            hasShortFlag(args, "d") ||
            arg.startsWith("--force") ||
            arg === "-f" ||
            arg.startsWith("+") ||
            (arg.startsWith(":") && arg.length > 1),
        ) || hasForceFlag(args);
      return { readOnly: false, destructive };
    }
    case "restore": {
      const stagedOnly =
        (args.includes("--staged") || args.includes("-S")) &&
        !args.includes("--worktree") &&
        !args.includes("-W");
      return { readOnly: false, destructive: !stagedOnly };
    }
    case "checkout": {
      const createsBranch = args.includes("-b") || args.includes("-B") || args.includes("--orphan");
      const hasPositional = args.some((arg) => !arg.startsWith("-") && arg !== "--");
      const destructive =
        args.includes("--") || hasForceFlag(args) || (!createsBranch && hasPositional);
      return { readOnly: false, destructive };
    }
    case "switch": {
      const destructive =
        hasForceFlag(args) ||
        args.includes("--discard-changes") ||
        args.some((arg) => arg.startsWith("--discard-changes="));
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
      arg.startsWith("--exec-path=") ||
      arg.startsWith("--super-prefix=") ||
      arg.startsWith("--attr-source=") ||
      arg.startsWith("--config-env=")
    ) {
      index += 1;
      continue;
    }

    if (arg.startsWith("-")) {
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
  const helpOrVersion = args.some((arg, argIndex) => {
    if (arg !== "--help" && arg !== "-h" && arg !== "--version") {
      return false;
    }
    const previous = argIndex > 0 ? args[argIndex - 1] : undefined;
    if (
      previous?.startsWith("-") &&
      previous !== "-" &&
      !previous.includes("=") &&
      !GH_BOOLEAN_FLAGS.has(previous)
    ) {
      return false;
    }
    return true;
  });

  if (helpOrVersion || namespace === "" || action === "") {
    return {
      kind: "gh",
      subcommand,
      args: rest,
      raw: raw.trim(),
      readOnly: true,
      mutating: false,
      destructive: false,
    };
  }

  if (namespace === "api") {
    let method: string | null = null;
    for (let index = 0; index < args.length; index += 1) {
      const arg = args[index];
      if (arg === "-X" || arg === "--method") {
        method = args[index + 1] ?? "";
        index += 1;
        continue;
      }
      if (arg.startsWith("--method=")) {
        method = arg.slice("--method=".length);
        continue;
      }
      if (arg.startsWith("-X") && arg.length > 2) {
        method = arg.slice(2);
      }
    }
    const hasWrite =
      args.some(
        (arg) =>
          arg === "-f" ||
          arg === "--field" ||
          arg === "-F" ||
          arg === "--raw-field" ||
          arg === "--input" ||
          arg.startsWith("--field=") ||
          arg.startsWith("--raw-field=") ||
          arg.startsWith("--input=") ||
          /^-[fF].+/.test(arg),
      ) ||
      (method !== null && method.toUpperCase() !== "GET" && method.toUpperCase() !== "HEAD");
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
