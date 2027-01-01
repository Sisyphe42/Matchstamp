import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { unzipSync } from "fflate";
import {
  checkExecutable,
  type DesktopTarget,
} from "../../distribution/platform";

const webview = "1.0.4078.44";
const sha256 =
  "dc4d1d9168df26b830398303e50210b6e1729f6ce5a7ac69d2c766852f489962";
const stage = (file: string) => resolve("test-results/desktop", file);

async function webviewPackage() {
  const name = "microsoft.web.webview2";
  const file = name + "." + webview + ".nupkg";
  const parts = [name, webview, file];
  const cache =
    process.env.NUGET_PACKAGES ?? join(homedir(), ".nuget", "packages");
  const bytes = await readFile(join(cache, ...parts)).catch(async () => {
    const response = await fetch(
      ["https:", "", "api.nuget.org", "v3-flatcontainer", ...parts].join("/"),
      {
        redirect: "error",
        signal: AbortSignal.timeout(60000),
      },
    );
    if (!response.ok) throw new Error("无法读取 WebView2 SDK");
    return Buffer.from(await response.arrayBuffer());
  });
  if (createHash("sha256").update(bytes).digest("hex") !== sha256)
    throw new Error("WebView2 SDK 摘要不符");
  return unzipSync(bytes);
}

export async function nativeWindow(
  target: DesktopTarget,
  assets: Record<string, string>,
  notices: string[],
  external?: string,
) {
  for (const name of ["lockup-en.png", "lockup-en-inverse.png"]) {
    assets[name] = stage(name);
    await writeFile(assets[name], await readFile(resolve("brand/png", name)));
  }
  if (target === "windows-x64") {
    const files = await webviewPackage();
    const refs: string[] = [];
    for (const path of [
      "lib/net462/Microsoft.Web.WebView2.Core.dll",
      "lib/net462/Microsoft.Web.WebView2.WinForms.dll",
      "runtimes/win-x64/native/WebView2Loader.dll",
    ]) {
      const name = path.split("/").at(-1)!;
      assets[name] = stage(name);
      await writeFile(assets[name], files[path]);
      if (path.startsWith("lib/")) refs.push("/reference:" + assets[name]);
    }
    for (const name of ["LICENSE.txt", "NOTICE.txt"])
      notices.push(
        "Microsoft WebView2 " +
          webview +
          "\n" +
          new TextDecoder().decode(files[name]),
      );
    assets["Matchstamp.Window.exe"] = stage("Matchstamp.Window.exe");
    const framework = join(
      process.env.SystemRoot!,
      "Microsoft.NET",
      "Framework64",
      "v4.0.30319",
    );
    const sdk = execFileSync("dotnet", ["--list-sdks"], { encoding: "utf8" })
      .trim()
      .split(/\r?\n/)
      .at(-1)
      ?.match(/^(\S+) \[(.+)\]$/);
    if (!sdk) throw new Error("构建桌面窗口需要 .NET SDK");
    const compiler = join(sdk[2], sdk[1], "Roslyn", "bincore", "csc.dll");
    execFileSync(
      "dotnet",
      [
        compiler,
        "/deterministic+",
        "/nostdlib+",
        "/noconfig",
        ...[
          "mscorlib",
          "System",
          "System.Core",
          "System.Windows.Forms",
          "System.Drawing",
        ].map((name) => "/reference:" + join(framework, name + ".dll")),
        "/nologo",
        "/target:winexe",
        "/platform:x64",
        "/optimize+",
        "/codepage:65001",
        "/win32icon:brand/favicon.ico",
        "/out:" + assets["Matchstamp.Window.exe"],
        ...refs,
        resolve("scripts/desktop/Window.cs"),
        resolve("scripts/desktop/Tray.cs"),
      ],
      { stdio: "inherit" },
    );
  } else {
    const file = external ? resolve(external) : stage("Matchstamp.Window");
    if (!external) {
      const cpu = target === "macos-arm64" ? "arm64" : "x86_64";
      execFileSync(
        "xcrun",
        [
          "swiftc",
          "-parse-as-library",
          "-module-name",
          "MatchstampWindow",
          "-O",
          "-target",
          cpu + "-apple-macosx14.0",
          "scripts/desktop/Window.swift",
          "scripts/desktop/Tray.swift",
          "-o",
          file,
        ],
        { stdio: "inherit" },
      );
      execFileSync("codesign", [
        "--force",
        "--sign",
        "-",
        "--identifier",
        "org.matchstamp.window",
        file,
      ]);
    }
    checkExecutable(await readFile(file), target);
    assets["Matchstamp.Window"] = file;
    assets["icon.png"] = resolve("brand/png/app-icon-180.png");
  }
}
