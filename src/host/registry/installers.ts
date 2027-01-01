import { diagnostic } from "../../i18n";
import {
  DEFAULT_MAX_COMPRESSED_BYTES,
  DEFAULT_MAX_FILES,
  base64Decode,
  isSafeRelPath,
  packPluginPackage,
  parseAnyPluginManifest,
  unpackPluginPackage,
  type GamePluginManifestV3,
  type UnpackedPluginPackage,
} from "../../../sdk/v3";
import type { GamePlugin } from "../../plugins/api";
import { isBuiltinModuleId } from "./builtins";
import { accessSignature, checkHostCompatibility } from "./compatibility";
import { hasNewerRelease } from "../../updateVersion";
import { catalog, catalogPath, verifyCatalogEntry, type CatalogEntry } from "./catalog";
import {
  deleteInstalledPackage,
  getInstalledPackage,
  replaceInstalledPackage,
  requireRevision,
  saveInstalledPackage,
  type InstalledPluginRecord,
  type PluginRevision,
  type PluginInstallSource,
} from "./store";
import { loadUnpackedPlugin, stageBundleOnLocalServer, unstageBundleOnLocalServer } from "./loader";
import type { Vault } from "../../storage";

export function sanitizeSourceUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    return parsed.origin + parsed.pathname;
  } catch {
    return raw.split(/[?#]/)[0] || undefined;
  }
}

export function approvalSignature(
  manifest: InstallPreview["manifest"],
  dirIdentity: string,
): string {
  return JSON.stringify({
    id: manifest.id,
    api: manifest.apiVersion,
    runtime: manifest.apiVersion === 3 ? manifest.runtime : "sandbox",
    access: accessSignature(manifest),
    compatibility: manifest.compatibility,
    dirIdentity,
  });
}

export function revokePluginReadAccess(draft: Vault, pluginId: string): void {
  if (!draft.plugins) return;
  for (const game of Object.values(draft.plugins)) {
    const saved = game.saved?.[pluginId];
    if (!saved?.personal) continue;
    for (const person of Object.values(saved.personal)) {
      delete person.read;
    }
  }
}

export type InstallPreview = UnpackedPluginPackage & {
  source: Exclude<PluginInstallSource, "builtin">;
  sourceUrl?: string;
  packageBytes: Uint8Array;
  runtime: "module" | "sandbox";
  version: string;
  permissions: string[];
  networkDomains: string[];
  highPrivilege: boolean;
  verification: "release" | "catalog" | "integrity";
  mtimeHash?: string;
  update?: {
    previous: PluginRevision;
    version: string;
    addedPermissions: string[];
    addedDomains: string[];
  };
};

export function requiresSourceTrust(preview: InstallPreview) {
  return preview.highPrivilege && preview.verification === "integrity";
}

function matchesCatalogManifest(
  manifest: InstallPreview["manifest"],
  entry: CatalogEntry,
) {
  return manifest.apiVersion === 3 && manifest.runtime === "module" &&
    manifest.builtin === true && manifest.id === entry.id &&
    manifest.name === entry.name && manifest.version === entry.version;
}

function isLoopbackHost(hostname: string): boolean {
  return (
    hostname === "127.0.0.1" ||
    hostname === "localhost" ||
    hostname === "[::1]"
  );
}

function collectNetworkDomains(
  manifest: GamePlugin | GamePluginManifestV3,
): string[] {
  if (manifest.apiVersion !== 3 || !manifest.network) return [];
  const domains = new Set<string>();
  for (const raw of manifest.network.direct ?? []) {
    try {
      domains.add(new URL(raw).host);
    } catch {
      domains.add(raw);
    }
  }
  for (const proxy of manifest.network.proxy ?? []) {
    try {
      domains.add(new URL(proxy.upstream).host);
    } catch {
      domains.add(proxy.upstream);
    }
  }
  for (const cred of manifest.network.credentials ?? []) {
    try {
      domains.add(new URL(cred.origin).host);
    } catch {
      domains.add(cred.origin);
    }
  }
  return [...domains].sort();
}

export type PluginUpdateTarget = {
  id: string;
  source: PluginInstallSource;
  sourceUrl?: string;
  sha256?: string;
  version: string;
  runtime: InstallPreview["runtime"];
};

export function reviewPluginUpdate(
  candidate: InstallPreview,
  target: PluginUpdateTarget,
  current: InstalledPluginRecord | undefined,
): InstallPreview | undefined {
  checkHostCompatibility(candidate.manifest);
  if (!current || current.id !== target.id || current.sha256 !== target.sha256 ||
      current.source !== target.source || current.sourceUrl !== target.sourceUrl ||
      current.manifest.apiVersion !== 3 || current.manifest.version !== target.version ||
      current.manifest.runtime !== target.runtime)
    throw new Error(diagnostic("插件已变更，请刷新页面后重新检查。"));
  if (candidate.manifest.id !== target.id)
    throw new Error(diagnostic("插件 ID 不一致，已停止更新。"));
  if (candidate.manifest.apiVersion !== 3 || candidate.runtime !== target.runtime)
    throw new Error(diagnostic("插件接口或运行模式已变化，请在插件管理中单独安装。"));
  if (current.manifest.compatibility && !candidate.manifest.compatibility)
    throw new Error(diagnostic("新版插件缺少兼容范围，已停止更新。"));
  if (candidate.source !== "upload" &&
      (candidate.source !== current.source || candidate.sourceUrl !== current.sourceUrl))
    throw new Error(diagnostic("插件来源已变化，请重新安装。"));
  if (candidate.sha256 === current.sha256) return;
  if (candidate.version === target.version)
    throw new Error(diagnostic("插件版本相同但内容不同，已停止更新。请核对来源与版本。"));
  let newer: boolean;
  try {
    newer = hasNewerRelease(target.version, candidate.version);
  } catch {
    throw new Error(diagnostic("检查更新仅支持正式版本，预发布插件请手动安装。"));
  }
  if (!newer) throw new Error(diagnostic("所选插件版本不高于当前版本，已停止更新。"));
  const permissions = new Set<string>(current.manifest.permissions ?? []);
  const domains = new Set(collectNetworkDomains(current.manifest));
  const { id, sha256, source, sourceUrl, updatedAt } = current;
  return {
    ...candidate,
    update: {
      previous: { id, sha256, source, sourceUrl, updatedAt },
      version: target.version,
      addedPermissions: candidate.permissions.filter(p => !permissions.has(p)),
      addedDomains: candidate.networkDomains.filter(d => !domains.has(d)),
    },
  };
}

export async function previewPackageBytes(
  bytes: Uint8Array,
  source: Exclude<PluginInstallSource, "builtin">,
  sourceUrl?: string,
  mtimeHash?: string,
): Promise<InstallPreview> {
  const unpacked = await unpackPluginPackage(bytes);
  const { manifest } = unpacked;
  checkHostCompatibility(manifest);
  const runtime: "module" | "sandbox" =
    manifest.apiVersion === 3 ? manifest.runtime : "sandbox";
  const version =
    manifest.apiVersion === 3
      ? manifest.version
      : `0.0.0-v${manifest.apiVersion}`;
  const permissions = [...(manifest.permissions ?? [])];
  return {
    ...unpacked,
    source,
    sourceUrl: source === "url" ? sanitizeSourceUrl(sourceUrl) : sourceUrl,
    packageBytes: new Uint8Array(bytes),
    runtime,
    version,
    permissions,
    networkDomains: collectNetworkDomains(manifest),
    highPrivilege: runtime === "module",
    verification: (source === "upload" || source === "url") && catalog.some(
      (entry) => entry.bytes === bytes.byteLength && entry.sha256 === unpacked.sha256 &&
        matchesCatalogManifest(manifest, entry),
    ) ? "catalog" : "integrity",
    mtimeHash,
  };
}

export async function previewFromFile(file: File): Promise<InstallPreview> {
  if (file.size > DEFAULT_MAX_COMPRESSED_BYTES) {
    throw new Error(diagnostic("插件包体积超过 32 MiB 上限"));
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  return previewPackageBytes(bytes, "upload");
}

type DirectoryEntryLike = {
  kind: "file" | "directory";
  name: string;
  getFile?: () => Promise<File>;
  values?: () => AsyncIterable<DirectoryEntryLike>;
};

export type DirectoryHandleLike = {
  name: string;
  values: () => AsyncIterable<DirectoryEntryLike>;
};

async function walkDirectoryHandle(
  handle: DirectoryHandleLike,
  prefix: string,
  out: Record<string, Uint8Array>,
  stamp: string[],
  state: { files: number; totalBytes: number },
): Promise<void> {
  for await (const entry of handle.values()) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (!isSafeRelPath(rel)) {
      throw new Error(diagnostic("目录包含非法文件名 {0}", rel));
    }
    if (entry.kind === "directory" && entry.values) {
      await walkDirectoryHandle(
        entry as unknown as DirectoryHandleLike,
        rel,
        out,
        stamp,
        state,
      );
      continue;
    }
    if (entry.kind === "file" && entry.getFile) {
      state.files++;
      if (state.files > DEFAULT_MAX_FILES) {
        throw new Error(diagnostic("目录文件数超过上限"));
      }
      const file = await entry.getFile();
      state.totalBytes += file.size;
      if (state.totalBytes > DEFAULT_MAX_COMPRESSED_BYTES) {
        throw new Error(diagnostic("目录总大小超过 32 MiB 上限"));
      }
      stamp.push(`${rel}:${file.size}:${file.lastModified}`);
      out[rel] = new Uint8Array(await file.arrayBuffer());
    }
  }
}

export async function previewFromDirectoryHandle(
  handle: DirectoryHandleLike,
): Promise<InstallPreview> {
  const files: Record<string, Uint8Array> = {};
  const stamp: string[] = [];
  await walkDirectoryHandle(handle, "", files, stamp, {
    files: 0,
    totalBytes: 0,
  });
  const manifestBytes = files["plugin.json"];
  if (!manifestBytes) {
    throw new Error(diagnostic("所选目录缺少 plugin.json"));
  }
  delete files["plugin.json"];
  let rawManifest: unknown;
  try {
    rawManifest = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(manifestBytes),
    );
  } catch {
    throw new Error(diagnostic("plugin.json 不是有效的 UTF-8 JSON"));
  }
  const manifest = parseAnyPluginManifest(rawManifest);
  const packed = await packPluginPackage(manifest, files);
  const mtimeHash = stamp.sort().join("|");
  return previewPackageBytes(packed.bytes, "dev-sync", handle.name, mtimeHash);
}

