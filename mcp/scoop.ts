import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, join } from "node:path";

export function scoopManaged(executable: string) {
  if (basename(executable).toLowerCase() !== "matchstamp.exe") return false;
  const directory = dirname(executable);
  const has = (name: string) => existsSync(join(directory, name));
  return (
    has("scoop-install.json") ||
    has("scoop-manifest.json") ||
    (has("install.json") && has("manifest.json"))
  );
}

export function scoopDataDirectory(executable: string) {
  if (!scoopManaged(executable)) return;
  const directory = dirname(executable);
  const data = join(directory, "data");
  if (existsSync(data)) return realpathSync.native(data);

  // An older manifest may not have linked its persistent directory yet.
  const app = dirname(directory);
  const apps = dirname(app);
  if (basename(apps).toLowerCase() === "apps")
    return join(dirname(apps), "persist", basename(app), "data");
  return data;
}
