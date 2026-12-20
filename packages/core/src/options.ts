import { coreRuntime } from "./runtime";

function optionsKey(pluginID: string, scope: string): string {
  return `${scope}\0${pluginID}`;
}

export function registerPluginOptions(pluginID: string, value: unknown, scope = ""): void {
  coreRuntime().pluginOptions.set(optionsKey(pluginID, scope), value ?? {});
}

export function getPluginOptions<T = Record<string, unknown>>(
  pluginID: string,
  scope = "",
): T | undefined {
  return coreRuntime().pluginOptions.get(optionsKey(pluginID, scope)) as T | undefined;
}

export function resetPluginOptions(): void {
  coreRuntime().pluginOptions.clear();
}
