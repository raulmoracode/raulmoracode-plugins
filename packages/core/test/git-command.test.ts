import { describe, expect, it } from "vitest";
import { parseGitCommands } from "../src/git-command.js";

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
  });

  it("treats git mutations as mutating", () => {
    expect(parse("git commit -m 'feat: add x'")).toMatchObject({
      subcommand: "commit",
      mutating: true,
    });
    expect(parse("git push origin main")).toMatchObject({ subcommand: "push", mutating: true });
    expect(parse("git branch feature")).toMatchObject({ subcommand: "branch", mutating: true });
    expect(parse("git tag v1.0.0")).toMatchObject({ subcommand: "tag", mutating: true });
  });

  it("marks destructive git commands", () => {
    expect(parse("git reset --hard HEAD~1")).toMatchObject({ destructive: true });
    expect(parse("git clean -fd")).toMatchObject({ destructive: true });
    expect(parse("git push --force origin main")).toMatchObject({ destructive: true });
    expect(parse("git branch -D old")).toMatchObject({ destructive: true });
    expect(parse("git tag -d v1")).toMatchObject({ destructive: true });
    expect(parse("git stash drop")).toMatchObject({ destructive: true });
    expect(parse("git remote remove origin")).toMatchObject({ destructive: true });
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

  it("ignores commands that are not git or gh", () => {
    expect(parseGitCommands("pnpm typecheck")).toEqual([]);
  });
});
