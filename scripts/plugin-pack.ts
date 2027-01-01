import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { checkAuthoredPlugin, distributionPlugins, examplePath } from "./plugin-catalog";
import { dirname, join, relative, resolve, sep } from "node:path";
import { isSafeRelPath, parseAnyPluginManifest } from "../sdk/v3/manifest";
import {
  DEFAULT_MAX_FILES,
  DEFAULT_MAX_UNCOMPRESSED_BYTES,
  formatSha256Sums,
  packPluginPackage,
  unpackPluginPackage,
} from "../sdk/v3/package";
import {
  buildModulePluginBundle,
  findModuleSourceEntry,
} from "./build-plugin-module";

function parseArgs(argv: string[]): { target: string; outDir: string } {
  let target: string | undefined;
  let outDir = "dist-plugins";
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--out") {
      const next = argv[++i];
      if (!next) throw new Error("缺少 --out 输出目录参数");
      outDir = next;
    } else if (arg.startsWith("--out=")) {
      const value = arg.slice("--out=".length);
      if (!value) throw new Error("缺少 --out 输出目录参数");
      outDir = value;
    } else if (arg.startsWith("-")) {
      throw new Error("未知参数 " + arg);
    } else if (!target) {
      target = arg;
    } else {
      throw new Error("仅支持指定一个插件 ID 或目录路径");
    }
  }
  if (!target) {
    throw new Error("用法: tsx scripts/plugin-pack.ts <pluginIdOrDir> [--out <dir>]");
  }
  return { target, outDir: resolve(outDir) };
}

function resolvePluginDir(target: string): string {
  const direct = resolve(target);
  const candidate = existsSync(direct) ? direct : resolve("plugins", target);
  if (!existsSync(candidate)) {
    throw new Error("找不到插件目录 " + target);
  }
  const stat = lstatSync(candidate);
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    throw new Error("插件路径必须是普通目录，不支持符号链接: " + candidate);
  }
  return candidate;
}

function collectFiles(root: string): Record<string, Uint8Array> {
  const files: Record<string, Uint8Array> = {};
  let fileCount = 0;
  let totalBytes = 0;
  const walk = (dir: string) => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      if (dir === root && root === dirname(examplePath) &&
          ["AGENTS.md", "README.md", "tests"].includes(entry.name)) continue;
      const fullPath = join(dir, entry.name);
      const stat = lstatSync(fullPath);
      if (stat.isSymbolicLink()) {
        throw new Error("不支持打包符号链接: " + fullPath);
      }
      if (stat.isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (!stat.isFile()) {
        throw new Error("不支持打包非常规文件: " + fullPath);
      }
      const rel = relative(root, fullPath).split(sep).join("/");
      if (rel === "plugin.json") continue;
      if (!isSafeRelPath(rel)) {
        throw new Error("文件路径不符合安全规则: " + rel);
      }
      fileCount++;
      if (fileCount > DEFAULT_MAX_FILES) {
        throw new Error(`插件文件数超过上限 ${DEFAULT_MAX_FILES}`);
      }
      if (stat.size > DEFAULT_MAX_UNCOMPRESSED_BYTES) {
        throw new Error(`单文件超过上限 ${DEFAULT_MAX_UNCOMPRESSED_BYTES} 字节: ${rel}`);
      }
      totalBytes += stat.size;
      if (totalBytes > DEFAULT_MAX_UNCOMPRESSED_BYTES) {
        throw new Error(`插件文件总大小超过上限 ${DEFAULT_MAX_UNCOMPRESSED_BYTES} 字节`);
      }
      const raw = readFileSync(fullPath);
      files[rel] = new Uint8Array(raw);
    }
  };
  walk(root);
  return files;
}

function assertNotSymlinkTarget(path: string, label: string) {
  if (!existsSync(path)) return;
  const stat = lstatSync(path);
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new Error(`${label} 不能是符号链接或目录: ${path}`);
  }
}

