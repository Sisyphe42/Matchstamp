import { test } from "node:test";
import assert from "node:assert/strict";
import { finishWebM } from "../src/highlightExport";

function recording(info: string, size = "01ffffffffffffff") {
  const bytes = Buffer.from(info, "hex");
  return new Blob(
    [
      Buffer.from(
        "1a45dfa3874282847765626d18538067" + size + "1549a966",
        "hex",
      ),
      Uint8Array.of(0x80 + bytes.length),
      bytes,
      Buffer.from("1654ae6b801f43b6758000", "hex"),
    ],
    { type: "video/webm" },
  );
}

test("add duration in millisecond ticks without changing track data or input", async () => {
  const raw = recording("2ad7b1830f42404d80816157418162");
  const before = Buffer.from(await raw.arrayBuffer());
  const result = await finishWebM(raw, 12.125);
  const bytes = Buffer.from(await result.arrayBuffer());
  const tracks = before.indexOf(Buffer.from("1654ae6b", "hex"));
  assert.equal(result.type, raw.type);
  assert.equal(bytes.length, before.length + 11);
  assert.equal(bytes[28], before[28] + 11);
  assert.equal(bytes.subarray(tracks, tracks + 3).toString("hex"), "448988");
  assert.equal(bytes.readDoubleBE(tracks + 3), 12125);
  assert.deepEqual(bytes.subarray(tracks + 11), before.subarray(tracks));
  assert.deepEqual(Buffer.from(await raw.arrayBuffer()), before);
  assert.equal(await finishWebM(result, 1), result);
});

test("preserve timed, unknown, truncated and fixed-size recorder headers", async () => {
  for (const file of [
    recording("4489843f800000"),
    recording("2ad7b183001000"),
    recording("4d8085ab"),
    recording("57418162", "0100000000000014"),
    recording("4d80f2" + "20".repeat(114)),
    new Blob(),
    new Blob(["not a recording"]),
  ]) {
    assert.equal(await finishWebM(file, 5), file);
  }
});