export async function directorySnapshotStamp(
  handle: DirectoryHandleLike,
  prefix = "",
): Promise<string> {
  const stamp: string[] = [];
  for await (const entry of handle.values()) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === "directory" && entry.values) {
      stamp.push(
        await directorySnapshotStamp(
          entry as unknown as DirectoryHandleLike,
          rel,
        ),
      );
    } else if (entry.kind === "file" && entry.getFile) {
      const file = await entry.getFile();
      stamp.push(`${rel}:${file.size}:${file.lastModified}`);
    }
  }
  return stamp.filter(Boolean).sort().join("|");
}

export async function syncFromLocalDir(dirPath: string): Promise<InstallPreview> {
  const trimmed = dirPath.trim();
  if (!trimmed) throw new Error(diagnostic("请填写本机插件目录路径"));
  const res = await fetch("/__matchstamp/plugins/dev-sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dir: trimmed }),
  });
  const body = (await res.json().catch(() => null)) as
    | { ok?: boolean; error?: string; packageBase64?: string; mtimeHash?: string }
    | null;
  if (!res.ok || !body?.ok || !body.packageBase64) {
    throw new Error(body?.error || diagnostic("目录同步失败，请检查路径与清单"));
  }
  return previewPackageBytes(
    base64Decode(body.packageBase64),
    "dev-sync",
    trimmed,
    body.mtimeHash,
  );
}

