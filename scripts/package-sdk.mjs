import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const tsc = require.resolve("typescript/bin/tsc");
delete process.env.npm_config_allow_scripts;
const npm = process.env.npm_execpath;
const manifest = require("../sdk/package.json");
const tag = "sdk-v" + manifest.version;
if (
  !/^sdk-v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag) ||
  manifest.name !== "@sisyphe42/matchstamp-sdk" ||
  (process.env.SDK_TAG && process.env.SDK_TAG !== tag)
)
  throw new Error("SDK 名称或版本与发行标签不匹配");
const temp = mkdtempSync(join(tmpdir(), "matchstamp-sdk-"));
const output = resolve("dist-sdk");
const stage = join(temp, "package");
const run = (args, cwd = process.cwd()) =>
  execFileSync(process.execPath, args, { cwd, stdio: "inherit" });
try {
  mkdirSync(output, { recursive: true });
  run([
    tsc,
    "-p",
    "sdk/tsconfig.json",
    "--noEmit",
    "false",
    "--declaration",
    "--newLine",
    "lf",
    "--outDir",
    stage,
  ]);
  for (const file of [
    "package.json",
    "README.md",
    "matchstamp.d.ts",
    "runtime.js",
    "LICENSE",
  ]) {
    const source = file === "LICENSE" ? file : join("sdk", file);
    writeFileSync(
      join(stage, file),
      readFileSync(source, "utf8").replaceAll("\r\n", "\n"),
    );
  }
  for (const file of readdirSync(stage, { recursive: true })) {
    if (!/\.(js|d\.ts)$/.test(file)) continue;
    const path = join(stage, file);
    const text = readFileSync(path, "utf8").replace(
      /((?:from\s+|import\()["'])(\.{1,2}\/[^"']+)(["'])/g,
      (_, start, spec, end) =>
        start + (spec.endsWith(".js") ? spec : spec + ".js") + end,
    );
    writeFileSync(path, text);
  }
  const packed = JSON.parse(
    execFileSync(
      process.execPath,
      [npm, "pack", "--json", "--ignore-scripts", "--pack-destination", output],
      { cwd: stage, encoding: "utf8" },
    ),
  )[0];
  if (
    packed.files.some(
      ({ path }) =>
        !/^(LICENSE|README\.md|package\.json|[\w/-]+\.(js|d\.ts))$/.test(path),
    )
  )
    throw new Error("SDK 发布包包含无关文件");
  const tarball = join(output, packed.filename);
  const consumer = join(temp, "consumer");
  mkdirSync(consumer);
  writeFileSync(
    join(consumer, "package.json"),
    JSON.stringify({ private: true, type: "module" }),
  );
  run(
    [
      npm,
      "install",
      "--prefer-offline",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      tarball,
    ],
    consumer,
  );
  for (const pkg of ["@types/react", "csstype"]) {
    const target = join(consumer, "node_modules", pkg);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(resolve("node_modules", pkg), target, { recursive: true });
  }
  const imports = Object.keys(manifest.exports)
    .filter((key) => key !== "./runtime.js" && key !== "./page")
    .map((key) => 'import "' + manifest.name + key.slice(1) + '";')
    .join("\n");
  writeFileSync(join(consumer, "check.mjs"), imports);
  writeFileSync(
    join(consumer, "check.mts"),
    imports +
      '\nimport type { MatchSummary } from "' +
      manifest.name +
      '/page";',
  );
  run(["check.mjs"], consumer);
  run(
    [
      tsc,
      "--strict",
      "--module",
      "NodeNext",
      "--target",
      "ES2022",
      "--noEmit",
      "--noUncheckedSideEffectImports",
      "check.mts",
    ],
    consumer,
  );
  console.log(tag, tarball, packed.integrity);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
