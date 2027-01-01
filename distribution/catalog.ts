export function pluginTagPrefix(id: string) {
  return "plugin-" + id + "-v";
}

export type CatalogEntry = {
  id: string;
  name: string;
  version: string;
  file: string;
  bytes: number;
  sha256: string;
};
