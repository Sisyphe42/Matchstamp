import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import packageInfo from "../package.json" with { type: "json" };
import { pluginTagPrefix } from "../server/catalogUpdates";

const tag = "v" + packageInfo.version;
const origin = packageInfo.distribution.repository;

function guard(ref: string, repository = origin) {
  return spawnSync(process.execPath, ["scripts/check-release.mjs"], {
    env: { GITHUB_REF: ref, GITHUB_REPOSITORY: repository },
    encoding: "utf8",
  });
}

test("release accepts only a tag matching the application and download repository", () => {
  const result = guard("refs/tags/" + tag, origin.toLowerCase());
  assert.equal(result.status, 0, result.stderr);
  assert.ok(result.stdout.includes(tag));
  for (const ref of [
    "",
    "refs/heads/main",
    "refs/heads/" + tag,
    "refs/tags/" + tag + ".extra",
  ]) {
    assert.notEqual(guard(ref).status, 0);
  }
  const fork = guard("refs/tags/" + tag, "example/other");
  assert.notEqual(fork.status, 0);
  assert.match(fork.stderr, /下载仓库/);
});

test("independent tags bind the distributed plugin to the exact host version", () => {
  const id = packageInfo.distribution.plugins[0];
  const { version } = JSON.parse(
    readFileSync("plugins/" + id + "/plugin.json", "utf8"),
  );
  const ref = "refs/tags/" + pluginTagPrefix(id) + version;
  const result = guard(ref);
  if (!/^\d+\.\d+\.\d+$/.test(version) || !/^v\d+\.\d+\.\d+$/.test(tag)) {
    assert.notEqual(result.status, 0);
    return;
  }
  assert.equal(result.status, 0, result.stderr);
  assert.ok(result.stdout.includes(id + "-" + version + ".mspkg"));
  for (const invalid of [
    ref.replace(tag, tag + ".1"),
    ref.replace("tags/", "heads/"),
    ref.replace(id, "unknown-plugin"),
    ref + "-rc",
    ref + ".0",
  ])
    assert.notEqual(guard(invalid).status, 0);
  assert.notEqual(guard(ref, "example/other").status, 0);
});
