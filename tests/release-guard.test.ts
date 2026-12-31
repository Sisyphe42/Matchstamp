import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import packageInfo from "../package.json" with { type: "json" };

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
