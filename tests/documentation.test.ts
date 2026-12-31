import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { posix } from "node:path";
import test from "node:test";
import ts from "typescript";
import { distributionPlugins } from "../scripts/plugin-catalog";
import { readWebServices } from "../scripts/plugin-web";

const files = new Set(
  execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
    .split("\0")
    .filter(Boolean),
);
const dirs = new Set<string>();
for (const file of files) {
  let dir = posix.dirname(file);
  while (dir !== "." && !dirs.has(dir)) {
    dirs.add(dir);
    dir = posix.dirname(dir);
  }
}
const docs = new Map(
  [...files]
    .filter((file) => file.endsWith(".md") && !file.startsWith("brand/"))
    .map((file) => [file, readFileSync(file, "utf8").replaceAll("\r\n", "\n")]),
);

function pluginServiceNames() {
  const names = new Set<string>();
  for (const file of ["plugins/localServices.ts", "plugins/webServices.ts"]) {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, "utf8"),
      ts.ScriptTarget.Latest,
    );
    for (const node of source.statements) {
      if (
        !ts.isImportDeclaration(node) ||
        !ts.isStringLiteral(node.moduleSpecifier) ||
        !node.moduleSpecifier.text.includes("/server/")
      )
        continue;
      const bindings = node.importClause?.namedBindings;
      if (!bindings || !ts.isNamedImports(bindings)) continue;
      for (const item of bindings.elements) {
        names.add(item.name.text);
        if (item.propertyName) names.add(item.propertyName.text);
      }
    }
  }
  return names;
}

test("documentation uses the product name and leaves plugin details to their owners", () => {
  const index = docs.get("README.md")!;
  const section = index.split("\n## 插件\n")[1]?.split("\n## ")[0].trim();
  assert.ok(section);
  for (const line of section.split("\n"))
    assert.match(
      line,
      /^- \[[^\]]+\]\((?:plugins|examples)\/[^/]+\/README\.md\)$/,
    );
  const plugins = distributionPlugins();
  const { routes, privateHosts } = readWebServices(
    plugins.map(({ manifest }) => manifest.id),
  );
  const identities = new Set([...routes, ...privateHosts]);
  const services = pluginServiceNames();
  for (const { manifest } of plugins) {
    const dir = "plugins/" + manifest.id;
    assert.ok(section.includes("](" + dir + "/README.md)"), dir);
    assert.ok(docs.get(dir + "/README.md")?.includes("](plugin.json)"), dir);
    identities.add(manifest.id);
    identities.add(manifest.name);
    for (const endpoint of manifest.network?.direct ?? [])
      identities.add(new URL(endpoint).hostname);
    for (const license of manifest.assets?.licenses ?? [])
      assert.ok(files.has(dir + "/" + license.file));
  }
  for (const [file, text] of docs) {
    assert.doesNotMatch(text, /matchreel/i, file);
    if (/^(plugins|examples)\/[^/]+\//.test(file)) continue;
    const shared = file === "README.md" ? text.replace(section, "") : text;
    assert.doesNotMatch(shared, /(?:^|[\/(])plugins\/[a-z0-9-]+\//im, file);
    for (const word of shared.match(/[\w$]+/g) ?? [])
      assert.ok(!services.has(word), file + " 引用了 " + word);
    for (const name of identities)
      assert.ok(
        !shared.toLowerCase().includes(name.toLowerCase()),
        file + " 引用了 " + name,
      );
  }
});

function headingIds(body: string) {
  return body
    .split("\n")
    .filter((line) => /^#{1,6} /.test(line))
    .map((line) =>
      line
        .replace(/^#+ /, "")
        .toLowerCase()
        .trim()
        .replace(/[^\p{L}\p{N}_\-\s]/gu, "")
        .replace(/\s/g, "-"),
    );
}

test("relative documentation links and heading anchors resolve in the repository", () => {
  const broken: string[] = [];
  for (const [file, body] of docs) {
    for (const [index, line] of body.split("\n").entries()) {
      for (const [, href] of line.matchAll(
        /(?:\]\(|(?:src|href|srcset)=")([^)"]+)[)"]/g,
      )) {
        if (/^(?:[a-z]+:|#\/|\/\/)/i.test(href)) continue;
        const [path, anchor] = decodeURI(href).split("#");
        const to = path
          ? posix.join(posix.dirname(file), path).replace(/\/$/, "")
          : file;
        if (
          (!files.has(to) && !dirs.has(to)) ||
          (anchor &&
            docs.has(to) &&
            !headingIds(docs.get(to)!).includes(anchor))
        )
          broken.push(file + ":" + (index + 1) + " → " + href);
      }
    }
  }
  assert.deepEqual(broken, []);
});
