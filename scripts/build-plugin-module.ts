import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { build as esbuild } from "esbuild";
import ts from "typescript";
import { build as viteBuild, type Plugin } from "vite";
import {
  isSafeRelPath,
  type GamePluginManifestV3,
} from "../sdk/v3/manifest";

const REPO_ROOT = resolve(import.meta.dirname, "..");

const SHARED_PACKAGE_KEYS = new Set([
  "react",
  "react-dom",
  "react/jsx-runtime",
]);

const SHARED_REPO_MODULES: Readonly<Record<string, string>> = {
  "sdk/analysis": "sdk/analysis.ts",
  "sdk/v3": "sdk/v3/index.ts",
  "src/Modal": "src/Modal.tsx",
  "src/HighlightLibrary": "src/HighlightLibrary.tsx",
  "src/LicenseNotice": "src/LicenseNotice.tsx",
  "src/ReviewList": "src/ReviewList.tsx",
  "src/ai/context": "src/ai/context.ts",
  "src/bulk": "src/bulk.ts",
  "src/community": "src/community.tsx",
  "src/communityHost": "src/communityHost.ts",
  "src/core": "src/core.ts",
  "src/games": "src/games.ts",
  "src/highlights": "src/highlights.ts",
  "src/labels": "src/labels.ts",
  "src/mediaCore": "src/mediaCore.ts",
  "src/pages": "src/pages.ts",
  "src/reviews": "src/reviews.ts",
  "src/videoSignals": "src/videoSignals.ts",
  "src/webCredentials": "src/webCredentials.ts",
};

const JS_IDENT_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const JS_RESERVED = new Set([
  "default",
  "break",
  "case",
  "catch",
  "class",
  "const",
  "continue",
  "debugger",
  "delete",
  "do",
  "else",
  "enum",
  "export",
  "extends",
  "false",
  "finally",
  "for",
  "function",
  "if",
  "import",
  "in",
  "instanceof",
  "new",
  "null",
  "return",
  "super",
  "switch",
  "this",
  "throw",
  "true",
  "try",
  "typeof",
  "var",
  "void",
  "while",
  "with",
  "as",
  "implements",
  "interface",
  "let",
  "package",
  "private",
  "protected",
  "public",
  "static",
  "yield",
  "await",
]);

function isWithinDir(filePath: string, dirPath: string): boolean {
  const rel = relative(dirPath, filePath);
  return rel === "" || (!rel.startsWith("..") && !rel.includes(":"));
}

function assertNoSymlinks(dir: string): void {
  const stat = lstatSync(dir);
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    throw new Error("插件目录不能是符号链接: " + dir);
  }
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const full = join(dir, entry.name);
    const entryStat = lstatSync(full);
    if (entryStat.isSymbolicLink()) {
      throw new Error("插件源码目录不得包含符号链接: " + full);
    }
    if (entryStat.isDirectory()) assertNoSymlinks(full);
  }
}

function collectValueExportsWithChecker(
  files: Readonly<Record<string, string>>,
): Map<string, { named: string[]; hasDefault: boolean }> {
  const absFiles = Object.entries(files).map(([key, rel]) => ({
    key,
    abs: resolve(join(REPO_ROOT, rel)),
  }));
  const program = ts.createProgram(
    absFiles.map((item) => item.abs),
    {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      jsx: ts.JsxEmit.ReactJSX,
      allowJs: true,
      skipLibCheck: true,
      noEmit: true,
    },
  );
  const checker = program.getTypeChecker();
  const result = new Map<string, { named: string[]; hasDefault: boolean }>();
  for (const { key, abs } of absFiles) {
    const sf = program.getSourceFile(abs);
    if (!sf) {
      throw new Error("无法解析共享宿主模块: " + abs);
    }
    const sym = checker.getSymbolAtLocation(sf);
    const named = new Set<string>();
    let hasDefault = false;
    if (sym) {
      for (const exp of checker.getExportsOfModule(sym)) {
        const target =
          exp.flags & ts.SymbolFlags.Alias
            ? checker.getAliasedSymbol(exp)
            : exp;
        const isValue = (target.flags & ts.SymbolFlags.Value) !== 0;
        if (!isValue) continue;
        const name = exp.getName();
        if (name === "default") {
          hasDefault = true;
        } else if (JS_IDENT_RE.test(name) && !JS_RESERVED.has(name)) {
          named.add(name);
        }
      }
    }
    result.set(key, {
      named: [...named].sort(),
      hasDefault,
    });
  }
  return result;
}

