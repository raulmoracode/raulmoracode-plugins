import { coreRuntime } from "./runtime";

export function registerPluginOptions(pluginID: string, value: unknown): void {
  coreRuntime().pluginOptions.set(pluginID, value ?? {});
}

export function getPluginOptions<T = Record<string, unknown>>(pluginID: string): T | undefined {
  return coreRuntime().pluginOptions.get(pluginID) as T | undefined;
}

export function resetPluginOptions(): void {
  coreRuntime().pluginOptions.clear();
}
