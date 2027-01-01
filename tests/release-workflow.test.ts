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
        DRAFT: "false",
        PUBLISH: "false",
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
  const dispatch = {
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_REF_TYPE: "branch",
    GITHUB_REF: "refs/heads/main",
    REQUESTED_TAG: "v1.0.1",
    DRAFT: "true",
  };
  assert.equal(run(target, dispatch).outputFile, "name=v1.0.1\n");
  assert.notEqual(run(target, { ...dispatch, PUBLISH: "true" }).status, 0);
});

test("only the release job writes after successful tag validation and packaging", () => {
  const [read, write] = workflow.split("\n  publish:\n");
  assert.match(
    read,
    /github\.event_name != 'push' \|\| !github\.event\.deleted/,
  );
  assert.doesNotMatch(read, /contents: write/);
  assert.match(write, /needs: \[validate, packages\]/);
  assert.match(
    write,
    /if: github\.event_name == 'push' \|\| inputs\.draft \|\| inputs\.publish/,
  );
  assert.match(write, /PUBLISH: \$\{\{ inputs\.publish \}\}/);
  assert.match(write, /contents: write/);
  assert.doesNotMatch(write, /actions\/checkout|--clobber/);
});

const releaseScript =
  String.raw`
    if ! command -v sha256sum >/dev/null; then
      sha256sum() { shasum -a 256 "$@"; }
    fi
    gh() {
      case "$1 $2" in
        "api repos/test/repo/git/ref/tags/$RELEASE_TAG")
          if [[ "$4" == .object.sha ]]; then echo "$FINAL_OBJECT"
          else echo "$REMOTE_REF"; fi ;;
        "api repos/test/repo/git/tags/tag-id")
          if [[ "$4" == .message ]]; then printf '%s\n' "$MESSAGE"
          else echo "commit revision"; fi ;;
        "api --paginate")
          case "$3" in
            "repos/test/repo/releases?per_page=100")
              [[ "$EXISTING" != error ]] || return 1
              printf 'v0.1.0\t1\tfalse\tfalse\n'
              if [[ "$EXISTING" == published ]]; then
                printf '%s\t42\tfalse\tfalse\n' "$RELEASE_TAG"
              elif [[ -f created || -n "$EXISTING" ]]; then
                printf '%s\t42\ttrue\t%s\n' "$RELEASE_TAG" "$PRERELEASE"
                if [[ "$EXISTING" == duplicate ]]; then
                  printf '%s\t43\ttrue\tfalse\n' "$RELEASE_TAG"
                fi
              fi ;;
            "repos/test/repo/releases/42/assets?per_page=100")
              [[ "$ASSETS" != error ]] || return 1
              files="demo-1.0.0.mspkg SHA256SUMS.txt"
              if [[ -z "$PLUGIN_FILE" ]]; then
                files+=" desktop.zip matchstamp.json"
              else
                [[ $(wc -l < SHA256SUMS.txt) == 1 ]] || return 1
                sha256sum --check --strict SHA256SUMS.txt >/dev/null || return 1
              fi
              for name in $files; do
                digest=$(sha256sum "$name" | cut -d ' ' -f 1)
                state=uploaded
                if [[ "$name" == SHA256SUMS.txt ]]; then
                  case "$ASSETS" in
                    pending) state=starter ;;
                    missing) continue ;;
                    different) digest=wrong ;;
                    extra) printf 'unexpected.zip\tuploaded\tsha256:other\n' ;;
                  esac
                fi
                printf '%s\t%s\tsha256:%s\n' "$name" "$state" "$digest"
              done ;;
            *) return 1 ;;
          esac ;;
        "release create") printf '%s\n' "$@" >> "$GITHUB_OUTPUT"; touch created ;;
        "release edit") printf '%s\n' "$@" >> "$GITHUB_OUTPUT" ;;
        *) return 1 ;;
      esac
    }
  ` + script("name: Verify assets and create release");

const message = "# Release\n\nMarkdown and `code`";
const plugin = {
  RELEASE_TAG: "plugin-demo-for-v1.0.0-v1.0.0",
  PLUGIN_FILE: "demo-1.0.0.mspkg",
};
const preview = {
  RELEASE_TAG: "v1.0.0-rc.1",
  EXPECTED_OBJECT: "revision",
  FINAL_OBJECT: "revision",
  REMOTE_REF: "commit revision",
  PRERELEASE: "true",
};
const publish = { GITHUB_EVENT_NAME: "workflow_dispatch", PUBLISH: "true" };

