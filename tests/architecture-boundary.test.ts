import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix, relative } from "node:path";
import test from "node:test";
import ts from "typescript";
import { distributionPlugins } from "../scripts/plugin-catalog";

function walkCodeFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkCodeFiles(full));
      continue;
    }
    if (!/\.(?:[cm]?[jt]sx?|css)$/.test(entry.name)) continue;
    results.push(full.replaceAll("\\", "/"));
  }
  return results;
}

function countFiles(dir: string): number {
  let count = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) count += countFiles(full);
    else if (entry.isFile()) count++;
  }
  return count;
}

const roots = [
  "sdk",
  "src",
  "server",
  "mcp",
  "plugins",
  "distribution",
  "api",
  "worker",
  "scripts",
];
const files = [...roots.flatMap(walkCodeFiles), "vite.config.ts"];
const host = new Set(["src", "server", "mcp"]);
const entryPoints: Record<string, string> = {
  "server/localServices.ts": "plugins/localServices",
  "worker/index.ts": "plugins/webServices",
  "scripts/desktop/start.ts": "mcp/launch",
};

function imports(file: string, text: string) {
  const result: string[] = [];
  if (file.endsWith(".css")) {
    for (const [, spec] of text.matchAll(
      /(?:@import\s+(?!url\()|url\(\s*)["']?([^\s'")]+)/g,
    ))
      if (!/^(?:data:|#|https?:)/.test(spec)) result.push(spec);
    return result;
  }
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest);
  function add(node?: ts.Node) {
    if (!node) return;
    if (ts.isStringLiteralLike(node)) result.push(node.text);
    else if (ts.isArrayLiteralExpression(node)) node.elements.forEach(add);
    else if (ts.isTemplateExpression(node)) result.push(node.head.text + "*");
    else if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.PlusToken
    )
      add(node.left);
    else result.push("<dynamic>");
  }
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
      add(node.moduleSpecifier);
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
      add(node.argument.literal);
    if (ts.isExternalModuleReference(node)) add(node.expression);
    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText(source);
      if (
        [
          "import",
          "require",
          "require.resolve",
          "import.meta.glob",
          "import.meta.resolve",
        ].includes(callee)
      )
        add(node.arguments[0]);
    }
    if (
      ts.isNewExpression(node) &&
      node.expression.getText(source) === "URL" &&
      node.arguments?.[1]?.getText(source) === "import.meta.url"
    )
      add(node.arguments[0]);
    ts.forEachChild(node, visit);
  }
  visit(source);
  return result;
}

function permits(file: string, spec: string) {
  if (spec === "<dynamic>")
    return [
      "src/host/registry/loader.ts",
      "scripts/build-plugin-module.ts",
    ].includes(file);
  const [layer, owner] = file.split("/");
  const clean = spec
    .replaceAll("\\", "/")
    .replace(/^!/, "")
    .replace(/[?].*$/, "");
  if (clean.startsWith("#") || clean.startsWith("virtual:"))
    return (
      layer === "src" &&
      ["#matchstamp-version", "virtual:matchstamp-preinstalled"].includes(clean)
    );
  const repoPath = clean.replace(/^(@\/|\/)/, "");
  const root = repoPath.split("/")[0];
  if (
    !clean.startsWith(".") &&
    clean === repoPath &&
    !roots.includes(root) &&
    !["tests", "e2e", "examples", "brand"].includes(root) &&
    !clean.includes("../")
  )
    return true;
  const target = posix
    .normalize(
      clean.startsWith(".") ? posix.join(posix.dirname(file), clean) : repoPath,
    )
    .replace(/\.[cm]?[tj]sx?$/, "");
  const [to, id, folder] = target.split("/");
  if (entryPoints[file] === target) return true;
  if (layer === "sdk") return to === "sdk";
  if (layer === "plugins") {
    if (
      file === "plugins/localServices.ts" ||
      file === "plugins/webServices.ts"
    )
      return (
        to === "plugins" && (folder === "server" || folder === "plugin.json")
      );
    if (to === "sdk")
      return /^sdk\/(?:analysis|(?:v3|compat)(?:\/index)?)$/.test(target);
    if (to !== "plugins" || id !== owner) return false;
    const area = file.split("/")[2];
    if (["tests", "tools", "docs"].includes(folder)) return area === folder;
    if (area === "data") return folder === "data";
    if (area === "model" && ["assets", "ui"].includes(folder)) return false;
    if (area === "assets") return folder === "assets";
    return true;
  }
  if (layer === "api")
    return /^plugins\/[a-z][a-z0-9-]*\/server\/[a-z0-9-]+$/.test(target);
  if (layer === "worker") return to === "worker";
  if (layer === "distribution")
    return to === layer || target === "package.json";
  if (layer === "scripts")
    return (
      ["scripts", "distribution", "sdk"].includes(to) ||
      target === "package.json"
    );
  if (file === "vite.config.ts")
    return (
      ["scripts", "mcp", "server"].includes(to) || target === "package.json"
    );
  if (host.has(layer))
    return (
      (host.has(to) && (layer !== "src" || to === "src")) ||
      ["brand", "distribution", "sdk"].includes(to) ||
      target === "package.json"
    );
  return false;
}