async function readBoundedStream(response: Response): Promise<Uint8Array> {
  const lengthHeader = Number(response.headers.get("content-length") ?? "0");
  if (lengthHeader > DEFAULT_MAX_COMPRESSED_BYTES) {
    await response.body?.cancel();
    throw new Error(diagnostic("远端插件包超过 32 MiB 上限"));
  }
  if (!response.body) {
    throw new Error(diagnostic("远端未返回有效内容"));
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > DEFAULT_MAX_COMPRESSED_BYTES) {
      await reader.cancel();
      throw new Error(diagnostic("远端插件包超过 32 MiB 上限"));
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function previewFromCatalog(
  entry: CatalogEntry,
  update = false,
  signal?: AbortSignal,
): Promise<InstallPreview> {
  const timeout = AbortSignal.timeout(100_000);
  const response = await fetch(update ? catalogPath + "/update" : catalogPath, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: entry.id, ...(update && { sha256: entry.sha256 }) }),
    credentials: "omit",
    redirect: "error",
    mode: "same-origin",
    signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
  }).catch(() => {
    throw new Error(diagnostic("无法连接本机服务，请检查连接后重试。"));
  });
  if (!response.ok) {
    if (update) {
      const body = await response.json().catch(() => null);
      throw new Error(body?.error || diagnostic("无法下载插件更新，请稍后重试。"));
    }
    await response.body?.cancel();
    throw new Error(
      response.status === 422
        ? diagnostic("插件校验失败。请核对发行版本，或上传已核实的插件包。")
        : diagnostic("下载失败。请检查网络和发行版本，或上传本地插件包。"),
    );
  }
  const bytes = await readBoundedStream(response);
  const preview = await previewPackageBytes(bytes, "catalog");
  verifyCatalogEntry(entry, bytes.byteLength, preview.sha256);
  if (!matchesCatalogManifest(preview.manifest, entry))
    throw new Error(diagnostic("插件信息与发行清单不符。"));
  return { ...preview, verification: update ? "release" : "catalog" };
}

