import { execFile } from "node:child_process";
import { join } from "node:path";
import { ModelError } from "./model";

export const canRemember = process.platform === "win32";

// Pass both values through stdin, never via command arguments or a script file.
export function protectKey(
  action: "Protect" | "Unprotect",
  value: string,
  base: string,
) {
  const problem = new ModelError(
    action === "Protect"
      ? "无法加密密钥。请取消勾选「记住密钥」后重试。"
      : "当前账户无法读取密钥，请重新输入或移除密钥。",
  );
  if (!canRemember || !process.env.SystemRoot) throw problem;
  const binary = join(
    process.env.SystemRoot,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  const program = [
    "$ErrorActionPreference='Stop'",
    "Add-Type -AssemblyName System.Security",
    "$bytes=[Convert]::FromBase64String([Console]::ReadLine())",
    "$context=[Convert]::FromBase64String([Console]::ReadLine())",
    "$result=[Security.Cryptography.ProtectedData]::" +
      action +
      "($bytes,$context,[Security.Cryptography.DataProtectionScope]::CurrentUser)",
    "[Console]::Write([Convert]::ToBase64String($result))",
  ].join(";");
  return new Promise<string>((resolve, reject) => {
    const child = execFile(
      binary,
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", program],
      { windowsHide: true, timeout: 10000, maxBuffer: 65536, encoding: "utf8" },
      (error, output) => {
        if (error || !output.trim()) return reject(problem);
        resolve(
          action === "Protect"
            ? output.trim()
            : Buffer.from(output.trim(), "base64").toString(),
        );
      },
    );
    child.stdin?.on("error", () => reject(problem));
    const bytes =
      action === "Protect" ? Buffer.from(value).toString("base64") : value;
    child.stdin?.end(
      bytes + "\n" + Buffer.from(base).toString("base64") + "\n",
    );
  });
}
