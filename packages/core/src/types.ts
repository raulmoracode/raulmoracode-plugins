import type { Plugin } from "@opencode/plugin";

export type PluginContext = Plugin.Context;

export interface SkillInfo {
  id: string;
  name?: string;
  description?: string;
  content?: string;
}

export interface SupportLimit {
  min: number;
  max: number;
}

export interface Composition {
  role: string | null;
  directInvocation: boolean | null;
  supportLimit: SupportLimit | null;
  maxDepth: number | null;
  supports: string[];
}