test("runtime, data, SDK and build tools obey the dependency graph", () => {
  const violations = files.flatMap((file) =>
    imports(file, readFileSync(file, "utf8"))
      .filter((spec) => !permits(file, spec))
      .map((spec) => file + " → " + spec),
  );
  assert.deepEqual(violations, []);
});

test("type-only, lazy, glob, style and asset imports cannot bypass isolation", () => {
  const cases = [
    ["sdk/v3/routes.ts", 'export type {Route} from "../../src/routes"'],
    ["sdk/example.d.ts", 'type State = import("../src/model").State'],
    ["src/app.ts", 'import("../plugins/game/ui?raw")'],
    ["src/ui.ts", 'import.meta.glob(["/plugins/*/data/*.json"])'],
    ["src/app.css", '@import "../plugins/game/theme.css";'],
    [
      "src/app.css",
      ".logo { background: url(../plugins/game/assets/icon.png) }",
    ],
    ["scripts/pack.mjs", 'require("../src/core")'],
    ["mcp/launch.ts", 'import "./../scripts/desktop/build"'],
    [
      "plugins/example/index.ts",
      'import type { X } from "../../sdk/v3/private"',
    ],
    ["plugins/example/index.ts", 'import "@/src/model"'],
    ["plugins/example/core.ts", 'import "./tools/gen"'],
    ["plugins/example/core.ts", "import(name)"],
    [
      "plugins/example/core.ts",
      'new URL("../other/data/items.json", import.meta.url)',
    ],
    ["plugins/example/data/table.ts", 'import "../core"'],
  ];
  for (const [file, code] of cases) {
    const specs = imports(file, code);
    assert.equal(specs.length, 1, code);
    assert.equal(permits(file, specs[0]), false, code);
  }
});

test("plugin identities and providers stay out of shared code", () => {
  const forbidden = [
    "BlitzMain",
    "DFP_GBZY7",
    "stat.ink",
    "splashcat",
    "sendou",
    "splatoon",
    "斯普拉遁",
    "ink-mode",
    ...distributionPlugins().flatMap(({ manifest }) => [
      manifest.name,
      manifest.id,
    ]),
  ];
  for (const file of files.filter(
    (file) => !file.startsWith("plugins/") && !file.startsWith("api/"),
  )) {
    let text = readFileSync(file, "utf8");
    if (file === "sdk/compat/games.ts")
      text = text.replace('export const defaultGameId = "splatoon3";', "");
    for (const token of forbidden)
      assert.equal(
        text.toLowerCase().includes(token.toLowerCase()),
        false,
        file + " 引用了 " + token,
      );
  }
});

test("legacy record fields stay confined to migration and existing readers", () => {
  const readers = new Set([
    "src/host/vault/migrate.ts",
    "src/mediaRefs.ts",
    "src/games.ts",
    "src/reviews.ts",
    "src/ReviewList.tsx",
  ]);
  for (const file of files.filter(
    (file) => !file.startsWith("plugins/") && !readers.has(file),
  ))
    assert.doesNotMatch(readFileSync(file, "utf8"), /\.coops\b/, file);
});

test("distribution plugins must be explicitly selected by a unique, safe id", () => {
  assert.deepEqual(distributionPlugins([]), []);
  assert.throws(() => distributionPlugins([".."]), /标识/);
  assert.throws(() => distributionPlugins(["example", "example"]), /重复/);
  for (const { manifest } of distributionPlugins()) {
    assert.equal(manifest.runtime, "module");
    assert.equal(manifest.builtin, true);
  }
});

for (const { dir: pluginDir, manifest } of distributionPlugins()) {
  test(manifest.id + " assets match the plugin manifest", () => {
    for (const font of manifest.assets?.fonts ?? []) {
      const full = join(pluginDir, font.src);
      assert.equal(
        existsSync(full) && statSync(full).isFile(),
        true,
        `缺少字体: ${full}`,
      );
    }
    for (const imageGroup of manifest.assets?.images ?? []) {
      const full = join(pluginDir, imageGroup.dir);
      assert.equal(
        existsSync(full) && statSync(full).isDirectory(),
        true,
        `缺少图库目录: ${full}`,
      );
      assert.equal(
        countFiles(full),
        imageGroup.count,
        `${relative(process.cwd(), full)} 文件数量与清单不一致`,
      );
    }
    for (const license of manifest.assets?.licenses ?? []) {
      const full = join(pluginDir, license.file);
      assert.equal(
        existsSync(full) && statSync(full).isFile(),
        true,
        `缺少版权文件: ${full}`,
      );
    }
  });
}
