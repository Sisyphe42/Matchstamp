import { createHash } from "node:crypto";
import { copyFile, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { archive, archiveName, readArchive } from "../distribution/archive";
import { readCatalog } from "./desktop/build";
import { checkDesktopRelease, desktopTargets } from "../distribution/platform";
import packageInfo from "../package.json" with { type: "json" };
import { formatSha256Sums } from "../sdk/v3";
import { checkPluginRoutes } from "./plugin-web";
import { formatScoopManifest, scoopFile, writeScoopManifest } from "./scoop";

const directory = "dist-release";
const checksum = "SHA256SUMS.txt";
const pages = ["web", "web-base"] as const;

async function packageWeb() {
  for (const edition of pages) {
    await archive(edition, await readFile("dist-" + edition + "/index.html"));
  }
  for (const entry of await readCatalog()) {
    await copyFile(
      join("dist-plugins", entry.file),
      join(directory, entry.file),
    );
    console.log(entry.file + " · " + entry.bytes + " 字节");
  }
}

async function inspectRelease(write: boolean) {
  const files = await readdir(directory, { withFileTypes: true });
  for (const file of files) {
    if (!file.isFile()) throw new Error("发行目录含非常规文件 " + file.name);
  }
  const catalog = await readCatalog(directory);
  const editions = [...pages, ...desktopTargets];
  const expected = [
    ...catalog.map(({ file }) => file),
    ...editions.map((edition) => archiveName(edition)),
  ].sort();
  const actual = files
    .map((file) => file.name)
    .filter((name) => name !== checksum && name !== scoopFile)
    .sort();
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    const missing = expected.filter((file) => !actual.includes(file));
    const extra = actual.filter((file) => !expected.includes(file));
    throw new Error(
      "发行文件集合不符，缺少 [" + missing + "]，多出 [" + extra + "]",
    );
  }
  const license = (await readFile("LICENSE", "utf8")).replaceAll("\r\n", "\n").trim();
  const entries = [];
  let manifest: string | undefined;
  for (const name of expected) {
    const bytes = await readFile(join(directory, name));
    const edition = editions.find((value) => archiveName(value) === name);
    if (edition) {
      const body = readArchive(edition, bytes);
      if (!body.includes(license)) throw new Error("缺少软件许可 " + name);
      if (edition === "web" || edition === "web-base") {
        checkPluginRoutes(body, packageInfo.distribution.plugins, edition === "web");
        const plugins = body
          .subarray(0, 4096)
          .toString()
          .match(/<meta name="matchstamp-plugins" content="([^"]+)">/)?.[1];
        if (
          plugins !==
            (edition === "web"
              ? catalog.map((item) => item.id + "@" + item.version).join(",")
              : undefined) ||
          !body.includes("Content-Security-Policy") ||
          !body
            .subarray(0, 4096)
            .includes(
              `<meta name="matchstamp-release" content="${edition}@${packageInfo.version}">`,
            ) ||
          body.includes("/__matchstamp/updates/") ||
          body.includes("/__matchstamp/plugins/catalog") ||
          body.length > 25 * 1024 * 1024
        )
          throw new Error("网页发行内容不符 " + name);
      } else {
        checkDesktopRelease(body, edition, packageInfo.version);
        if (edition === "windows-x64") manifest = formatScoopManifest(bytes);
        if (
          !body.includes("/__matchstamp/updates/") ||
          !body.includes("/__matchstamp/plugins/catalog") ||
          body.includes("fixture mount failed") ||
          body.includes("pause-download") ||
          body.includes("refuse-port")
        )
          throw new Error("客户端更新入口或发行源不符 " + name);
        if (!body.includes(JSON.stringify(catalog)))
          throw new Error("客户端与插件清单不符 " + name);
      }
    }
    entries.push({
      name,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    });
  }
  if (!manifest) throw new Error("缺少 Windows 发行包");
  const scoopPath = join(directory, scoopFile);
  if (write) await writeFile(scoopPath, manifest);
  const contents = await readFile(scoopPath);
  if (contents.toString() !== manifest)
    throw new Error("Scoop 清单与 Windows 发行包不符");
  entries.push({
    name: scoopFile,
    sha256: createHash("sha256").update(contents).digest("hex"),
  });
  const sums = formatSha256Sums(entries);
  const path = join(directory, checksum);
  if (write) await writeFile(path, sums);
  if ((await readFile(path, "utf8")) !== sums)
    throw new Error("发行文件摘要不一致");
  console.log("已核对所有发行包、插件清单与 " + checksum + "\n" + sums);
}

const [command, ...rest] = process.argv.slice(2);
if (rest.length) throw new Error("参数数量不符");
if (command === "web") await packageWeb();
else if (command === "scoop") await writeScoopManifest(directory);
else if (command === "assemble" || command === "verify")
  await inspectRelease(command === "assemble");
else throw new Error("请选择 web、scoop、assemble 或 verify");
