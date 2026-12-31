import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

const workflow = readFileSync(
  ".github/workflows/release.yml",
  "utf8",
).replaceAll("\r\n", "\n");
const bash =
  process.platform === "win32"
    ? resolve(
        execFileSync("git", ["--exec-path"], { encoding: "utf8" }).trim(),
        "../../../bin/bash.exe",
      )
    : "bash";

function script(step: string) {
  const body = workflow
    .split("      - " + step + "\n")[1]
    ?.split("        run: |\n")[1]
    ?.match(/^(?:          .*\n?)+/)?.[0];
  assert.ok(body, step);
  return body.replace(/^          /gm, "");
}

function run(body: string, env: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), "matchstamp-release-"));
  try {
    const path = (name: string) => join(dir, name);
    const sums = ["matchstamp.json", "demo-1.0.0.mspkg", "desktop.zip"].map(
      (name) => {
        writeFileSync(path(name), name);
        return createHash("sha256").update(name).digest("hex") + "  " + name;
      },
    );
    writeFileSync(path("SHA256SUMS.txt"), sums.join("\n") + "\n");
    const result = spawnSync(bash, ["--noprofile", "--norc", "-c", body], {
      cwd: dir,
      env: {
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        GITHUB_OUTPUT: "output",
        RUNNER_TEMP: ".",
        ...env,
      },
      encoding: "utf8",
      timeout: 15000,
    });
    assert.ifError(result.error);
    const read = (name: string) =>
      existsSync(path(name))
        ? readFileSync(path(name), "utf8").replaceAll("\r\n", "\n")
        : "";
    return { ...result, outputFile: read("output"), notes: read("release.md") };
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
}

test("release selects one existing tag directly or by manual dispatch on main", () => {
  const target = script("id: target");
  const choose = (ref: string, requested: string) =>
    run(target, {
      GITHUB_REF: ref,
      GITHUB_REF_TYPE: ref.startsWith("refs/tags/") ? "tag" : "branch",
      GITHUB_REF_NAME: ref.split("/").at(-1)!,
      GITHUB_EVENT_NAME: "workflow_dispatch",
      REQUESTED_TAG: requested,
    });
  for (const tag of ["v1.0.0", "plugin-demo-for-v1.0.0-v1.0.0"]) {
    assert.equal(
      choose("refs/tags/" + tag, "").outputFile,
      "name=" + tag + "\n",
    );
    assert.equal(
      choose("refs/heads/main", tag).outputFile,
      "name=" + tag + "\n",
    );
    assert.notEqual(choose("refs/tags/v2.0.0", tag).status, 0);
    assert.notEqual(choose("refs/heads/dev", tag).status, 0);
  }
  for (const invalid of ["", "main", "v1\nname=v2", "v1.0.0/other"])
    assert.notEqual(choose("refs/heads/main", invalid).status, 0);
});

test("release verifies remote notes and assets without a checkout", () => {
  const body =
    `
    if ! command -v sha256sum >/dev/null; then
      sha256sum() { shasum -a 256 "$@"; }
    fi
    gh() {
      case "$1 $2" in
        "api repos/test/repo/git/ref/tags/$RELEASE_TAG") echo "$REMOTE_REF" ;;
        "api repos/test/repo/git/tags/tag-id")
          if [[ "$4" == .message ]]; then printf '%s\\n' "$MESSAGE"
          else echo "commit revision"; fi ;;
        "release create") printf '%s\\n' "$@" > "$GITHUB_OUTPUT" ;;
        *) return 1 ;;
      esac
    }
  ` + script("name: Verify assets and create release");
  const message = "# Release\n\nMarkdown and `code`";
  const publish = (overrides: Record<string, string> = {}, prefix = "") =>
    run(prefix + body, {
      GH_REPO: "test/repo",
      RELEASE_TAG: "v1.0.0",
      EXPECTED_COMMIT: "revision",
      EXPECTED_OBJECT: "tag-id",
      REMOTE_REF: "tag tag-id",
      MESSAGE: message,
      PLUGIN_FILE: "",
      ...overrides,
    });
  const app = publish();
  assert.equal(app.status, 0, app.stderr);
  assert.equal(app.notes.trim(), message);
  assert.match(
    app.outputFile,
    /v1\.0\.0\n--verify-tag\n--notes-file\n\.\/release.md/,
  );
  assert.match(app.outputFile, /desktop.zip\nSHA256SUMS.txt/);
  const plugin = publish({
    RELEASE_TAG: "plugin-demo-for-v1.0.0-v1.0.0",
    PLUGIN_FILE: "demo-1.0.0.mspkg",
  });
  assert.equal(plugin.status, 0, plugin.stderr);
  assert.match(plugin.outputFile, /--latest=false/);
  assert.match(
    plugin.outputFile,
    /--notes-file\n\.\/release.md\ndemo-1.0.0.mspkg\nSHA256SUMS.txt/,
  );
  assert.doesNotMatch(plugin.outputFile, /desktop.zip|matchstamp.json/);
  const light = publish({
    RELEASE_TAG: "v1.0.0-rc.1",
    EXPECTED_OBJECT: "revision",
    REMOTE_REF: "commit revision",
  });
  assert.match(light.outputFile, /--generate-notes/);
  assert.match(light.outputFile, /--prerelease/);
  for (const failed of [
    publish({ EXPECTED_COMMIT: "other" }),
    publish({ EXPECTED_OBJECT: "changed" }),
    publish({}, "echo corrupt > desktop.zip\n"),
  ]) {
    assert.notEqual(failed.status, 0);
    assert.equal(failed.outputFile, "");
  }
});
