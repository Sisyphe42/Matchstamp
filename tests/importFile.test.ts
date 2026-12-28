import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { readImportFile } from "../src/importFile";
import { parseSplatNetCoop, parseStatInkCoop } from "../src/coopImport";
import { publicLines } from "../src/PublicData";
import { destination } from "../communityServer";

test("multiple gzip members, broken JSON line, truncation and expansion budget", () => {
  const a = gzipSync('{"id":1,"user":{"id":8},"clear_waves":3}\n');
  const b = gzipSync('bad\n{"id":2,"user":{"id":8},"clear_waves":0}\n');
  const bytes = Buffer.concat([a, b]);
  const result = readImportFile(bytes);
  assert.equal(parseStatInkCoop(result.input).rows.length, 2);
  assert.equal(result.errors.length, 1);
  assert.throws(() => readImportFile(bytes, 20), /128 MB/);
  assert.throws(() => readImportFile(bytes.subarray(0, -3)));
});

test("raw SplatNet shifts are supported, summary and credentials are not shifts", async () => {
  const detail = {
    id: btoa(
      "CoopHistoryDetail-abc:20260302T143000_33333333-3333-3333-3333-333333333333",
    ),
    coopStage: { name: "场地" },
    playedTime: "2026-03-02T14:30:00Z",
    resultWave: 0,
  };
  for (const data of [
    [{ data: { coopHistoryDetail: detail } }],
    { result: detail },
  ]) {
    const result = await parseSplatNetCoop(
      readImportFile(Buffer.from(JSON.stringify(data))).input,
    );
    assert.equal(result.rows[0].stage, "场地");
  }
  assert.throws(
    () => readImportFile(Buffer.from('[{"type":"COOP"},{"type":"VS"}]')),
    /分开/,
  );
  assert.equal((await parseSplatNetCoop({ type: "SUMMARY" })).rows.length, 0);
});

test("public lookup never forwards credentials and cannot access arbitrary paths", () => {
  assert.ok(destination("splatoon3.ink", "/data/schedules.json", ""));
  assert.equal(
    destination("splatoon3.ink", "/data/schedules.json", "Bearer placeholder"),
    undefined,
  );
  assert.equal(destination("splatoon3.ink", "/data/other.json", ""), undefined);
  assert.deepEqual(
    publicLines("coop", {
      data: { coopResult: { monthlyGear: { name: "hat" } } },
    }),
    ["hat"],
  );
  assert.throws(() => publicLines("schedules", {}));
});