export async function previewFromUrl(
  rawUrl: string,
  options: { localServer: boolean; webMode: boolean; signal?: AbortSignal },
): Promise<InstallPreview> {
  if (!options.localServer && !options.webMode) {
    throw new Error(diagnostic("离线单文件版已禁用网络下载，请使用本地上传 .mspkg"));
  }
  const trimmed = rawUrl.trim();
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error(diagnostic("请输入有效的插件包 URL"));
  }
  if (url.username || url.password) {
    throw new Error(diagnostic("插件包 URL 不得包含账号或密码"));
  }
  const allowedHttp =
    options.localServer &&
    url.protocol === "http:" &&
    isLoopbackHost(url.hostname);
  if (url.protocol !== "https:" && !allowedHttp) {
    throw new Error(diagnostic("仅允许通过 HTTPS 下载插件包"));
  }

  const timeout = AbortSignal.timeout(35_000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  if (options.localServer) {
    const res = await fetch("/__matchstamp/plugins/fetch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: url.href }),
      signal,
      credentials: "omit",
      redirect: "error",
    });
    const body = (await res.json().catch(() => null)) as
      | { ok?: boolean; error?: string; packageBase64?: string }
      | null;
    if (!res.ok || !body?.ok || !body.packageBase64) {
      throw new Error(body?.error || diagnostic("下载插件包失败"));
    }
    return previewPackageBytes(
      base64Decode(body.packageBase64),
      "url",
      url.href,
    );
  }

  const response = await fetch(url.href, {
    method: "GET",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    redirect: "error",
    signal,
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(diagnostic("远端返回状态 {0}", response.status));
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("text/html")) {
    await response.body?.cancel();
    throw new Error(diagnostic("远端返回了 HTML 页面，不是有效的 .mspkg 插件包"));
  }
  const bytes = await readBoundedStream(response);
  return previewPackageBytes(bytes, "url", url.href);
}

