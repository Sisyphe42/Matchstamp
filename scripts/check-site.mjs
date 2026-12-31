import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { checkSite, siteAddress, siteTarget } from "./site.ts";

const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const { version, distribution } = read("package.json");
const target = siteTarget(process.env.GITHUB_REF ?? process.argv[2], version);
const url = siteAddress(target);
const commit = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const plugins = distribution.plugins.map((id) => {
  const manifest = read("plugins/" + id + "/plugin.json");
  if (id !== manifest.id) throw new Error("发行清单与插件标识不一致");
  return id + "@" + manifest.version;
});
const deadline =
  Date.now() + (process.argv.includes("--wait") ? 10 * 60_000 : 0);
for (;;) {
  try {
    const response = await fetch(url, {
      headers: { "Cache-Control": "no-cache" },
      redirect: "error",
      signal: AbortSignal.timeout(25_000),
    });
    await checkSite(response, version, commit, plugins);
    break;
  } catch (error) {
    if (Date.now() >= deadline) throw error;
    console.log(error.message);
    await delay(15_000);
  }
}
console.log("站点已通过核验", url, version, commit, ...plugins);
if (process.env.GITHUB_OUTPUT)
  appendFileSync(process.env.GITHUB_OUTPUT, "url=" + url + "\n");
