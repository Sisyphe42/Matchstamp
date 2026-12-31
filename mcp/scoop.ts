import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

export function scoopManaged(executable: string) {
  const directory = dirname(executable);
  const has = (name: string) => existsSync(join(directory, name));
  return (
    has("scoop-install.json") ||
    has("scoop-manifest.json") ||
    (has("install.json") && has("manifest.json"))
  );
}