export type PreparedInstall = {
  record: InstalledPluginRecord;
  loaded: Awaited<ReturnType<typeof loadUnpackedPlugin>>;
};

export async function commitInstall(
  preview: InstallPreview,
  mutateVault: (change: (draft: Vault) => void) => void,
  options: {
    localServer: boolean;
    getVault: () => Vault;
    preservePermissions: boolean;
    sourceTrusted: boolean;
    onInstalled: (prepared: PreparedInstall) => Promise<void> | void;
    onRollback?: () => Promise<void> | void;
  },
): Promise<InstalledPluginRecord> {
  if (requiresSourceTrust(preview) && !options.sourceTrusted)
    throw new Error(diagnostic("请先确认是否信任此插件来源。"));
  if (
    preview.runtime !== "module" &&
    (isBuiltinModuleId(preview.manifest.id) ||
      catalog.some((item) => item.id === preview.manifest.id))
  ) {
    throw new Error(diagnostic("预装模块插件的同名替换包必须使用 module 运行模式"));
  }
  const { localServer, preservePermissions, onInstalled, onRollback } = options;
  checkHostCompatibility(preview.manifest, options.getVault());
  const existing = await getInstalledPackage(preview.manifest.id);
  if (preview.update) requireRevision(existing, preview.update.previous);
  const now = Date.now();
  const safeSourceUrl =
    preview.source === "url"
      ? sanitizeSourceUrl(preview.sourceUrl)
      : preview.sourceUrl;
  const record: InstalledPluginRecord = {
    id: preview.manifest.id,
    manifest: preview.manifest,
    packageBytes: new Uint8Array(preview.packageBytes),
    sha256: preview.sha256,
    source: preview.source,
    ...(safeSourceUrl ? { sourceUrl: safeSourceUrl } : {}),
    installedAt: existing?.installedAt ?? now,
    updatedAt: now,
  };
  let saved = false;
  try {
    const loaded = await loadUnpackedPlugin(preview, { localServer });
    if (preview.update) await replaceInstalledPackage(record, preview.update.previous);
    else await saveInstalledPackage(record);
    saved = true;
    await onInstalled({ record, loaded });
  } catch (error) {
    if (localServer && preview.runtime === "module") {
      await unstageBundleOnLocalServer(record.id);
      const restore = preview.update && !saved
        ? await getInstalledPackage(record.id).catch(() => existing)
        : existing;
      if (restore?.manifest.apiVersion === 3 && restore.manifest.runtime === "module") {
        try {
          const previous = await unpackPluginPackage(restore.packageBytes);
          if (previous.sha256 === restore.sha256 && previous.manifest.id === record.id)
            await stageBundleOnLocalServer(previous);
        } catch {
          // Keep the saved package intact even if the local service went away.
        }
      }
    }
    if (saved) {
      if (existing && preview.update) await replaceInstalledPackage(existing, record);
      else if (existing) await saveInstalledPackage(existing);
      else await deleteInstalledPackage(record.id);
      await onRollback?.();
    }
    if (error instanceof DOMException && error.name === "QuotaExceededError") {
      throw new Error(diagnostic("浏览器存储空间不足，插件未安装。请释放空间后重试。"));
    }
    throw error;
  }
  if (preview.update || !preservePermissions) {
    mutateVault((draft) => revokePluginReadAccess(draft, record.id));
  }
  return record;
}
