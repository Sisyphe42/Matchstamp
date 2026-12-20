import test from "node:test";
import assert from "node:assert/strict";
import { produce } from "immer";
import { backup, blank, restore } from "../src/core";
import { isCover, readCover } from "../src/covers";
import {
  activate,
  gamesIn,
  newGame,
  profilesFor,
  renameGame,
} from "../src/games";
import type { Vault } from "../src/storage";

// A flat 12 × 6 canvas encoded with readCover in Chromium.
const cover = {
  data: "data:image/webp;base64,UklGRjgAAABXRUJQVlA4ICwAAACwAQCdASoMAAYAAUAgJZgCdLoABDAAAP76mg/+xZy2BeP/4hzoc6HMkgAAAA==",
  x: 35,
  y: 100,
};
function vault(): Vault {
  const p = blank("旧档案");
  return { profiles: [p], current: p.id, rev: 0 };
}

test("封面和焦点按游戏保留，恢复旧档案不会改写当前封面", () => {
  const db = vault();
  const game = newGame("飞车", "racing", db, cover);
  const p = { ...blank("新档案"), game };
  activate(db, p, true);
  const json = backup(p);
  assert.deepEqual(restore(json).game, game);
  const changed = produce(db, (d) =>
    renameGame(d, game.id, "海岛飞车", "racing", { ...cover, x: 10 }),
  );
  const restored = produce(changed, (d) => activate(d, restore(json), true));
  assert.deepEqual(
    profilesFor(restored, game.id).map((x) => x.game?.cover?.x),
    [10, 10],
  );
  const removed = produce(restored, (d) =>
    renameGame(d, game.id, "海岛飞车", "arena", undefined),
  );
  assert.equal(gamesIn(removed)[0].cover, undefined);
  assert.equal(removed.profiles[0].game, undefined);
  for (const x of removed.profiles)
    assert.equal(backup(x).includes("data:image"), false);
});

test("备份拒绝外链、非 WebP、错误焦点以及异常的容器长度和帧大小", () => {
  const game = newGame("赛车", "racing", vault(), cover);
  const p = { ...blank("档案"), game };
  const corrupt = (offset: number, value: number) => {
    const bytes = Buffer.from(cover.data.split(",")[1], "base64");
    bytes[offset] = value;
    return "data:image/webp;base64," + bytes.toString("base64");
  };
  for (const patch of [
    { data: "https://example.org/1.jpg" },
    { data: "data:image/svg+xml,<svg/>" },
    { data: "data:image/webp;base64,AA==" },
    { data: corrupt(27, 255) },
    { data: corrupt(4, 99) },
    { data: corrupt(15, 88) },
    { data: cover.data + "AAAA" },
    { data: cover.data + "a".repeat(410000) },
    { x: -1 },
    { x: 0.7 },
    { y: 101 },
    { y: "8" },
    { path: "local.png" },
  ]) {
    const invalid = { ...cover, ...patch };
    assert.equal(isCover(invalid), false);
    const raw = JSON.parse(backup(p));
    raw.profile.game.cover = invalid;
    assert.throws(() => restore(JSON.stringify(raw)), /备份结构/);
  }
});

test("导入前拒绝伪装的矢量图、动画与超过限制的文件", async () => {
  for (const [data, type] of [
    ["<svg/>", "image/jpeg"],
    ["<svg/>", "image/svg+xml"],
    ["RIFF1234WEBPVP8X1234\x02", "image/webp"],
    ["\x89PNG\r\n\x1a\n1234acTL0000", "image/png"],
  ]) {
    await assert.rejects(
      readCover(new File([Buffer.from(data, "latin1")], "art", { type })),
      /静态/,
    );
  }
  await assert.rejects(
    readCover(
      new File([new Uint8Array(10 * 1024 * 1024 + 1)], "large.png", {
        type: "image/png",
      }),
    ),
    /10 MB/,
  );
});
