const pluginOptions = new Map<string, unknown>();

export function registerPluginOptions(pluginID: string, value: unknown): void {
  pluginOptions.set(pluginID, value ?? {});
}

export function getPluginOptions<T = Record<string, unknown>>(pluginID: string): T | undefined {
  return pluginOptions.get(pluginID) as T | undefined;
}

export function resetPluginOptions(): void {
  pluginOptions.clear();
}
