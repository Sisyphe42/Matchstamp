import { test } from "node:test";
import assert from "node:assert/strict";
import type { Battle, Profile } from "../src/model";
import {
  breakdown,
  genericCsv,
  matching,
  removeRecord,
  saveRecord,
  summary,
} from "../src/genericCore";
import { validateBackup } from "../src/validation";

const pending: Battle = {
  id: "a",
  stage: "",
  weapon: "",
  mode: "",
  lobby: "",
  version: "",
  source: "手录",
  title: "私密标题",
  result: "other",
  issue: "待确认",
};
const win: Battle = {
  ...pending,
  id: "b",
  time: new Date(2026, 2, 1, 18).getTime(),
  duration: 62,
  stage: "南湾",
  mode: "排位",
  weapon: "Rocket",
  result: "win",
  ours: 0,
  theirs: 5,
  favorite: true,
  notes: "私密笔记",
  tags: ["私密标签"],
  issue: undefined,
};
const lost: Battle = {
  ...win,
  id: "c",
  time: new Date(2026, 1, 28, 19).getTime(),
  duration: 58,
  weapon: "Delta",
  favorite: false,
  result: "lose",
};
const rows = [win, pending, lost];

test("未定局保留样本，胜率以已知胜负为分母，缺失时长不计入计时样本", () => {
  assert.deepEqual(summary(rows), {
    count: 3,
    wins: 1,
    losses: 1,
    unsettled: 1,
    known: 2,
    rate: 50,
    seconds: 120,
    timed: 2,
  });
  assert.equal(summary([pending]).rate, null);
  assert.equal(summary([lost]).rate, 0);
  assert.equal(summary([]).count, 0);
});

test("时间分组按本地日期升序，场地保留待补录记录", () => {
  assert.deepEqual(
    breakdown(rows, "date").map((x) => x.label),
    ["2026-02-28", "2026-03-01"],
  );
  assert.deepEqual(
    breakdown(rows, "stage").map((x) => [x.label, x.count, x.rate]),
    [
      ["南湾", 2, 50],
      ["", 1, null],
    ],
  );
  assert.equal(
    breakdown(rows, "weapon").find((x) => x.label === "Rocket")?.rate,
    100,
  );
});

test("检索允许标签、日期和角色名称，可叠加结果、收藏与分组", () => {
  const all = { query: "", outcome: "", favorites: false } as const;
  for (const query of ["私密标签", "私密笔记", "roCKet", "2026-03-01"])
    assert.deepEqual(matching(rows, { ...all, query, favorites: true }), [win]);
  assert.deepEqual(
    matching(rows, { ...all, selection: { key: "stage", value: "" } }),
    [pending],
  );
  assert.deepEqual(
    matching(rows, {
      ...all,
      outcome: "lose",
      selection: { key: "mode", value: "排位" },
    }),
    [lost],
  );
});

test("媒体创建的待补录对局可编辑并恢复备份，删除仅解除关联", () => {
  const profile: Profile = {
    id: "p",
    name: "玩家",
    game: { name: "城市竞速", style: "racing", id: "g" },
    batches: [],
    prefs: {},
    battles: [pending],
    history: [{ id: "rev", time: 100, label: "创建", after: pending }],
    media: [
      {
        id: "m",
        kind: "video",
        name: "回放",
        links: [{ battleId: "a", start: 4 }],
        marks: [{ id: "mark", time: 5, title: "弯道" }],
      },
    ],
  };
  function restore(p: Profile) {
    return validateBackup(
      JSON.stringify({ type: "ink-archive", version: 1, profile: p }),
    );
  }
  saveRecord(profile, { ...win, id: "a" });
  assert.equal(restore(profile).battles.length, 1);
  assert.equal(profile.battles[0].result, "win");
  assert.equal(profile.media[0].links[0].start, 4);
  saveRecord(profile, lost);
  removeRecord(profile, "a");
  const restored = restore(profile);
  assert.equal(restored.battles[0].id, "c");
  assert.deepEqual(restored.history, []);
  assert.deepEqual(restored.media[0].links, []);
  assert.equal(restored.media[0].marks[0].title, "弯道");
});

test("CSV 仅导出统计字段，保留零分并转义公式和引号", () => {
  const csv = genericCsv([{ ...win, weapon: "  =42", stage: '流星,"1"' }]);
  assert.ok(csv.startsWith("\ufeff"));
  assert.ok(csv.includes('"流星,""1"""'));
  assert.ok(csv.includes('"\'  =42","0","5","62"'));
  assert.doesNotMatch(csv, /私密|手录|undefined|null/);
});
