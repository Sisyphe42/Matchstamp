import { homedir } from "node:os";
import { join } from "node:path";
import { scoopDataDirectory } from "./scoop";

export function windowsDirectory(executable: string, local: string) {
  return scoopDataDirectory(executable) ?? join(local, "Matchstamp");
}

export function desktopDirectory() {
  if (process.env.MATCHSTAMP_DESKTOP_DIR)
    return process.env.MATCHSTAMP_DESKTOP_DIR;
  if (process.platform === "win32")
    return windowsDirectory(
      process.execPath,
      process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"),
    );
  return join(homedir(), "Library", "Application Support", "Matchstamp");
}

export function modelDirectory() {
  if (process.env.MATCHSTAMP_AI_SETTINGS_DIR)
    return process.env.MATCHSTAMP_AI_SETTINGS_DIR;
  return process.platform === "win32"
    ? desktopDirectory()
    : join(homedir(), ".config", "matchstamp");
}
