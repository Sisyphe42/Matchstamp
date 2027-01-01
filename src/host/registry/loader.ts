import { diagnostic } from "../../i18n";
import * as React from "react";
import * as ReactDOM from "react-dom";
import * as jsxRuntime from "react/jsx-runtime";
import * as sdkCompat from "../../../sdk/compat";
import * as sdkAnalysis from "../../../sdk/analysis";
import * as sdkV3 from "../../../sdk/v3";
import type { BundledPlugin } from "../../plugins/api";
import {
  base64Encode,
  type GamePluginManifestV3,
  type GamePluginModule,
  type UnpackedPluginPackage,
} from "../../../sdk/v3";
import { adaptV2Plugin } from "../sandbox/adaptV2Plugin";
import { checkHostCompatibility, samePluginAccess } from "./compatibility";

export type HostRuntimeEnv = Readonly<{
  MODE: string;
  LOCAL_SYNC: boolean;
  RUNTIME_MCP: boolean;
  DEV: boolean;
  DEMO_FILMS: readonly string[];
  DEMO_SAMPLES: string;
}>;

export type HostRuntimeShared = {
  React: typeof React;
  ReactDOM: typeof ReactDOM;
  jsxRuntime: typeof jsxRuntime;
  analysis: typeof sdkAnalysis;
  env: HostRuntimeEnv;
  modules: Readonly<Record<string, Record<string, unknown>>>;
};

declare global {
  var __matchstampHostRuntime: HostRuntimeShared | undefined;
}

const extraRuntimeModules = new Map<string, Record<string, unknown>>();

export function registerHostRuntimeModules(
  modules: Readonly<Record<string, Record<string, unknown>>>,
): void {
  for (const [key, mod] of Object.entries(modules)) {
    extraRuntimeModules.set(key, mod);
  }
  if (globalThis.__matchstampHostRuntime) {
    const merged: Record<string, Record<string, unknown>> = {
      ...globalThis.__matchstampHostRuntime.modules,
    };
    for (const [key, mod] of extraRuntimeModules) merged[key] = mod;
    globalThis.__matchstampHostRuntime = Object.freeze({
      ...globalThis.__matchstampHostRuntime,
      modules: Object.freeze(merged),
    });
  }
}

function readHostEnv(): HostRuntimeEnv {
  const hasEnv = typeof import.meta.env !== "undefined";
  return Object.freeze({
    MODE: hasEnv ? String(import.meta.env.MODE ?? "production") : "production",
    LOCAL_SYNC: hasEnv ? Boolean(import.meta.env.LOCAL_SYNC) : false,
    RUNTIME_MCP: hasEnv ? Boolean(import.meta.env.RUNTIME_MCP) : false,
    DEV: hasEnv ? Boolean(import.meta.env.DEV) : false,
    DEMO_FILMS: Object.freeze([] as string[]),
    DEMO_SAMPLES: "",
  });
}

export function installHostRuntime(): HostRuntimeShared {
  if (!globalThis.__matchstampHostRuntime) {
    const modules: Record<string, Record<string, unknown>> = {
      react: React as unknown as Record<string, unknown>,
      "react-dom": ReactDOM as unknown as Record<string, unknown>,
      "react/jsx-runtime": jsxRuntime as unknown as Record<string, unknown>,
      "sdk/compat": sdkCompat as unknown as Record<string, unknown>,
      "sdk/analysis": sdkAnalysis as unknown as Record<string, unknown>,
      "sdk/v3": sdkV3 as unknown as Record<string, unknown>,
    };
    for (const [key, mod] of extraRuntimeModules) {
      modules[key] = mod;
    }
    globalThis.__matchstampHostRuntime = Object.freeze({
      React,
      ReactDOM,
      jsxRuntime,
      analysis: sdkAnalysis,
      env: readHostEnv(),
      modules: Object.freeze(modules),
    });
  }
  return globalThis.__matchstampHostRuntime;
}

export function toBundledSandboxPlugin(
  pkg: UnpackedPluginPackage,
): BundledPlugin {
  const { manifest, files } = pkg;
  if (manifest.apiVersion === 3) {
    if (manifest.runtime !== "sandbox") {
      throw new Error(diagnostic("非沙箱插件不能转换为 iframe 页面包"));
    }
    const documents: Record<string, string> = {};
    for (const tab of manifest.tabs ?? []) {
      const entry = tab.entry;
      if (!entry) continue;
      const bytes = files[entry];
      if (!bytes) throw new Error(diagnostic("缺少页面文件 {0}", entry));
      documents[entry] = base64Encode(bytes);
    }
    const tabs = (manifest.tabs ?? []).map((tab) => ({
      id: tab.id,
      label: tab.label,
      icon: tab.icon,
      hint: tab.hint,
      entry: tab.entry ?? manifest.entry,
      ...(tab.showOnHome !== undefined ? { showOnHome: tab.showOnHome } : {}),
    }));
    return {
      apiVersion: 2,
      ...(manifest.compatibility ? { compatibility: manifest.compatibility } : {}),
      id: manifest.id,
      name: manifest.name,
      ...(manifest.settings ? { settings: manifest.settings } : {}),
      ...(manifest.preferences ? { preferences: manifest.preferences } : {}),
      ...(manifest.guide ? { guide: manifest.guide } : {}),
      ...(tabs.length ? { tabs } : {}),
      ...(manifest.permissions
        ? {
            permissions: manifest.permissions.filter(
              (p): p is "records:read" | "state:write" =>
                p === "records:read" || p === "state:write",
            ),
          }
        : {}),
      documents,
    };
  }
  const documents: Record<string, string> = {};
  for (const tab of manifest.tabs ?? []) {
    const bytes = files[tab.entry];
    if (!bytes) throw new Error(diagnostic("缺少页面文件 {0}", tab.entry));
    documents[tab.entry] = base64Encode(bytes);
  }
  return { ...manifest, documents };
}