function release(overrides: Record<string, string> = {}, prefix = "") {
  return run(prefix + releaseScript, {
    GITHUB_EVENT_NAME: "push",
    GH_REPO: "test/repo",
    RELEASE_TAG: "v1.0.0",
    EXPECTED_COMMIT: "revision",
    EXPECTED_OBJECT: "tag-id",
    FINAL_OBJECT: "tag-id",
    REMOTE_REF: "tag tag-id",
    MESSAGE: message,
    PLUGIN_FILE: "",
    EXISTING: "",
    ASSETS: "",
    PRERELEASE: "false",
    ...overrides,
  });
}

test("tag pushes create a draft with the remote notes and verified files", () => {
  const app = release();
  assert.equal(app.status, 0, app.stderr);
  assert.equal(app.notes.trim(), message);
  assert.match(app.outputFile, /v1\.0\.0\n--verify-tag\n--draft\n/);
  assert.match(
    app.outputFile,
    /--title\nMatchstamp v1\.0\.0\n--notes-file\n\.\/release.md/,
  );
  assert.match(
    app.outputFile,
    /matchstamp.json\ndemo-1.0.0.mspkg\ndesktop.zip\nSHA256SUMS.txt/,
  );
  assert.doesNotMatch(app.outputFile, /--prerelease|--draft=false|edit/);

  const module = release(plugin);
  assert.equal(module.status, 0, module.stderr);
  assert.match(module.outputFile, /--draft\n/);
  assert.match(module.outputFile, /--latest=false/);
  assert.match(
    module.outputFile,
    /--notes-file\n\.\/release.md\ndemo-1.0.0.mspkg\nSHA256SUMS.txt/,
  );
  assert.doesNotMatch(module.outputFile, /desktop.zip|matchstamp.json|edit/);

  const light = release(preview);
  assert.equal(light.status, 0, light.stderr);
  assert.match(light.outputFile, /--generate-notes/);
  assert.match(light.outputFile, /--prerelease/);
  assert.doesNotMatch(light.outputFile, /edit/);
});

test("draft retries keep edits and only explicit manual publication promotes a verified draft", () => {
  const retry = release({ EXISTING: "draft" });
  assert.equal(retry.status, 0, retry.stderr);
  assert.equal(retry.outputFile, "");
  const recovery = release({
    GITHUB_EVENT_NAME: "workflow_dispatch",
    DRAFT: "true",
  });
  assert.equal(recovery.status, 0, recovery.stderr);
  assert.match(recovery.outputFile, /--draft\n/);
  assert.doesNotMatch(recovery.outputFile, /edit/);
  assert.doesNotMatch(release({ PUBLISH: "true" }).outputFile, /edit/);

  for (const tag of [{}, plugin, preview]) {
    const result = release({ ...tag, ...publish, EXISTING: "draft" });
    assert.equal(result.status, 0, result.stderr);
    assert.match(
      result.outputFile,
      /^release\nedit\n([^\n]+)\n--draft=false\n--tag\n\1\n--verify-tag\n/,
    );
    assert.doesNotMatch(result.outputFile, /create|--notes|--title/);
    assert.equal(result.outputFile.includes("--latest=false"), tag === plugin);
    assert.equal(result.outputFile.includes("--prerelease"), tag === preview);
  }
  const fresh = release(publish);
  assert.equal(fresh.status, 0, fresh.stderr);
  assert.match(
    fresh.outputFile,
    /create\n[\s\S]*--draft\n[\s\S]*edit\n[\s\S]*--draft=false/,
  );
});

test("invalid or ambiguous inputs never replace a release or publish unverified files", () => {
  for (const failed of [
    release({ EXPECTED_COMMIT: "other" }),
    release({ EXPECTED_OBJECT: "changed" }),
    release({ ...plugin, PLUGIN_FILE: "missing-1.0.0.mspkg" }),
    release({}, "echo corrupt > desktop.zip\n"),
    release({}, "rm matchstamp.json\n"),
    ...["published", "duplicate", "error"].map((EXISTING) =>
      release({ ...publish, EXISTING }),
    ),
    release({ ...publish, EXISTING: "draft", PRERELEASE: "true" }),
    release({ ...publish, EXISTING: "draft", FINAL_OBJECT: "changed" }),
    ...["missing", "extra", "different", "pending", "error"].map((ASSETS) =>
      release({ ...publish, EXISTING: "draft", ASSETS }),
    ),
  ]) {
    assert.notEqual(failed.status, 0, failed.stdout);
    assert.equal(failed.outputFile, "");
  }
  const interrupted = release({ ...publish, ASSETS: "missing" });
  assert.notEqual(interrupted.status, 0);
  assert.match(interrupted.outputFile, /--draft\n/);
  assert.doesNotMatch(interrupted.outputFile, /edit/);
});
