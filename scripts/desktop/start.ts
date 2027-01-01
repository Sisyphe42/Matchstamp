import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { desktopExecutable } from "./build";

const child = spawn(
  desktopExecutable,
  ["--plugin-dir", resolve("dist-plugins"), ...process.argv.slice(2)],
  { windowsHide: true, stdio: "ignore", detached: true },
);
child.unref();
