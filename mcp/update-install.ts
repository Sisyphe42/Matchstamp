import { execFile } from "node:child_process";
import { lstatSync } from "node:fs";
import {
  mkdir,
  readFile,
  rename,
  rmdir,
  unlink,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { UpdateError } from "./update-release";

function paths(executable: string) {
  const directory = join(
    dirname(executable),
    "." + basename(executable) + ".update",
  );
  const suffix = process.platform === "win32" ? ".exe" : "";
  return {
    directory,
    candidate: join(directory, "candidate" + suffix),
    previous: join(directory, "previous" + suffix),
  };
}

function identity(file: string) {
  try {
    const stat = lstatSync(file, { bigint: true });
    if (stat.isFile())
      return [stat.dev, stat.ino, stat.size, stat.mtimeNs].join(":");
  } catch {
    return;
  }
}

export async function removePrevious(executable: string, expected: string) {
  const { directory, previous } = paths(executable);
  for (let attempt = 0; attempt < 40; attempt++) {
    if (
      !lstatSync(directory, { throwIfNoEntry: false })?.isDirectory() ||
      identity(previous) !== expected
    )
      return;
    try {
      await unlink(previous);
      await rmdir(directory);
      return;
    } catch {
      await delay(250);
    }
  }
  throw new UpdateError("旧程序暂时无法清理，退出后请检查更新目录。");
}

export function desktopInstaller(
  executable: string,
  restart: (version: string, previousId: string) => Promise<void>,
) {
  const original = identity(executable);
  const { directory, candidate, previous } = paths(executable);
  return async (bytes: Buffer, version: string, signal: AbortSignal) => {
    if (!original || original !== identity(executable))
      throw new UpdateError("程序文件已变动，请重新启动 Matchstamp 后再试。");
    try {
      await mkdir(directory, { mode: 0o700 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST")
        throw new UpdateError(
          "更新目录已存在。请先检查是否有其他更新正在运行或需要恢复的旧版。",
        );
      throw new UpdateError(
        "无法写入程序目录，请将 Matchstamp 移到可写目录后重试。",
      );
    }
    let moved = false;
    let replaced = false;
    let committed = false;
    try {
      await writeFile(candidate, bytes, {
        flag: "wx",
        mode: 0o755,
        flush: true,
        signal,
      });
      if (!(await readFile(candidate)).equals(bytes))
        throw new UpdateError("写入更新包时校验失败，请检查磁盘空间。");
      if (process.platform === "darwin") {
        await promisify(execFile)(
          "/usr/bin/codesign",
          ["--verify", "--strict", candidate],
          {
            timeout: 15_000,
            signal,
          },
        ).catch(() => {
          throw new UpdateError("macOS 签名校验失败，已停止安装。");
        });
      }
      signal.throwIfAborted();
      if (identity(executable) !== original)
        throw new UpdateError("程序文件已变动，请重新启动 Matchstamp 后再试。");
      await rename(executable, previous);
      moved = true;
      await rename(candidate, executable);
      replaced = true;
      await restart(version, original);
      committed = true;
    } catch (error) {
      if (moved) {
        try {
          if (replaced) await rename(executable, candidate);
          await rename(previous, executable);
        } catch {
          throw new UpdateError(
            "未能自动恢复。请保留程序旁的更新目录，关闭程序后从 previous 文件恢复旧版。",
          );
        }
      }
      if (error instanceof UpdateError) throw error;
      throw new UpdateError(
        replaced
          ? "新版无法启动，已恢复旧版。请稍后重试。"
          : "无法替换程序，请检查磁盘空间和程序目录的写入权限。",
      );
    } finally {
      if (!committed) {
        await unlink(candidate).catch(() => {});
        await rmdir(directory).catch(() => {});
      }
    }
  };
}
