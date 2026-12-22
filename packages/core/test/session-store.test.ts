import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { coreRuntime } from "../src/runtime";
import {
  getLoadedSkills,
  getPendingSkills,
  hasLoadedSkill,
  hasSessionFlag,
  isApproved,
  markApproved,
  markPromptSkills,
  markSkillLoaded,
  releasePendingSkill,
  reserveSkill,
  resetSessionStore,
  setSessionFlag,
} from "../src/session-store";

describe("session store", () => {
  beforeEach(() => {
    resetSessionStore();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("tracks loaded skills once and in order", () => {
    expect(markSkillLoaded("s1", "raulmoracode-mode")).toBe(true);
    expect(markSkillLoaded("s1", "code")).toBe(true);
    expect(markSkillLoaded("s1", "code")).toBe(false);
    expect(getLoadedSkills("s1")).toEqual(["raulmoracode-mode", "code"]);
    expect(hasLoadedSkill("s1", "code")).toBe(true);
    expect(hasLoadedSkill("s1", "git-workflow")).toBe(false);
  });

  it("tracks prompt skills from strings and objects", () => {
    const added = markPromptSkills("s1", ["raulmoracode-mode", { id: "code" }, { nope: true }]);
    expect(added).toEqual(["raulmoracode-mode", "code"]);
    expect(getLoadedSkills("s1")).toEqual(["raulmoracode-mode", "code"]);
  });

  it("ignores malformed prompt skill inputs", () => {
    expect(markPromptSkills("s1", undefined)).toEqual([]);
    expect(markPromptSkills("s1", "raulmoracode-mode")).toEqual([]);
    expect(markPromptSkills("s1", { id: "code" })).toEqual([]);
    expect(markPromptSkills("s1", [null, 42, "", { id: 7 }, { id: "" }, {}, "code"])).toEqual([
      "code",
    ]);
    expect(getLoadedSkills("s1")).toEqual(["code"]);

    expect(markPromptSkills("ghost", null)).toEqual([]);
    expect(coreRuntime().sessions.has("ghost")).toBe(false);
  });

  it("keeps approval and flags per session", () => {
    expect(isApproved("s1")).toBe(false);
    markApproved("s1");
    expect(isApproved("s1")).toBe(true);
    expect(isApproved("s2")).toBe(false);

    setSessionFlag("s1", "git.reminded");
    expect(hasSessionFlag("s1", "git.reminded")).toBe(true);
    expect(hasSessionFlag("s2", "git.reminded")).toBe(false);
  });

  it("does not create session state on reads", () => {
    expect(isApproved("ghost")).toBe(false);
    expect(hasLoadedSkill("ghost", "code")).toBe(false);
    expect(hasSessionFlag("ghost", "git.reminded")).toBe(false);
    expect(getLoadedSkills("ghost")).toEqual([]);
    expect(coreRuntime().sessions.size).toBe(0);
  });

  it("reserves pending skills until released", () => {
    const releaseFirst = reserveSkill("s1", "git-pr");
    const releaseSecond = reserveSkill("s1", "git-pr");
    expect(getPendingSkills("s1")).toEqual(["git-pr"]);

    releaseFirst();
    releaseFirst();
    expect(getPendingSkills("s1")).toEqual(["git-pr"]);

    releaseSecond();
    expect(getPendingSkills("s1")).toEqual([]);

    reserveSkill("s1", "code");
    reserveSkill("s1", "git-workflow");
    releasePendingSkill("s1", "git-workflow");
    expect(getPendingSkills("s1")).toEqual(["code"]);
  });

  it("expires idle session state after 24 hours without a write", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    markApproved("s1");
    expect(isApproved("s1")).toBe(true);

    vi.setSystemTime(new Date("2026-01-02T01:00:00Z"));
    expect(isApproved("s1")).toBe(false);

    markApproved("s1");
    expect(isApproved("s1")).toBe(true);
  });

  it("does not refresh expiry on reads", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    markSkillLoaded("s1", "code");

    vi.setSystemTime(new Date("2026-01-01T12:00:00Z"));
    expect(hasLoadedSkill("s1", "code")).toBe(true);
    expect(getLoadedSkills("s1")).toEqual(["code"]);

    vi.setSystemTime(new Date("2026-01-02T00:00:00.001Z"));
    expect(hasLoadedSkill("s1", "code")).toBe(false);
    expect(getLoadedSkills("s1")).toEqual([]);
  });

  it("refreshes expiry when a reserve release closure runs", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const release = reserveSkill("s1", "git-pr");
    markApproved("s1");

    vi.setSystemTime(new Date("2026-01-01T20:00:00Z"));
    release();

    vi.setSystemTime(new Date("2026-01-02T01:00:00Z"));
    expect(coreRuntime().sessions.has("s1")).toBe(true);
    expect(isApproved("s1")).toBe(true);
    expect(getPendingSkills("s1")).toEqual([]);
  });

  it("refreshes expiry when releasePendingSkill runs", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    reserveSkill("s1", "git-pr");
    markApproved("s1");

    vi.setSystemTime(new Date("2026-01-01T20:00:00Z"));
    releasePendingSkill("s1", "git-pr");

    vi.setSystemTime(new Date("2026-01-02T01:00:00Z"));
    expect(coreRuntime().sessions.has("s1")).toBe(true);
    expect(isApproved("s1")).toBe(true);
    expect(getPendingSkills("s1")).toEqual([]);
  });

  it("expires state on peek even when the global prune is throttled", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    markApproved("s1");

    vi.setSystemTime(new Date("2026-01-01T23:59:30Z"));
    expect(isApproved("s1")).toBe(true);

    vi.setSystemTime(new Date("2026-01-02T00:00:01Z"));
    expect(isApproved("s1")).toBe(false);
    expect(coreRuntime().sessions.has("s1")).toBe(false);
  });

  it("replaces expired state on write even when the global prune is throttled", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    markSkillLoaded("s1", "code");

    vi.setSystemTime(new Date("2026-01-01T23:59:30Z"));
    expect(hasLoadedSkill("s1", "code")).toBe(true);

    vi.setSystemTime(new Date("2026-01-02T00:00:01Z"));
    markApproved("s1");
    expect(getLoadedSkills("s1")).toEqual([]);
    expect(isApproved("s1")).toBe(true);
  });
});
