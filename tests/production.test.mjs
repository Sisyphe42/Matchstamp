import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { composeProduction, selectProduction } from "../scripts/production.mjs";

const app = { version: "1.3.0", distribution: { plugins: ["one", "two"] } };
const stable = (tag_name, ...names) => ({
  tag_name,
  draft: false,
  prerelease: false,
  assets: names.map((name) => ({ name, state: "uploaded" })),
});
const software = stable("v1.3.0");
const plugin = (id, version) =>
  stable(
    "plugin-" + id + "-v" + version,
    id + "-" + version + ".mspkg",
    "SHA256SUMS.txt",
  );
const manifest = (tag, id) => ({
  id,
  name: id,
  version: tag.startsWith("plugin-") ? tag.split("-v")[1] : "1.0.0",
  apiVersion: 3,
  runtime: "module",
  builtin: true,
  compatibility: {
    vaultVersions: tag.endsWith("8.0.0") ? [99] : [2],
    minHost: tag.endsWith("9.0.0") ? "2.0.0" : "1.0.0",
  },
});
test("production uses the latest compatible release for each plugin independently", () => {
  const releases = [
    software,
    plugin("one", "1.9.0"),
    plugin("one", "1.10.0"),
    plugin("two", "2.0.0"),
    { ...plugin("two", "4.0.0"), draft: true },
    { ...plugin("two", "5.0.0"), prerelease: true },
    plugin("one", "9.0.0"),
    plugin("one", "8.0.0"),
    plugin("other", "3.0.0"),
  ];
  assert.deepEqual(
    selectProduction(app, releases, manifest).map((p) => p.tag),
    ["plugin-one-v1.10.0", "plugin-two-v2.0.0"],
  );
  assert.throws(() => selectProduction(app, releases.slice(1), manifest));
  assert.throws(() => selectProduction(app, [software], manifest));
  assert.throws(() =>
    selectProduction(app, releases, (tag, id) => ({
      ...manifest(tag, id),
      id: "wrong",
    })),
  );
});
test("only a historical release with a plugin attachment can supply the old bundled version", () => {
  const legacy = stable("v1.3.0", "one-1.0.0.mspkg");
  const releases = [legacy, plugin("two", "3.0.0")];
  assert.deepEqual(
    selectProduction(app, releases, manifest).map((p) => p.tag),
    ["v1.3.0", "plugin-two-v3.0.0"],
  );
  assert.throws(() => selectProduction(app, [software, releases[1]], manifest));
});

test("a plugin release must contain just its package and checksum", () => {
  const one = plugin("one", "1.2.3");
  const two = plugin("two", "2.2.2");
  for (const assets of [
    one.assets.slice(0, 1),
    [...one.assets, { name: "web.zip", state: "uploaded" }],
    one.assets.map((a) => ({ ...a, state: "new" })),
  ])
    assert.throws(() =>
      selectProduction(app, [software, { ...one, assets }, two], manifest),
    );
  assert.throws(() => selectProduction(app, [software, one, two], manifest, 3));
});

test("software and plugin events restore the same component trees and refuse stale sources", (t) => {
  const work = mkdtempSync(join(tmpdir(), "matchstamp-composition-"));
  t.after(() => rmSync(work, { force: true, recursive: true, maxRetries: 4 }));
  const repo = "example/project";
  const git = (...args) =>
    execFileSync(
      "git",
      [
        "-C",
        work,
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=test@example.invalid",
        ...args,
      ],
      { encoding: "utf8" },
    ).trim();
  git("init", "--quiet", "-b", "fixtures");
  const save = (file, value) => writeFileSync(join(work, file), value);
  const read = (file) => readFileSync(join(work, file), "utf8");
  const releases = [software, plugin("one", "2.0.0"), plugin("two", "1.6.0")];
  for (const { tag_name: tag } of releases) {
    save("host", tag);
    for (const id of app.distribution.plugins) {
      mkdirSync(join(work, "plugins", id), { recursive: true });
      save("plugins/" + id + "/plugin.json", JSON.stringify(manifest(tag, id)));
      save("plugins/" + id + "/source", tag);
    }
    git("add", "--", "host", "plugins");
    assert.ok(git("status", "--porcelain").includes("host"));
    assert.ok(git("diff", "--staged", "--name-only").includes("host"));
    const tree = git("write-tree");
    const commit = git(
      "commit-tree",
      tree,
      "-m",
      "test: prepare component fixture",
    );
    git("tag", tag, commit);
  }
  git(
    "restore",
    "--source=refs/tags/v1.3.0",
    "--staged",
    "--worktree",
    "--",
    ".",
  );
  git("switch", "--quiet", "--detach", "v1.3.0");
  const run = (tool, ...args) => {
    if (tool === "git") return git(...args);
    assert.equal(tool, "gh");
    assert.equal(args[0], "api");
    if (args.includes("--paginate"))
      return JSON.stringify([releases.slice(0, 1), releases.slice(1)]);
    const tag = args[1].split("/").at(-1);
    return git("rev-parse", "refs/tags/" + tag);
  };
  const args = {
    app: { ...app, distribution: { ...app.distribution, repository: repo } },
    repo,
    software: "v1.3.0",
    event: "plugin-one-v2.0.0",
    run,
  };
  const expected = composeProduction(args);
  assert.equal(read("host"), "v1.3.0");
  assert.equal(read("plugins/one/source"), "plugin-one-v2.0.0");
  assert.equal(read("plugins/two/source"), "plugin-two-v1.6.0");
  assert.equal(
    composeProduction({ ...args, event: "v1.3.0", expected }),
    expected,
  );
  assert.throws(
    () => composeProduction({ ...args, event: "sdk-v3.0.0" }),
    /触发版本/,
  );
  assert.throws(
    () => composeProduction({ ...args, expected: "[]" }),
    /版本已变化/,
  );
  assert.throws(
    () =>
      composeProduction({
        ...args,
        run: (tool, ...args) =>
          tool === "gh" && args.includes("--jq")
            ? "changed"
            : run(tool, ...args),
      }),
    /标签已移动/,
  );
});
