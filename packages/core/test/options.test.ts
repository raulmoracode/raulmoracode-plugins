import { describe, expect, it } from "vitest";
import { locationScope } from "../src/location";
import { getPluginOptions, registerPluginOptions, resetPluginOptions } from "../src/options";
import { createMockContext } from "../src/testing";

describe("plugin options", () => {
  it("keeps options isolated per location scope", () => {
    resetPluginOptions();
    const first = createMockContext({ directory: "/one" });
    const second = createMockContext({ directory: "/two" });

    registerPluginOptions("raulmoracode.path", { mode: "warn" }, locationScope(first.ctx));
    registerPluginOptions("raulmoracode.path", { mode: "block" }, locationScope(second.ctx));

    expect(getPluginOptions("raulmoracode.path", locationScope(first.ctx))).toEqual({
      mode: "warn",
    });
    expect(getPluginOptions("raulmoracode.path", locationScope(second.ctx))).toEqual({
      mode: "block",
    });

    resetPluginOptions();
    expect(getPluginOptions("raulmoracode.path", locationScope(first.ctx))).toBeUndefined();
  });

  it("derives a stable scope from project, workspace and directory", () => {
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
