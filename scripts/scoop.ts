import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { archiveName, readArchive } from "../distribution/archive";
import { checkDesktopRelease } from "../distribution/platform";
import packageInfo from "../package.json" with { type: "json" };

const target = "windows-x64";
export const scoopFile = "matchstamp.json";

export function scoopManifest(zip: Uint8Array) {
  const { distribution, version } = packageInfo;
  const homepage = ["https:", "", "github.com", distribution.repository].join(
    "/",
  );
  return {
    version,
    description: "Matchstamp desktop client",
    homepage,
    license: packageInfo.license,
    architecture: {
      "64bit": {
        url: [
          homepage,
          "releases",
          "download",
          "v" + version,
          archiveName(target),
        ].join("/"),
        hash: createHash("sha256").update(zip).digest("hex"),
      },
    },
    bin: "Matchstamp.exe",
    persist: "data",
  };
}

export async function writeScoopManifest(directory: string) {
  const zip = await readFile(join(directory, archiveName(target)));
  checkDesktopRelease(readArchive(target, zip), target, packageInfo.version);
  await writeFile(join(directory, scoopFile), formatScoopManifest(zip));
  console.log("已为 Windows x64 生成 " + scoopFile);
}

export function formatScoopManifest(zip: Uint8Array) {
  return JSON.stringify(scoopManifest(zip), null, 2) + "\n";
}