function validateLoadedModule(
  loaded: unknown,
  expected: GamePluginManifestV3,
): GamePluginModule {
  if (!loaded || typeof loaded !== "object") {
    throw new Error(diagnostic("模块插件未导出有效对象"));
  }
  const record = loaded as Record<string, unknown>;
  const candidate = (record.default ?? record.plugin ?? record) as GamePluginModule;
  if (!candidate || typeof candidate !== "object" || !candidate.manifest) {
    throw new Error(diagnostic("模块插件缺少 manifest 导出"));
  }
  if (candidate.manifest.id !== expected.id) {
    throw new Error(
      diagnostic("模块插件 ID 不一致：期望 {0}，实际 {1}", expected.id, candidate.manifest.id),
    );
  }
  if (candidate.manifest.version !== expected.version) {
    throw new Error(
      diagnostic("模块插件版本不一致：期望 {0}，实际 {1}", expected.version, candidate.manifest.version),
    );
  }
  if (candidate.manifest.runtime !== expected.runtime ||
      !sdkV3.samePluginCompatibility(candidate.manifest, expected))
    throw new Error(diagnostic("模块导出的运行模式、接口或兼容范围与插件包不一致。"));
  if (!samePluginAccess(expected, candidate.manifest))
    throw new Error(diagnostic("模块导出的权限或联网声明与插件包不一致。"));
  return candidate;
}

export async function stageBundleOnLocalServer(pkg: UnpackedPluginPackage): Promise<void> {
  const manifest = pkg.manifest;
  checkHostCompatibility(manifest);
  if (manifest.apiVersion !== 3) return;
  const files: Record<string, string> = {};
  for (const [path, bytes] of Object.entries(pkg.files)) {
    files[path] = base64Encode(bytes);
  }
  const res = await fetch(
    "/__matchstamp/plugins/bundle/" + encodeURIComponent(manifest.id),
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sha256: pkg.sha256, files }),
    },
  );
  if (!res.ok) {
    throw new Error(diagnostic("无法在本机服务暂存插件脚本"));
  }
}

export async function unstageBundleOnLocalServer(id: string): Promise<void> {
  try {
    await fetch(
      "/__matchstamp/plugins/bundle/" + encodeURIComponent(id),
      { method: "DELETE" },
    );
  } catch {
    // Ignore cleanup errors when server shuts down or offline.
  }
}

export async function loadUnpackedPlugin(
  pkg: UnpackedPluginPackage,
  options: { localServer: boolean },
): Promise<{ module: GamePluginModule; sandbox?: BundledPlugin }> {
  checkHostCompatibility(pkg.manifest);
  if (pkg.manifest.apiVersion !== 3 || pkg.manifest.runtime === "sandbox") {
    const sandbox = toBundledSandboxPlugin(pkg);
    return { module: adaptV2Plugin(sandbox), sandbox };
  }
  installHostRuntime();
  const manifest = pkg.manifest;
  const entryBytes = pkg.files[manifest.entry];
  if (!entryBytes) {
    throw new Error(diagnostic("缺少模块入口文件 {0}", manifest.entry));
  }

  let loaded: unknown;
  if (options.localServer) {
    await stageBundleOnLocalServer(pkg);
    const url =
      "/__matchstamp/plugins/bundle/" +
      encodeURIComponent(manifest.id) +
      "/" +
      encodeURIComponent(pkg.sha256) +
      "/" +
      manifest.entry.split("/").map(encodeURIComponent).join("/");
    try {
      loaded = await import(/* @vite-ignore */ url);
      return { module: validateLoadedModule(loaded, manifest) };
    } catch (error) {
      await unstageBundleOnLocalServer(manifest.id);
      throw error;
    }
  } else {
    const copy = new Uint8Array(entryBytes.byteLength);
    copy.set(entryBytes);
    const blob = new Blob([copy], { type: "text/javascript" });
    const blobUrl = URL.createObjectURL(blob);
    try {
      loaded = await import(/* @vite-ignore */ blobUrl);
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  }
  return { module: validateLoadedModule(loaded, manifest) };
}
