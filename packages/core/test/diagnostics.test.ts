import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getDiagnostics,
  MAX_DIAGNOSTICS_PER_SCOPE,
  recordDiagnostic,
  resetDiagnostics,
} from "../src/diagnostics";
import { locationScope } from "../src/location";

describe("diagnostics registry", () => {
  beforeEach(() => {
    resetDiagnostics();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("deduplicates messages per plugin and scope and increments the count", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    recordDiagnostic("raulmoracode.path", "Catalog failed", undefined, "scope-a");
    vi.setSystemTime(2000);
    recordDiagnostic("raulmoracode.path", "Catalog failed", undefined, "scope-a");
    vi.setSystemTime(3000);
    recordDiagnostic("raulmoracode.policy", "Catalog failed", undefined, "scope-a");

    expect(getDiagnostics("scope-a")).toEqual([
      { pluginID: "raulmoracode.policy", message: "Catalog failed", count: 1, lastAt: 3000 },
      { pluginID: "raulmoracode.path", message: "Catalog failed", count: 2, lastAt: 2000 },
    ]);
  });

  it("isolates diagnostics by location scope", () => {
    recordDiagnostic("raulmoracode.path", "first", undefined, "scope-a");
    recordDiagnostic("raulmoracode.path", "second", undefined, "scope-b");
    recordDiagnostic("raulmoracode.path", "default-scope");

    expect(getDiagnostics("scope-a").map((entry) => entry.message)).toEqual(["first"]);
    expect(getDiagnostics("scope-b").map((entry) => entry.message)).toEqual(["second"]);
    expect(getDiagnostics().map((entry) => entry.message)).toEqual(["default-scope"]);
  });

  it("sanitizes credentials from messages and error details", () => {
    recordDiagnostic(
      "raulmoracode.usage",
      "Storage failed at https://user:pass@example.com/path",
      new Error("Authorization: Bearer super-secret-token api_key=abc123 ghp_1234567890abcdef"),
    );

    const [entry] = getDiagnostics();
    expect(entry?.message).toContain("[redacted]");
    expect(entry?.message).not.toContain("user:pass");
    expect(entry?.message).not.toContain("super-secret-token");
    expect(entry?.message).not.toContain("abc123");
    expect(entry?.message).not.toContain("ghp_1234567890abcdef");
    expect(entry?.message.length).toBeLessThanOrEqual(200);
  });

  it("redacts underscore-prefixed tokens, secret keys and AWS access key IDs", () => {
    recordDiagnostic(
      "raulmoracode.usage",
      "request failed",
      new Error(
        "_token=fake-underscore AWS_SECRET_ACCESS_KEY=fake-aws-secret SECRET_KEY=fake-secret-key PRIVATE_KEY=fake-private-key AKIAFAKEKEY000000000",
      ),
    );

    const [entry] = getDiagnostics();
    expect(entry?.message).not.toContain("fake-underscore");
    expect(entry?.message).not.toContain("fake-aws-secret");
    expect(entry?.message).not.toContain("fake-secret-key");
    expect(entry?.message).not.toContain("fake-private-key");
    expect(entry?.message).not.toContain("AKIAFAKEKEY000000000");
    expect(entry?.message).toContain("[redacted]");
  });

  it("redacts PEM private-key blocks", () => {
    recordDiagnostic(
      "raulmoracode.usage",
      "Failed to load key: -----BEGIN RSA PRIVATE KEY-----\nMIIFAKEprivatekeymaterial\n-----END RSA PRIVATE KEY-----",
    );

    const [entry] = getDiagnostics();
    expect(entry?.message).not.toContain("MIIFAKEprivatekeymaterial");
    expect(entry?.message).not.toContain("PRIVATE KEY");
    expect(entry?.message).toContain("[redacted]");
  });

  it("isolates diagnostics for scopes that begin with NUL", () => {
    const nestedScope = locationScope({ location: { directory: "/repo" } });
    recordDiagnostic("raulmoracode.usage", "nested message", undefined, nestedScope);
    recordDiagnostic("raulmoracode.usage", "default message");

    expect(getDiagnostics().map((entry) => entry.message)).toEqual(["default message"]);
    expect(getDiagnostics(nestedScope).map((entry) => entry.message)).toEqual(["nested message"]);
  });

  it("bounds the number of entries per scope", () => {
    vi.useFakeTimers();
    for (let index = 0; index < MAX_DIAGNOSTICS_PER_SCOPE + 5; index += 1) {
      vi.setSystemTime(1000 + index);
      recordDiagnostic("raulmoracode.path", `message ${index}`, undefined, "scope-a");
    }

    const entries = getDiagnostics("scope-a");
    expect(entries).toHaveLength(MAX_DIAGNOSTICS_PER_SCOPE);
    const messages = entries.map((entry) => entry.message);
    expect(messages).toContain(`message ${MAX_DIAGNOSTICS_PER_SCOPE + 4}`);
    expect(messages).not.toContain("message 0");
  });

  it("bounds a nested location scope without trimming the default scope", () => {
    vi.useFakeTimers();
    const nestedScope = locationScope({ location: { directory: "/repo" } });
    for (let index = 0; index < MAX_DIAGNOSTICS_PER_SCOPE + 5; index += 1) {
      vi.setSystemTime(1000 + index);
      recordDiagnostic("raulmoracode.path", `nested ${index}`, undefined, nestedScope);
    }
    vi.setSystemTime(5000);
    recordDiagnostic("raulmoracode.path", "default message");

    expect(getDiagnostics().map((entry) => entry.message)).toEqual(["default message"]);
    expect(getDiagnostics(nestedScope)).toHaveLength(MAX_DIAGNOSTICS_PER_SCOPE);
  });

  it("derives a stable location scope from project, workspace and directory", () => {
    expect(
      locationScope({
        location: {
          directory: "/repo",
          workspaceID: "ws1",
          project: { id: "project", directory: "/repo", canonical: "/repo" },
        },
      }),
    ).toBe("project\0ws1\0/repo");
    expect(locationScope({ location: { directory: "/repo" } })).toBe("\0\0/repo");
    expect(locationScope(undefined)).toBe("");
  });
});
