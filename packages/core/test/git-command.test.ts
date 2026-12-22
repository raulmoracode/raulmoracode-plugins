import { describe, expect, it } from "vitest";
import { parseGitCommands } from "../src/git-command";

function parse(command: string) {
  const commands = parseGitCommands(command);
  expect(commands.length).toBeGreaterThan(0);
  return commands[0];
}

describe("parseGitCommands", () => {
  it("treats read-only git commands as read-only", () => {
    expect(parse("git status")).toMatchObject({
      kind: "git",
      subcommand: "status",
      readOnly: true,
    });
    expect(parse("git --no-pager diff --stat")).toMatchObject({
      subcommand: "diff",
      readOnly: true,
    });
    expect(parse("git branch -a")).toMatchObject({ subcommand: "branch", readOnly: true });
    expect(parse("git tag -l")).toMatchObject({ subcommand: "tag", readOnly: true });
    expect(parse("git config --get user.name")).toMatchObject({
      subcommand: "config",
      readOnly: true,
    });
    expect(parse("git stash list")).toMatchObject({ subcommand: "stash", readOnly: true });
    expect(parse("git stash show")).toMatchObject({ subcommand: "stash", readOnly: true });
    expect(parse("git bundle verify repo.bundle")).toMatchObject({
      subcommand: "bundle",
      readOnly: true,
    });
    expect(parse("git archive --list")).toMatchObject({ subcommand: "archive", readOnly: true });
  });

  it("treats git mutations as mutating", () => {
    expect(parse("git commit -m 'feat: add x'")).toMatchObject({
      subcommand: "commit",
      mutating: true,
    });
    expect(parse("git push origin main")).toMatchObject({ subcommand: "push", mutating: true });
    expect(parse("git branch feature")).toMatchObject({ subcommand: "branch", mutating: true });
    expect(parse("git tag v1.0.0")).toMatchObject({ subcommand: "tag", mutating: true });
    expect(parse("git stash")).toMatchObject({ subcommand: "stash", mutating: true });
    expect(parse("git stash push -m work")).toMatchObject({ subcommand: "stash", mutating: true });
    expect(parse("git bundle create out.bundle HEAD")).toMatchObject({
      subcommand: "bundle",
      mutating: true,
    });
    expect(parse("git archive -o out.tar HEAD")).toMatchObject({
      subcommand: "archive",
      mutating: true,
    });
  });

  it("marks destructive git commands", () => {
    expect(parse("git reset --hard HEAD~1")).toMatchObject({ destructive: true });
    expect(parse("git clean -fd")).toMatchObject({ destructive: true });
    expect(parse("git push --force origin main")).toMatchObject({ destructive: true });
    expect(parse("git push --mirror origin")).toMatchObject({
      subcommand: "push",
      destructive: true,
    });
    expect(parse("git push --prune origin")).toMatchObject({
      subcommand: "push",
      destructive: true,
    });
    expect(parse("git branch -D old")).toMatchObject({ destructive: true });
    expect(parse("git branch -d -f old")).toMatchObject({ destructive: true });
    expect(parse("git branch -df old")).toMatchObject({ destructive: true });
    expect(parse("git tag -d v1")).toMatchObject({ destructive: true });
    expect(parse("git stash drop")).toMatchObject({ destructive: true });
    expect(parse("git remote remove origin")).toMatchObject({ destructive: true });
    expect(parse("git worktree remove -f ../wt")).toMatchObject({
      subcommand: "worktree",
      destructive: true,
    });
    expect(parse("git checkout -qf main")).toMatchObject({
      subcommand: "checkout",
      destructive: true,
    });
  });

  it("handles global options and chained commands", () => {
    const commands = parseGitCommands("git -C repo status && git -C repo commit -m x");
    expect(commands).toHaveLength(2);
    expect(commands[0]).toMatchObject({ subcommand: "status", readOnly: true });
    expect(commands[1]).toMatchObject({ subcommand: "commit", mutating: true });
  });

  it("classifies GitHub CLI commands", () => {
    expect(parse("gh pr view 1")).toMatchObject({
      kind: "gh",
      subcommand: "pr view",
      readOnly: true,
    });
    expect(parse("gh pr create --title x")).toMatchObject({
      subcommand: "pr create",
      mutating: true,
    });
    expect(parse("gh repo delete owner/repo")).toMatchObject({
      subcommand: "repo delete",
      destructive: true,
    });
    expect(parse("gh api repos/owner/repo")).toMatchObject({
      subcommand: "api repos/owner/repo",
      readOnly: true,
    });
    expect(parse("gh api -X POST repos/owner/repo")).toMatchObject({ mutating: true });
  });

  it("treats bare and help GitHub CLI invocations as read-only", () => {
    for (const command of [
      "gh",
      "gh --help",
      "gh -h",
      "gh --version",
      "gh pr",
      "gh pr create --help",
    ]) {
      expect(parse(command)).toMatchObject({
        kind: "gh",
        readOnly: true,
        mutating: false,
      });
    }
  });

  it("ignores commands that are not git or gh", () => {
    expect(parseGitCommands("pnpm typecheck")).toEqual([]);
  });

  it("does not treat display flags as read-only when a write flag is present", () => {
    expect(parse("git tag -l -d v1")).toMatchObject({
      subcommand: "tag",
      readOnly: false,
      mutating: true,
      destructive: true,
    });
    expect(parse("git config --show-origin --unset-all user.name")).toMatchObject({
      subcommand: "config",
      readOnly: false,
      mutating: true,
    });
    expect(parse("gh api --method=POST repos/owner/repo")).toMatchObject({
      kind: "gh",
      mutating: true,
      readOnly: false,
    });
    expect(parse("gh api --method GET repos/owner/repo")).toMatchObject({
      mutating: false,
      readOnly: true,
    });
    expect(parse("git branch -a -df old")).toMatchObject({
      subcommand: "branch",
      readOnly: false,
      mutating: true,
      destructive: true,
    });
  });

  it("treats gh help and version tokens as flags only when not option values", () => {
    expect(parse('gh issue create --title "--help"')).toMatchObject({
      subcommand: "issue create",
      readOnly: false,
      mutating: true,
    });
    expect(parse('gh pr create --body "--version"')).toMatchObject({
      subcommand: "pr create",
      readOnly: false,
      mutating: true,
    });
    expect(parse("gh pr create --draft --help")).toMatchObject({
      subcommand: "pr create",
      readOnly: true,
      mutating: false,
    });
  });

  it("classifies gh api read methods versus write fields and non-GET methods", () => {
    for (const command of [
      "gh api --method GET repos/owner/repo",
      "gh api --method=GET repos/owner/repo",
      "gh api -X GET repos/owner/repo",
      "gh api -XGET repos/owner/repo",
      "gh api --method HEAD repos/owner/repo",
    ]) {
      expect(parse(command)).toMatchObject({
        kind: "gh",
        readOnly: true,
        mutating: false,
      });
    }
    for (const command of [
      "gh api --method=POST repos/owner/repo",
      "gh api --method POST repos/owner/repo",
      "gh api -X POST repos/owner/repo",
      "gh api -f key=value repos/owner/repo",
      "gh api --field key=value repos/owner/repo",
      "gh api -F key=value repos/owner/repo",
      "gh api --raw-field key=value repos/owner/repo",
      "gh api --input body.json repos/owner/repo",
      "gh api --method GET -f key=value repos/owner/repo",
    ]) {
      expect(parse(command)).toMatchObject({
        kind: "gh",
        readOnly: false,
        mutating: true,
      });
    }
  });

  it("classifies config scopes, files, and branch listings as read-only", () => {
    for (const command of [
      "git config --global user.name",
      "git config --local user.name",
      "git config --system user.name",
      "git config --file .gitconfig user.name",
      "git config -f .gitconfig user.name",
      "git config --get user.name",
      "git config --list",
    ]) {
      expect(parse(command)).toMatchObject({
        subcommand: "config",
        readOnly: true,
        mutating: false,
      });
    }
    for (const command of [
      "git config --global user.name value",
      "git config --global --unset user.name",
      "git config --add user.name value",
    ]) {
      expect(parse(command)).toMatchObject({
        subcommand: "config",
        readOnly: false,
        mutating: true,
      });
    }
    for (const command of [
      "git branch -avv",
      "git branch -vv",
      "git branch --merged=origin/main",
      "git branch --no-merged=origin/main",
      "git branch --contains=HEAD",
      "git branch --points-at=HEAD",
      "git branch --format=%(refname:short)",
    ]) {
      expect(parse(command)).toMatchObject({
        subcommand: "branch",
        readOnly: true,
        mutating: false,
      });
    }
  });

  it("treats dry-run git clean as mutating but not destructive", () => {
    expect(parse("git clean -n --force")).toMatchObject({
      subcommand: "clean",
      readOnly: false,
      mutating: true,
      destructive: false,
    });
    expect(parse("git clean -nf")).toMatchObject({
      subcommand: "clean",
      readOnly: false,
      mutating: true,
      destructive: false,
    });
    expect(parse("git clean --dry-run --force")).toMatchObject({
      subcommand: "clean",
      mutating: true,
      destructive: false,
    });
    expect(parse("git clean -fd")).toMatchObject({
      subcommand: "clean",
      mutating: true,
      destructive: true,
    });
  });

  it("marks remote branch deletion and file-restoring commands as destructive", () => {
    expect(parse("git push origin :old")).toMatchObject({ subcommand: "push", destructive: true });
    expect(parse("git restore file.txt")).toMatchObject({
      subcommand: "restore",
      destructive: true,
    });
    expect(parse("git restore --staged file.txt")).toMatchObject({
      subcommand: "restore",
      destructive: false,
    });
    expect(parse("git checkout file.txt")).toMatchObject({
      subcommand: "checkout",
      destructive: true,
    });
    expect(parse("git checkout -b feat/topic")).toMatchObject({
      subcommand: "checkout",
      destructive: false,
    });
    expect(parse("git checkout README")).toMatchObject({
      subcommand: "checkout",
      destructive: true,
    });
    expect(parse("git checkout feat/topic")).toMatchObject({
      subcommand: "checkout",
      destructive: true,
    });
    expect(parse("git switch --discard-changes main")).toMatchObject({
      subcommand: "switch",
      destructive: true,
    });
    expect(parse("git switch -f main")).toMatchObject({
      subcommand: "switch",
      destructive: true,
    });
  });

  it("strips wrapper prefixes and their options", () => {
    expect(parse("sudo -u root git commit -m x")).toMatchObject({
      subcommand: "commit",
      mutating: true,
    });
    expect(parse("env -i git commit -m x")).toMatchObject({
      subcommand: "commit",
      mutating: true,
    });
    expect(parse("time -p git commit -m x")).toMatchObject({
      subcommand: "commit",
      mutating: true,
    });
    expect(parse("command -- git commit -m x")).toMatchObject({
      subcommand: "commit",
      mutating: true,
    });
    expect(parse("env -i sudo -u root git reset --hard")).toMatchObject({
      subcommand: "reset",
      destructive: true,
    });
    expect(parse("/usr/bin/sudo git reset --hard")).toMatchObject({
      subcommand: "reset",
      mutating: true,
      destructive: true,
    });
    expect(parse("/usr/bin/env -i git commit -m x")).toMatchObject({
      subcommand: "commit",
      mutating: true,
    });
    expect(parse("sudo -S git reset --hard")).toMatchObject({
      subcommand: "reset",
      destructive: true,
    });
    for (const command of [
      'env -S "git reset --hard"',
      'env --split-string "git reset --hard"',
      'env --split-string="git reset --hard"',
    ]) {
      expect(parse(command)).toMatchObject({
        subcommand: "reset",
        mutating: true,
        destructive: true,
      });
    }
  });

  it("finds commands inside subshells and command substitutions", () => {
    for (const command of [
      "echo $(git reset --hard)",
      'echo "$(git reset --hard)"',
      "echo `git reset --hard`",
      "(git reset --hard)",
      "{ git reset --hard; }",
    ]) {
      const commands = parseGitCommands(command);
      expect(commands.some((info) => info.subcommand === "reset" && info.destructive)).toBe(true);
    }
  });

  it("finds commands after shell introducers, wrappers and redirections", () => {
    for (const command of [
      "if true; then git reset --hard; fi",
      "! git reset --hard",
      "timeout 5 git reset --hard",
      "timeout -s KILL 5 git reset --hard",
    ]) {
      const commands = parseGitCommands(command);
      expect(commands.some((info) => info.subcommand === "reset" && info.destructive)).toBe(true);
    }
    expect(parse("git reset --hard>out")).toMatchObject({
      subcommand: "reset",
      destructive: true,
    });
  });
});