function normalizeRepoModuleKey(absPath: string): string | undefined {
  const rel = relative(REPO_ROOT, absPath).replaceAll("\\", "/");
  if (rel.startsWith("..")) return undefined;
  const stripped = rel.replace(/\.(?:ts|tsx|js|jsx|mjs)$/, "");
  if (stripped === "sdk/v3/index") return "sdk/v3";
  if (Object.hasOwn(SHARED_REPO_MODULES, stripped)) return stripped;
  return undefined;
}

function createHostRuntimeVirtualPlugin(
  exportMap: Map<string, { named: string[]; hasDefault: boolean }>,
  allowedRoots: readonly string[],
): Plugin {
  const prefix = "\0host-runtime:";
  return {
    name: "matchstamp-host-runtime",
    enforce: "pre",
    resolveId(source, importer) {
      if (SHARED_PACKAGE_KEYS.has(source)) {
        return prefix + source;
      }
      if (
        importer &&
        !importer.startsWith("\0") &&
        source.startsWith(".")
      ) {
        const abs = resolve(dirname(importer), source);
        const key = normalizeRepoModuleKey(abs);
        if (key) return prefix + key;
      }
      return null;
    },
    load(id) {
      if (!id.startsWith(prefix)) {
        if (!id.startsWith("\0")) {
          const clean = id.split("?")[0];
          if (existsSync(clean) && statSync(clean).isFile()) {
            const real = realpathSync(clean);
            if (!allowedRoots.some((root) => isWithinDir(real, root))) {
              throw new Error("禁止打包插件目录以外的文件: " + clean);
            }
          }
        }
        return null;
      }
      const key = id.slice(prefix.length);
      const info = exportMap.get(key);
      if (!info) {
        throw new Error("未登记的宿主共享模块: " + key);
      }
      const lines = [
        `const __msMod = globalThis.__matchstampHostRuntime?.modules?.[${JSON.stringify(key)}];`,
        `if (!__msMod) throw new Error("宿主运行时缺少共享模块: " + ${JSON.stringify(key)});`,
      ];
      if (SHARED_PACKAGE_KEYS.has(key)) {
        lines.push(
          `export default (Object.prototype.hasOwnProperty.call(__msMod, "default") ? __msMod.default : __msMod);`,
        );
      } else if (info.hasDefault) {
        lines.push(`export default __msMod.default;`);
      }
      for (const name of info.named) {
        if (!JS_IDENT_RE.test(name) || JS_RESERVED.has(name)) continue;
        lines.push(`export const ${name} = __msMod[${JSON.stringify(name)}];`);
      }
      return lines.join("\n");
    },
  };
}

async function buildExportMap(): Promise<
  Map<string, { named: string[]; hasDefault: boolean }>
> {
  const map = new Map<string, { named: string[]; hasDefault: boolean }>();
  for (const pkg of SHARED_PACKAGE_KEYS) {
    const mod = (await import(pkg)) as Record<string, unknown>;
    const named = new Set<string>();
    for (const key of Object.keys(mod)) {
      if (key === "__esModule" || key === "default") continue;
      if (JS_IDENT_RE.test(key) && !JS_RESERVED.has(key)) named.add(key);
    }
    if (
      mod.default &&
      typeof mod.default === "object"
    ) {
      for (const key of Object.keys(mod.default as Record<string, unknown>)) {
        if (key === "__esModule" || key === "default") continue;
        if (JS_IDENT_RE.test(key) && !JS_RESERVED.has(key)) named.add(key);
      }
    }
    map.set(pkg, {
      named: [...named].sort(),
      hasDefault: true,
    });
  }
  const checked = collectValueExportsWithChecker(SHARED_REPO_MODULES);
  for (const [key, value] of checked) {
    map.set(key, value);
  }
  return map;
}

