import { parseComposition } from "./skills.js";
import type { Composition, PluginContext, SkillInfo } from "./types.js";

export class SkillCatalog {
  private cache: readonly SkillInfo[] | null = null;

  constructor(private readonly ctx: PluginContext) {}

  async list(): Promise<readonly SkillInfo[]> {
    if (this.cache) {
      return this.cache;
    }

    const result = await this.ctx.skill.list();
    this.cache = result.data as readonly SkillInfo[];
    return this.cache;
  }

  async get(id: string): Promise<SkillInfo | undefined> {
    const skills = await this.list();
    return skills.find((skill) => skill.id === id);
  }

  async composition(id: string): Promise<Composition | null> {
    const skill = await this.get(id);
    return parseComposition(skill?.content);
  }

  invalidate(): void {
    this.cache = null;
  }
}
