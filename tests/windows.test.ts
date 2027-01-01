import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NtExecutable, NtExecutableResource, Resource } from "resedit";
import { windowsLauncher } from "../scripts/desktop/windows";

test("Windows preserves the full release label and sets both numeric versions", () => {
  const exe = NtExecutable.createEmpty(false, false);
  const resources = NtExecutableResource.from(exe);
  const language = { lang: 1033, codepage: 1200 };
  Resource.VersionInfo.create(1033, {}, [
    {
      ...language,
      values: { ProductName: "Runtime", LegalCopyright: "Notice" },
    },
  ]).outputToResourceEntries(resources.entries);
  resources.outputResource(exe);

  const version = "12.34.56-rc.7+test";
  const launcher = windowsLauncher(
    Buffer.from(exe.generate()),
    readFileSync("brand/favicon.ico"),
    version,
  );
  assert.equal(NtExecutable.from(launcher).newHeader.optionalHeader.subsystem, 2);
  const { entries } = NtExecutableResource.from(NtExecutable.from(launcher));
  const [info] = Resource.VersionInfo.fromEntries(entries);
  const labels = info.getStringValues(language);
  assert.equal(labels.ProductName, "Matchstamp");
  assert.equal(labels.OriginalFilename, "Matchstamp.exe");
  assert.equal(labels.LegalCopyright, "Notice");
  assert.equal(labels.FileVersion, version);
  assert.equal(labels.ProductVersion, version);
  assert.equal(info.fixedInfo.fileVersionMS, (12 << 16) | 34);
  assert.equal(info.fixedInfo.fileVersionLS, 56 << 16);
  assert.equal(info.fixedInfo.productVersionMS, info.fixedInfo.fileVersionMS);
  assert.equal(info.fixedInfo.productVersionLS, info.fixedInfo.fileVersionLS);
});

test("Windows rejects version numbers that would otherwise be truncated", () => {
  assert.throws(
    () => windowsLauncher(Buffer.alloc(0), Buffer.alloc(0), "1.65536.0"),
    /65535/,
  );
});
