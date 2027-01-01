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
const flow = (name: string) =>
  readFileSync(".github/workflows/" + name + ".yml", "utf8").replaceAll(
    "\r\n",
    "\n",
  );
const shared = flow("publish");
const pluginWorkflow = flow("plugin-release");
const cloudflare = readFileSync(
  ".github/workflows/cloudflare.yml",
  "utf8",
).replaceAll("\r\n", "\n");
const bash =
  process.platform === "win32"
    ? resolve(
        execFileSync("git", ["--exec-path"], { encoding: "utf8" }).trim(),
        "../../../bin/bash.exe",
      )
    : "bash";

function script(step: string, source = workflow) {
  const body = source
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
    const version = env.RELEASE_TAG?.slice(1).replace(/[^a-zA-Z0-9.+-]/g, "");
    const files = env.PLUGIN_FILE
      ? ["demo-1.0.0.mspkg"]
      : [
          "matchstamp.json",
          ...["windows-x64", "macos-arm64", "macos-x64", "web"].map(
            (s) => "Matchstamp-" + version + "-" + s + ".zip",
          ),
        ];
    const sums = files.map((name) => {
      writeFileSync(path(name), name);
      return createHash("sha256").update(name).digest("hex") + "  " + name;
    });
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

test("only hosted Windows runners inspect the native window during desktop tests", () => {
  const ci = flow("ci");
  const start = ci.indexOf("id: webview");
  const desktop = ci.indexOf("run: npm run ci:desktop");
  const scoop = ci.indexOf("run: npm run scoop:test");
  const cleanup = ci.indexOf("if: always() && steps.webview.outcome == 'success'");
  assert.ok(start >= 0 && start < desktop && desktop < scoop && scoop < cleanup);
  const setup = ci.slice(start, desktop);
  assert.match(setup, /if: runner.os == 'Windows' && runner.environment == 'github-hosted'/);
  assert.match(setup, /\$app = 'Matchstamp\.Window\.exe'/);
  assert.match(setup, /SetValue\(\$app, '--remote-debugging-port=0'\)/);
  assert.match(ci.slice(cleanup), /Remove-ItemProperty .* -Name 'Matchstamp\.Window\.exe'/);
  assert.doesNotMatch(readFileSync("scripts/desktop/Window.cs", "utf8"), /remote-debugging-port/);
});

test("release selects one existing tag directly or by manual dispatch on main", () => {
  const target = (tag: string) =>
    script("id: target", tag.startsWith("plugin-") ? pluginWorkflow : workflow);
  const choose = (ref: string, requested: string) =>
    run(target(requested || ref.split("/").at(-1)!), {
      GITHUB_REF: ref,
      GITHUB_REF_TYPE: ref.startsWith("refs/tags/") ? "tag" : "branch",
      GITHUB_REF_NAME: ref.split("/").at(-1)!,
      GITHUB_EVENT_NAME: "workflow_dispatch",
      REQUESTED_TAG: requested,
    });
  for (const tag of ["v1.0.0", "plugin-demo-v1.0.0"]) {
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
  assert.equal(run(target(""), dispatch).outputFile, "name=v1.0.1\n");
  assert.notEqual(run(target(""), { ...dispatch, PUBLISH: "true" }).status, 0);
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
  assert.match(shared, /PUBLISH: \$\{\{ inputs\.publish \}\}/);
  assert.match(write, /contents: write/);
  assert.doesNotMatch(shared, /actions\/checkout|--clobber/);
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
              files="SHA256SUMS.txt"
              if [[ -z "$PLUGIN_FILE" ]]; then
                files+=" Matchstamp-*.zip matchstamp.json"
              else
                files+=" demo-1.0.0.mspkg"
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
        "release edit") [[ "$EXISTING" != edit-error ]] || return 1
          printf '%s\n' "$@" >> "$GITHUB_OUTPUT" ;;
        *) return 1 ;;
      esac
    }
  ` + script("name: Verify assets and create release", shared);

const message = "# Release\n\nMarkdown and `code`";
const plugin = {
  RELEASE_TAG: "plugin-demo-v1.0.0",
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
    /matchstamp.json\nMatchstamp-1.0.0-windows-x64.zip[\s\S]*Matchstamp-1.0.0-web.zip\nSHA256SUMS.txt/,
  );
  assert.doesNotMatch(app.outputFile, /--prerelease|--draft=false|edit|site=/);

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
  assert.doesNotMatch(light.outputFile, /--generate-notes/);
  assert.match(light.outputFile, /web\.zip/);
  const pluginLight = release({ ...preview, ...plugin, PRERELEASE: "false" });
  assert.equal(pluginLight.status, 0, pluginLight.stderr);
  assert.match(pluginLight.outputFile, /独立插件包 demo-1\.0\.0/);
  assert.doesNotMatch(pluginLight.outputFile, /--generate-notes|web\.zip|macOS/);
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
  assert.doesNotMatch(recovery.outputFile, /edit|site=/);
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
    assert.equal(result.outputFile.includes("site="), tag !== preview);
  }
  const fresh = release(publish);
  assert.equal(fresh.status, 0, fresh.stderr);
  assert.match(
    fresh.outputFile,
    /create\n[\s\S]*--draft\n[\s\S]*edit\n[\s\S]*--draft=false/,
  );
  assert.match(fresh.outputFile, /site=v1\.0\.0\n$/);
});

test("invalid or ambiguous inputs never replace a release or publish unverified files", () => {
  for (const failed of [
    release({ EXPECTED_COMMIT: "other" }),
    release({ EXPECTED_OBJECT: "changed" }),
    release({ ...plugin, PLUGIN_FILE: "missing-1.0.0.mspkg" }),
    release({}, "echo corrupt > Matchstamp-1.0.0-web.zip\n"),
    release({}, "rm matchstamp.json\n"),
    ...["published", "duplicate", "error", "edit-error"].map((EXISTING) =>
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

test("both publication paths deploy the release, while a manual check defaults to a dry run", () => {
  assert.match(shared, /site: \$\{\{ steps\.release\.outputs\.site \}\}/);
  assert.match(workflow, /if: needs\.publish\.outputs\.site != ''/);
  assert.match(workflow, /uses: \.\/\.github\/workflows\/cloudflare\.yml/);
  assert.match(workflow, /tag: \$\{\{ needs\.publish\.outputs\.site \}\}/);
  assert.match(
    workflow,
    /commit: \$\{\{ needs\.validate\.outputs\.commit \}\}/,
  );
  assert.match(cloudflare, /release:\n    types: \[published\]/);
  assert.doesNotMatch(cloudflare, /^  (push|pull_request):/m);
  assert.match(cloudflare, /!github\.event\.release\.prerelease/);
  assert.match(
    cloudflare,
    /startsWith\(github\.event\.release\.tag_name, 'v'\)/,
  );
  assert.match(
    cloudflare,
    /deploy:\n +description: .*\n +type: boolean\n +default: false/,
  );
  const [build, deploy] = cloudflare.split("\n  deploy:\n");
  assert.match(
    build,
    /ref: refs\/tags\/\$\{\{ steps\.latest\.outputs\.software \}\}/,
  );
  assert.match(
    build,
    /MATCHSTAMP_SITE_REVISION: \$\{\{ steps\.target\.outputs\.software_commit \}\}/,
  );
  assert.match(
    build,
    /npm run build:web[\s\S]*node e2e\/web\.mjs[\s\S]*--no-bundle --dry-run/,
  );
  assert.doesNotMatch(build, /secrets\.|deployments: write/);
  assert.match(
    deploy,
    /needs: build\n +if: github\.event_name == 'release' \|\| inputs\.commit != '' \|\| inputs\.deploy/,
  );
  assert.match(
    deploy,
    /group: cloudflare-production\n +cancel-in-progress: false/,
  );
  assert.match(deploy, /name: Cloudflare - Production\n +deployment: false/);
  assert.equal(deploy.match(/secrets\.CLOUDFLARE_API_TOKEN/g)?.length, 1);
  assert.match(
    deploy,
    /actions\/checkout@[\s\S]*Recheck published versions[\s\S]*Deploy verified Worker[\s\S]*secrets\.CLOUDFLARE_API_TOKEN[\s\S]*check-site\.mjs --wait[\s\S]*e2e\/web\.mjs[\s\S]*e2e\/video\.mjs[\s\S]*job\.status == 'success'/,
  );
});

function production(overrides: Record<string, string> = {}) {
  const mocks = String.raw`
    gh() {
      case "$1 $2" in
        "api repos/test/repo/releases/latest")
          if [[ -f checked ]]; then echo "$FINAL_LATEST"
          else touch checked; echo "$LATEST"; fi ;;
        "api repos/test/repo/git/ref/tags/$RELEASE_TAG") echo "$FINAL_OBJECT" ;;
        "api --paginate")
          [[ "$3" == "repos/test/repo/commits/$EXPECTED_COMMIT/check-runs?filter=latest&per_page=100" ]] || return 1
          [[ ( "$5" == *'packages / Verify distribution'* || "$5" == *'Verify plugin distribution'* ) && "$5" == *'.conclusion == "success"'* ]] || return 1
          echo "$VERIFIED_PACKAGES" ;;
        "api repos/test/repo/deployments")
          [[ "$*" == *"ref=$RELEASE_TAG -F auto_merge=false"* ]] || return 1
          [[ "$*" == *"-F required_contexts[] "* ]] || return 1
          printf '42\t%s\n' "$DEPLOYED" ;;
        *) return 1 ;;
      esac
    }
    git() {
      case "$*" in
        "rev-parse HEAD") echo revision ;;
        "rev-parse --verify refs/tags/$RELEASE_TAG^{commit}") echo "$TAG_COMMIT" ;;
        "rev-parse --verify refs/tags/$RELEASE_TAG") echo tag-id ;;
        *) return 1 ;;
      esac
    }
    node() {
      [[ "$1" == scripts/check-release.mjs && "$GITHUB_REF" == refs/tags/v1.0.0 ]]
    }
    mkdir -p cli/node_modules/.bin
    printf '%s\n' '#!/usr/bin/env bash' 'echo "$*"' > cli/node_modules/.bin/wrangler
    chmod +x cli/node_modules/.bin/wrangler
  `;
  return run(
    mocks +
      [
        "name: Require the current stable software release",
        "id: target",
        "id: deployment",
        "name: Deploy verified Worker",
      ]
        .map((step) => script(step, cloudflare))
        .join("\n"),
    {
      GITHUB_REPOSITORY: "test/repo",
      RELEASE_TAG: "v1.0.0",
      SOFTWARE_TAG: "v1.0.0",
      LATEST: "v1.0.0",
      FINAL_LATEST: "v1.0.0",
      EXPECTED_COMMIT: "revision",
      TAG_COMMIT: "revision",
      EXPECTED_OBJECT: "tag-id",
      FINAL_OBJECT: "tag-id",
      VERIFIED_COMMIT: "",
      VERIFIED_PACKAGES: "revision",
      DEPLOYED: "revision",
      CLOUDFLARE_ACCOUNT_ID: "account",
      CLOUDFLARE_API_TOKEN: "test",
      ...overrides,
    },
  );
}

test("Cloudflare deploys only the current release with the verified tag, commit and credentials", () => {
  const ok = production();
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(
    ok.outputFile,
    "software=v1.0.0\nsoftware_commit=revision\nobject=tag-id\ncommit=revision\nid=42\n",
  );
  assert.match(
    ok.stdout,
    /deploy --name matchstamp --no-bundle --message Matchstamp v1\.0\.0/,
  );
  const published = production({
    VERIFIED_COMMIT: "revision",
    VERIFIED_PACKAGES: "",
  });
  assert.equal(published.status, 0, published.stderr);
  assert.match(published.stdout, /deploy --name matchstamp/);
  const publishedPlugin = production({ RELEASE_TAG: plugin.RELEASE_TAG });
  assert.equal(publishedPlugin.status, 0, publishedPlugin.stderr);
  assert.match(publishedPlugin.stdout, /deploy --name matchstamp/);
  const invalid: Record<string, string>[] = [
    { RELEASE_TAG: plugin.RELEASE_TAG, LATEST: plugin.RELEASE_TAG },
    { RELEASE_TAG: preview.RELEASE_TAG, LATEST: preview.RELEASE_TAG },
    { RELEASE_TAG: "v1.0.0\nother" },
    { RELEASE_TAG: "v1.0.1", LATEST: "v1.0.1" },
    { LATEST: "v2.0.0" },
    { TAG_COMMIT: "other" },
    { EXPECTED_COMMIT: "other" },
    { FINAL_LATEST: "v2.0.0" },
    { FINAL_OBJECT: "moved" },
    { VERIFIED_PACKAGES: "" },
    { VERIFIED_PACKAGES: "other" },
    { VERIFIED_COMMIT: "other" },
    { DEPLOYED: "other" },
    { CLOUDFLARE_API_TOKEN: "" },
    { CLOUDFLARE_ACCOUNT_ID: "" },
  ];
  for (const overrides of invalid) {
    const denied = production(overrides);
    assert.notEqual(denied.status, 0, JSON.stringify(overrides));
    assert.doesNotMatch(denied.stdout, /deploy --name/);
  }
});

test("software, plugin and SDK release jobs are mutually exclusive", () => {
  const sdk = flow("sdk-release");
  assert.ok(workflow.includes("tags: ['v*']"));
  assert.ok(pluginWorkflow.includes("tags: ['plugin-*-v*']"));
  assert.ok(sdk.includes("tags: ['sdk-v*']"));
  assert.doesNotMatch(workflow, /plugin:pack|packages: write/);
  assert.doesNotMatch(pluginWorkflow, /ci.yml|package:web|packages: write/);
  assert.match(pluginWorkflow, /plugin:pack -- --release/);
  assert.match(pluginWorkflow, /cloudflare.yml/);
  assert.doesNotMatch(sdk, /gh release|cloudflare|contents: write/);
  assert.match(
    sdk,
    /workflow_dispatch' && inputs.publish[\s\S]*packages: write[\s\S]*npm publish/,
  );
  assert.notEqual(
    release(
      {},
      "echo extra > extra.mspkg; sha256sum extra.mspkg >> SHA256SUMS.txt\n",
    ).status,
    0,
  );
  assert.notEqual(
    release(
      plugin,
      "echo extra > extra.zip; sha256sum extra.zip >> SHA256SUMS.txt\n",
    ).status,
    0,
  );
});

test("manual site verification selects the published software and plugin combination", () => {
  const sites = flow("sites");
  assert.match(sites, /refs\/tags\/plugin-/);
  assert.match(sites, /releases\/latest/);
  assert.match(sites, /node tooling\/scripts\/production\.mjs[\s\S]*node scripts\/check-site\.mjs --wait/);
  assert.match(sites, /GITHUB_REF="refs\/tags\/\$SOFTWARE_TAG"/);
  assert.doesNotMatch(sites, /CLOUDFLARE_API_TOKEN/);
});