function readManifest(pluginDir: string) {
  const manifestPath = join(pluginDir, "plugin.json");
  if (!existsSync(manifestPath)) {
    throw new Error("找不到清单文件 " + manifestPath);
  }
  const stat = lstatSync(manifestPath);
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new Error("plugin.json 必须是普通文件");
  }
  const text = new TextDecoder("utf-8", { fatal: true }).decode(
    readFileSync(manifestPath),
  );
  return parseAnyPluginManifest(JSON.parse(text));
}

async function pack({ target, outDir }: ReturnType<typeof parseArgs>, release = false) {
  const pluginDir = resolvePluginDir(release ? resolve("plugins", target) : target);
  const manifest = readManifest(pluginDir);
  checkAuthoredPlugin(manifest);
  if (release && (
    manifest.apiVersion !== 3 || manifest.runtime !== "module" ||
    manifest.id !== target || !manifest.builtin || existsSync(join(pluginDir, manifest.entry))
  )) throw new Error("发布目录必须使用审核过的模块插件源码 " + target);
  const useModuleBuild =
    manifest.apiVersion === 3 &&
    manifest.runtime === "module" &&
    !existsSync(join(pluginDir, manifest.entry)) &&
    Boolean(findModuleSourceEntry(pluginDir));
  const files = useModuleBuild
    ? await buildModulePluginBundle(pluginDir, manifest)
    : collectFiles(pluginDir);
  const packed = await packPluginPackage(manifest, files);
  const selfCheck = await unpackPluginPackage(packed.bytes);
  if (selfCheck.sha256 !== packed.sha256) {
    throw new Error("内存自检 SHA-256 不一致");
  }

  const version =
    "version" in manifest
      ? manifest.version
      : `0.0.0-v${manifest.apiVersion}`;
  const baseName = `${manifest.id}-${version}`;
  const pkgFileName = `${baseName}.mspkg`;
  const sumsFileName = `${baseName}.SHA256SUMS.txt`;

  if (existsSync(outDir)) {
    const outStat = lstatSync(outDir);
    if (outStat.isSymbolicLink() || !outStat.isDirectory()) {
      throw new Error("输出目录必须是普通目录，不支持符号链接: " + outDir);
    }
  } else {
    mkdirSync(outDir, { recursive: true });
  }
  const pkgPath = join(outDir, pkgFileName);
  const sumsPath = join(outDir, sumsFileName);
  assertNotSymlinkTarget(pkgPath, "输出插件包");
  assertNotSymlinkTarget(sumsPath, "输出校验文件");
  writeFileSync(pkgPath, packed.bytes);
  writeFileSync(
    sumsPath,
    formatSha256Sums([{ name: pkgFileName, sha256: packed.sha256 }]),
    "utf8",
  );

  const written = new Uint8Array(readFileSync(pkgPath));
  const verified = await unpackPluginPackage(written);
  if (verified.sha256 !== packed.sha256) {
    throw new Error("回读自检 SHA-256 不一致");
  }

  console.log(
    `已打包 ${pkgPath}（${verified.fileCount} 个文件，包体 ${written.byteLength} 字节，原始合计 ${verified.totalBytes} 字节）`,
  );
  console.log(`校验文件 ${sumsPath}`);
  console.log(`SHA-256 ${verified.sha256}`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 2 && args[0] === "--release") {
    const { distribution } = JSON.parse(readFileSync("package.json", "utf8"));
    if (!distribution.plugins.includes(args[1])) throw new Error("未知发行插件");
    const [{ manifest }] = distributionPlugins([args[1]]);
    await pack({ target: manifest.id, outDir: resolve("dist-plugins") }, true);
  } else if (args.length === 1 && args[0] === "--catalog") {
    for (const { manifest } of distributionPlugins()) {
      await pack({ target: manifest.id, outDir: resolve("dist-plugins") }, true);
    }
  } else {
    await pack(parseArgs(args));
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
