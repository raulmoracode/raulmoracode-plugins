import { describe, expect, it } from "vitest";
import { SkillCatalog } from "../src/catalog";
import { createMockContext } from "../src/testing";

interface SkillListResult {
  data: unknown;
}

function createContext(list: () => Promise<SkillListResult>) {
  const mock = createMockContext();
  Object.assign(mock.ctx.skill, { list });
  return mock;
}

describe("SkillCatalog", () => {
  it("deduplicates concurrent list requests and caches the result", async () => {
    let resolveList: (value: SkillListResult) => void = () => {};
    let calls = 0;
    const mock = createContext(() => {
      calls += 1;
      return new Promise<SkillListResult>((resolve) => {
        resolveList = resolve;
      });
    });
    const catalog = new SkillCatalog(mock.ctx);

    const first = catalog.list();
    const second = catalog.list();
    expect(calls).toBe(1);

    resolveList({ data: [{ id: "code", content: "# Skill: code" }] });
    await expect(first).resolves.toEqual([{ id: "code", content: "# Skill: code" }]);
    await expect(second).resolves.toEqual([{ id: "code", content: "# Skill: code" }]);

    await catalog.list();
    expect(calls).toBe(1);
  });

  it("does not let an older in-flight request overwrite a newer cache after invalidate", async () => {
    const resolvers: Array<(value: SkillListResult) => void> = [];
    const mock = createContext(() => {
      return new Promise<SkillListResult>((resolve) => {
        resolvers.push(resolve);
      });
    });
    const catalog = new SkillCatalog(mock.ctx);

    const oldRequest = catalog.list();
    catalog.invalidate();
    const newRequest = catalog.list();
    expect(resolvers).toHaveLength(2);

    resolvers[1]({ data: [{ id: "new" }] });
    await expect(newRequest).resolves.toEqual([{ id: "new" }]);

    resolvers[0]({ data: [{ id: "old" }] });
    await expect(oldRequest).resolves.toEqual([{ id: "old" }]);

    await expect(catalog.list()).resolves.toEqual([{ id: "new" }]);
  });

  it("fails open on rejected or malformed catalog responses", async () => {
    let calls = 0;
    const mock = createContext(async () => {
      calls += 1;
      if (calls === 1) {
        throw new Error("catalog unavailable");
      }
      if (calls === 2) {
        return { data: "not an array" };
      }
      return { data: [{ id: "code", content: "# Skill: code" }, { nope: true }] };
    });
    const catalog = new SkillCatalog(mock.ctx);

    await expect(catalog.list()).resolves.toEqual([]);
    await expect(catalog.list()).resolves.toEqual([]);
    await expect(catalog.list()).resolves.toEqual([{ id: "code", content: "# Skill: code" }]);
    expect(calls).toBe(3);
  });
});
