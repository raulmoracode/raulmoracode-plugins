import { describe, expect, it } from "vitest";
import { createMockContext, runPromptHook } from "../src/testing.js";

describe("createMockContext", () => {
  it("captures hooks, messages, instructions and skills", async () => {
    const mock = createMockContext({
      skills: [{ id: "code", content: "# Skill: code" }],
      options: { strict: true },
      directory: "/repo",
    });

    expect(mock.ctx.options).toEqual({ strict: true });
    expect((await mock.ctx.skill.list()).data).toHaveLength(1);

    await mock.ctx.session.hook("prompt", (event) => {
      (event as { prompt: { text: string } }).prompt.text = "changed";
    });
    const event = { prompt: { text: "original" } };
    await runPromptHook(mock, event);
    expect(event.prompt.text).toBe("changed");

    await mock.ctx.session.synthetic({ sessionID: "s1", text: "hello" });
    expect(mock.messages).toEqual(["hello"]);
  });
});