function assertInlinedCss(cssText: string): void {
  const urlRe = /url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi;
  let match: RegExpExecArray | null;
  while ((match = urlRe.exec(cssText)) !== null) {
    const raw = match[2].trim();
    if (!raw || raw.startsWith("data:") || raw.startsWith("#") || raw.startsWith("blob:")) {
      continue;
    }
    throw new Error("插件样式包含未内联的外部资源引用: " + raw);
  }
}

export function findModuleSourceEntry(pluginDir: string): string | undefined {
  for (const candidate of ["index.ts", "index.tsx"]) {
    const full = join(pluginDir, candidate);
    if (!existsSync(full)) continue;
    const stat = lstatSync(full);
    if (stat.isSymbolicLink()) {
      throw new Error("模块插件入口不能是符号链接: " + full);
    }
    if (stat.isFile()) return full;
  }
  return undefined;
}

export async function buildModulePluginBundle(
  pluginDir: string,
  manifest: GamePluginManifestV3,
): Promise<Record<string, Uint8Array>> {
  assertNoSymlinks(pluginDir);
  const sourceEntry = findModuleSourceEntry(pluginDir);
  if (!sourceEntry) {
    throw new Error("找不到模块插件源码入口 (index.ts / index.tsx): " + pluginDir);
  }
  const realPluginDir = realpathSync(pluginDir);
  const allowedRoots = [realPluginDir];
  const repoNodeModules = join(REPO_ROOT, "node_modules");
  if (existsSync(repoNodeModules)) allowedRoots.push(realpathSync(repoNodeModules));
  const tempOut = mkdtempSync(join(tmpdir(), "matchstamp-plugin-build-"));
  try {
    const exportMap = await buildExportMap();
    await viteBuild({
      root: pluginDir,
      configFile: false,
      envDir: false,
      publicDir: false,
      logLevel: "warn",
      base: "./",
      plugins: [createHostRuntimeVirtualPlugin(exportMap, allowedRoots), react()],
      define: {
        "import.meta.env.MODE": "globalThis.__matchstampHostRuntime.env.MODE",
        "import.meta.env.LOCAL_SYNC":
          "globalThis.__matchstampHostRuntime.env.LOCAL_SYNC",
        "import.meta.env.RUNTIME_MCP":
          "globalThis.__matchstampHostRuntime.env.RUNTIME_MCP",
        "import.meta.env.DEV": "globalThis.__matchstampHostRuntime.env.DEV",
        "import.meta.env.DEMO_FILMS":
          "globalThis.__matchstampHostRuntime.env.DEMO_FILMS",
        "import.meta.env.DEMO_SAMPLES":
          "globalThis.__matchstampHostRuntime.env.DEMO_SAMPLES",
        "import.meta.env": "globalThis.__matchstampHostRuntime.env",
      },
      build: {
        outDir: tempOut,
        emptyOutDir: true,
        target: "es2022",
        cssCodeSplit: false,
        assetsInlineLimit: 100 * 1024 * 1024,
        minify: "esbuild",
        lib: {
          entry: sourceEntry,
          formats: ["es"],
          fileName: () => "inner.js",
        },
        rollupOptions: {
          output: {
            inlineDynamicImports: true,
            assetFileNames: (info) =>
              info.names?.[0]?.endsWith(".css") ? "style.css" : "[name][extname]",
          },
        },
      },
    });

    const outFiles = readdirSync(tempOut);
    const innerJsPath = join(tempOut, "inner.js");
    if (!existsSync(innerJsPath)) {
      throw new Error("插件构建未输出 inner.js");
    }
    const cssName = outFiles.find((name) => name.endsWith(".css"));
    const cssText = cssName ? readFileSync(join(tempOut, cssName), "utf8") : "";
    if (cssText) assertInlinedCss(cssText);

    const licenseFiles: Record<string, Uint8Array> = {};
    const licensePayloads: { id: string; text: string }[] = [];
    for (const lic of manifest.assets?.licenses ?? []) {
      if (!isSafeRelPath(lic.file)) {
        throw new Error("许可文件路径不安全: " + lic.file);
      }
      const licPath = join(pluginDir, lic.file);
      if (!existsSync(licPath)) {
        throw new Error("找不到声明的许可文件: " + lic.file);
      }
      const licStat = lstatSync(licPath);
      if (licStat.isSymbolicLink() || !licStat.isFile()) {
        throw new Error("声明的许可文件必须是普通文件且不能是符号链接: " + lic.file);
      }
      const realLic = realpathSync(licPath);
      if (!isWithinDir(realLic, realPluginDir)) {
        throw new Error("声明的许可文件越出插件目录: " + lic.file);
      }
      const text = new TextDecoder("utf-8", { fatal: true })
        .decode(readFileSync(realLic))
        .replaceAll("\r\n", "\n");
      licenseFiles[lic.file] = new TextEncoder().encode(text);
      licensePayloads.push({
        id: lic.templateId ?? manifest.id + "-licenses",
        text,
      });
    }

    const styleId = "matchstamp-plugin-style-" + manifest.id;
    const wrapperSource = `
import rawPlugin from "./inner.js";

const PLUGIN_ID = ${JSON.stringify(manifest.id)};
const STYLE_ID = ${JSON.stringify(styleId)};
const CSS_TEXT = ${JSON.stringify(cssText)};
const LICENSES = ${JSON.stringify(licensePayloads)};
const mountedTokens = new Set();

function nextMountToken() {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2) + "-" + Math.random().toString(36).slice(2);
}

function injectAssets(token) {
  if (typeof document === "undefined") return;
  if (CSS_TEXT) {
    let styleEl = document.getElementById(STYLE_ID);
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = STYLE_ID;
      document.head.appendChild(styleEl);
    }
    styleEl.setAttribute("data-matchstamp-plugin", PLUGIN_ID);
    styleEl.setAttribute("data-matchstamp-mount-token", token);
    if (styleEl.textContent !== CSS_TEXT) styleEl.textContent = CSS_TEXT;
  }
  for (const item of LICENSES) {
    if (!item.id) continue;
    const existing = document.getElementById(item.id);
    if (existing) {
      if (existing.getAttribute("data-matchstamp-plugin") === PLUGIN_ID) {
        existing.setAttribute("data-matchstamp-mount-token", token);
      }
      continue;
    }
    const tmpl = document.createElement("template");
    tmpl.id = item.id;
    tmpl.setAttribute("data-matchstamp-plugin", PLUGIN_ID);
    tmpl.setAttribute("data-matchstamp-mount-token", token);
    tmpl.content.append(document.createTextNode(item.text));
    document.body.appendChild(tmpl);
  }
}

function removeAssets(token) {
  if (typeof document === "undefined") return;
  const styleEl = document.getElementById(STYLE_ID);
  if (styleEl && styleEl.getAttribute("data-matchstamp-mount-token") === token) {
    styleEl.remove();
  }
  for (const item of LICENSES) {
    const tmpl = document.getElementById(item.id);
    if (tmpl && tmpl.getAttribute("data-matchstamp-mount-token") === token) {
      tmpl.remove();
    }
  }
}

const wrappedPlugin = {
  ...rawPlugin,
  async mount(ctx) {
    const token = nextMountToken();
    mountedTokens.add(token);
    injectAssets(token);
    let cleanup;
    try {
      cleanup = rawPlugin.mount ? await rawPlugin.mount(ctx) : undefined;
    } catch (error) {
      mountedTokens.delete(token);
      removeAssets(token);
      throw error;
    }
    return () => {
      try {
        if (typeof cleanup === "function") cleanup();
      } finally {
        mountedTokens.delete(token);
        removeAssets(token);
      }
    };
  },
  async dispose() {
    const tokens = [...mountedTokens];
    mountedTokens.clear();
    try {
      if (rawPlugin.dispose) await rawPlugin.dispose();
    } finally {
      for (const token of tokens) {
        removeAssets(token);
      }
    }
  },
};

export default wrappedPlugin;
`;
    const wrapped = await esbuild({
      stdin: {
        contents: wrapperSource,
        resolveDir: tempOut,
        sourcefile: "plugin-entry.js",
      },
      bundle: true,
      format: "esm",
      target: "es2022",
      minify: true,
      write: false,
      legalComments: "none",
    });

    const outputBytes = wrapped.outputFiles?.[0]?.contents;
    if (!outputBytes || !outputBytes.byteLength) {
      throw new Error("插件封装输出为空");
    }
    return {
      [manifest.entry]: new Uint8Array(outputBytes),
      ...licenseFiles,
    };
  } finally {
    rmSync(tempOut, { recursive: true, force: true });
  }
}
