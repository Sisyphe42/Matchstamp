import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import ts from "typescript";

test("Vercel functions load as native Node modules without a bundler", (t) => {
  const entries = readdirSync("api").filter((name) => name.endsWith(".ts"));
  assert.ok(entries.length);
  const outDir = mkdtempSync(join(tmpdir(), "matchstamp-api-"));
  t.after(() => rmSync(outDir, { recursive: true, force: true }));
  writeFileSync(join(outDir, "package.json"), '{"type":"module"}');
  const program = ts.createProgram(
    entries.map((name) => join("api", name)),
    {
      rootDir: ".",
      outDir,
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      resolveJsonModule: true,
      strict: true,
      skipLibCheck: true,
      noEmitOnError: true,
    },
  );
  const { emitSkipped, diagnostics } = program.emit();
  assert.equal(emitSkipped, false, ts.formatDiagnostics(diagnostics, {
    getCanonicalFileName: (name) => name,
    getCurrentDirectory: process.cwd,
    getNewLine: () => "\n",
  }));
  for (const entry of entries) {
    const file = join(outDir, "api", entry.replace(/\.ts$/, ".js"));
    execFileSync(process.execPath, [file], {
      cwd: outDir,
      env: { ...process.env, NODE_OPTIONS: "" },
      timeout: 15_000,
    });
  }
});
