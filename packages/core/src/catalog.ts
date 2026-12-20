import { recordDiagnostic } from "./diagnostics";
import { locationScope } from "./location";
import { parseComposition } from "./skills";
import type { Composition, PluginContext, SkillInfo } from "./types";

function isSkillInfo(value: unknown): value is SkillInfo {
  return !!value && typeof value === "object" && typeof (value as { id?: unknown }).id === "string";
}

export class SkillCatalog {
  private cache: readonly SkillInfo[] | null = null;
  private pending: Promise<readonly SkillInfo[]> | null = null;
  private generation = 0;
  private readonly scope: string;

  constructor(
    private readonly ctx: PluginContext,
    private readonly pluginID = "raulmoracode.core",
  ) {
    this.scope = locationScope(ctx);
  }

  async list(): Promise<readonly SkillInfo[]> {
    if (this.cache) {
      return this.cache;
    }
    if (this.pending) {
      return this.pending;
    }

    const generation = this.generation;
    const request = (async () => {
      let skills: readonly SkillInfo[] = [];
      let cacheable = false;
      try {
        const result = await this.ctx.skill.list();
        if (Array.isArray(result?.data)) {
          skills = result.data.filter(isSkillInfo);
          cacheable = true;
        } else {
          recordDiagnostic(
            this.pluginID,
            "Skill catalog returned malformed data; failing open",
            undefined,
            this.scope,
          );
        }
      } catch (error) {
        // Skill metadata is advisory; callers fail open on catalog errors.
        recordDiagnostic(
          this.pluginID,
          "Skill catalog request failed; failing open",
          error,
          this.scope,
        );
        return skills;
      }
      if (cacheable && generation === this.generation) {
        this.cache = skills;
      }
      return skills;
    })();

    this.pending = request;
    try {
      return await request;
    } finally {
      if (this.pending === request) {
        this.pending = null;
      }
    }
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
    this.generation += 1;
    this.cache = null;
    this.pending = null;
  }
}
