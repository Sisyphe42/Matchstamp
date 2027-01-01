import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { vaultSchemaVersion } from "../sdk/v3/model.ts";
import {
  hasNewerRelease,
  stableVersionPattern,
  validateCompatibility,
} from "../sdk/versions.ts";

export function selectProduction(
  app,
  releases,
  readManifest,
  vault = vaultSchemaVersion,
) {
  const published = releases.filter(
    (r) => r.draft === false && r.prerelease === false,
  );
  const software = published.find((r) => r.tag_name === "v" + app.version);
  if (!software) throw new Error("未找到当前软件稳定版");
  return app.distribution.plugins.map((id) => {
    if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id))
      throw new Error("无效插件标识");
    const prefix = "plugin-" + id + "-v";
    const candidates = published
      .filter(
        (r) =>
          r.tag_name.startsWith(prefix) &&
          r.tag_name.length <= prefix.length + 100 &&
          stableVersionPattern.test(r.tag_name.slice(prefix.length)),
      )
      .map((r) => ({ release: r, version: r.tag_name.slice(prefix.length) }));
    const original = readManifest(software.tag_name, id);
    const name = id + "-" + original.version + ".mspkg";
    if (software.assets.some((a) => a.name === name && a.state === "uploaded"))
      candidates.push({ release: software, version: original.version });
    candidates.sort((a, b) =>
      a.version === b.version
        ? 0
        : hasNewerRelease(a.version, b.version)
          ? 1
          : -1,
    );
    for (const { release, version } of candidates) {
      const tag = release.tag_name;
      const manifest = readManifest(tag, id);
      if (
        manifest.id !== id ||
        manifest.name !== original.name ||
        manifest.version !== version ||
        !manifest.builtin ||
        manifest.apiVersion !== 3 ||
        manifest.runtime !== "module" ||
        (release !== software &&
          (release.assets.length !== 2 ||
            !release.assets.some(
              (a) => a.name === "SHA256SUMS.txt" && a.state === "uploaded",
            ))) ||
        !release.assets.some(
          (a) =>
            a.name === id + "-" + version + ".mspkg" && a.state === "uploaded",
        )
      )
        throw new Error("插件清单或附件与发布不符 " + tag);
      const rules = manifest.compatibility;
      validateCompatibility(rules);
      if (
        !rules.vaultVersions.includes(vault) ||
        hasNewerRelease(app.version, rules.minHost) ||
        (rules.beforeHost && !hasNewerRelease(app.version, rules.beforeHost))
      )
        continue;
      return { id, tag, version };
    }
    throw new Error("缺少已发布的兼容插件 " + id);
  });
}

export function composeProduction({
  app,
  repo,
  software,
  event,
  expected,
  run,
  vault,
}) {
  const git = (...args) => run("git", ...args);
  if (
    app.distribution.repository.toLowerCase() !== repo.toLowerCase() ||
    software !== "v" + app.version ||
    git("rev-parse", "HEAD") !==
      git("rev-parse", "refs/tags/" + software + "^{commit}")
  )
    throw new Error("软件来源不匹配");
  const releases = JSON.parse(
    run(
      "gh",
      "api",
      "--paginate",
      "--slurp",
      "repos/" + repo + "/releases?per_page=100",
    ),
  ).flat();
  const plugins = selectProduction(
    app,
    releases,
    (tag, id) =>
      JSON.parse(
        git("show", "refs/tags/" + tag + ":plugins/" + id + "/plugin.json"),
      ),
    vault,
  );
  if (event !== software && !plugins.some((p) => p.tag === event))
    throw new Error("触发版本不是本站当前可部署版本");
  const tags = [...new Set([software, ...plugins.map((p) => p.tag)])];
  const sources = JSON.stringify(
    tags.map((tag) => {
      const object = git("rev-parse", "--verify", "refs/tags/" + tag);
      if (
        object !==
        run(
          "gh",
          "api",
          "repos/" + repo + "/git/ref/tags/" + tag,
          "--jq",
          ".object.sha",
        )
      )
        throw new Error("发布标签已移动 " + tag);
      return [tag, object];
    }),
  );
  if (expected && expected !== sources)
    throw new Error("构建期间发布版本已变化");
  for (const { id, tag } of plugins) {
    if (tag !== software)
      git(
        "restore",
        "--source=refs/tags/" + tag,
        "--worktree",
        "--",
        "plugins/" + id,
      );
  }
  return sources;
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
) {
  const {
    GITHUB_REPOSITORY: repo,
    SOFTWARE_TAG: software,
    RELEASE_TAG: event,
    GITHUB_OUTPUT: output,
    EXPECTED_SOURCES: expected,
  } = process.env;
  const run = (tool, ...args) =>
    execFileSync(tool, args, {
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    }).trim();
  const app = JSON.parse(readFileSync("package.json", "utf8"));
  const sources = composeProduction({
    app,
    repo,
    software,
    event,
    expected,
    run,
    vault: vaultSchemaVersion,
  });
  if (output) appendFileSync(output, "sources=" + sources + "\n");
  console.log("已核对正式站来源", sources);
}
