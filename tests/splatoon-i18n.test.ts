import "./bootstrapCore";
import assert from "node:assert/strict";
import test from "node:test";
import { splatoon3CorePlugin } from "../plugins/splatoon3/core";
import {
  getLanguage,
  msg,
  setLanguage,
  subscribeLanguage,
  uiLabel,
} from "../plugins/splatoon3/i18n";
import {
  batchMessage,
  batchName,
  isUndone,
} from "../plugins/splatoon3/i18n/history";
import { parseInput, template } from "../plugins/splatoon3/import/importer";
import { changes } from "../plugins/splatoon3/model/battleChanges";
import { term } from "../plugins/splatoon3/i18n/game";
import guide from "../plugins/splatoon3/i18n/guide.json" with { type: "json" };
import ui from "../plugins/splatoon3/i18n/messages.json" with { type: "json" };
import terms from "../plugins/splatoon3/i18n/terms.json" with { type: "json" };
import { stages } from "../plugins/splatoon3/model/stageNames";
import {
  example,
  filterRows,
  searchText,
} from "../plugins/splatoon3/model/workspaceCore";
import { splatoon3Course } from "../plugins/splatoon3/onboarding/course";

test("Splatoon translations cover both locales with matching placeholders", () => {
  const placeholders = (s: string) => (s.match(/\{\d+\}/g) ?? []).sort();
  for (const catalog of [ui, guide, terms]) {
    for (const [key, values] of Object.entries(catalog)) {
      assert.ok(key.trim());
      assert.equal(values.length, 2, key);
      for (const value of values) {
        assert.ok(value.trim(), key);
        assert.deepEqual(placeholders(value), placeholders(key), key);
        for (const [, i] of value.matchAll(/\{(\d+):e?s\}/g)) {
          assert.ok(key.includes("{" + i + "}"), key);
        }
        assert.ok(!/[{}]/.test(value.replace(/\{\d+(?::e?s)?\}/g, "")), key);
      }
    }
  }
  for (const key of Object.keys(guide)) assert.ok(!Object.hasOwn(ui, key), key);
});

test("Splatoon preference survives storage failures and only notifies on change", (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  const stored = new Map<string, string>();
  const changes: string[] = [];
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: { setItem: (k: string, v: string) => stored.set(k, v) },
    },
  });
  setLanguage("zh-CN");
  const stop = subscribeLanguage(() => changes.push(getLanguage()));
  t.after(() => {
    stop();
    setLanguage("zh-CN");
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  });
  assert.equal(setLanguage("en"), true);
  setLanguage("en");
  assert.deepEqual([...stored], [["matchstamp:splatoon3:language", "en"]]);
  assert.equal(msg("导入"), "Import");
  assert.equal(msg("{0} 局", 1), "1 battle");
  assert.equal(msg("{0} 局", 0), "0 battles");
  assert.equal(
    msg("{0} 局对战 · {1} 次打工 · {2} 项素材", 1, 2, 1),
    "1 battle · 2 shifts · 1 media item",
  );
  assert.equal(msg("删除视图「{0}」？", "$& {0}"), "Delete the view “$& {0}”?");
  assert.equal(uiLabel("constructor"), "constructor");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      get localStorage() {
        throw new Error("storage disabled");
      },
    },
  });
  assert.equal(setLanguage("ja"), false);
  assert.equal(msg("导入"), "取り込み");
  setLanguage("unsupported");
  assert.equal(msg("导入"), "导入");
  stop();
  setLanguage("ja");
  assert.deepEqual(changes, ["en", "ja", "zh-CN"]);
});

test("Splatoon terms and search preserve canonical filters and saved records", (t) => {
  t.after(() => {
    setLanguage("zh-CN");
  });
  const profile = example();
  const battle = profile.battles[0];
  Object.assign(battle, {
    stage: "醋饭海洋世界",
    weapon: "斯普拉射击枪",
    notes: "My note · 取り込み · 胜率",
  });
  const snapshot = JSON.stringify(profile);
  const scope = {
    kind: "archive" as const,
    fields: { stage: [battle.stage], weapon: [battle.weapon!] },
  };
  for (const [language, stage, weapon, mode] of [
    ["zh-CN", "醋饭海洋世界", "斯普拉射击枪", "涂地对战"],
    ["ja", "スメーシーワールド", "スプラシューター", "ナワバリバトル"],
    ["en", "Wahoo World", "Splattershot", "Turf War"],
  ]) {
    setLanguage(language);
    assert.equal(term(battle.stage), stage);
    assert.equal(term(battle.weapon), weapon);
    assert.equal(term("涂地对战"), mode);
    assert.equal(term("未知地图 2027"), "未知地图 2027");
    for (const [, zh, , en, ja] of stages) {
      assert.equal(
        term(zh),
        language === "en" ? en : language === "ja" ? ja : zh,
      );
    }
    for (const text of [
      "醋饭海洋世界",
      "スプラシューター",
      "Splattershot",
      "My note",
    ]) {
      assert.ok(searchText(battle).includes(text.toLowerCase()), text);
    }
    assert.deepEqual(filterRows([battle], scope, new Map()), [battle]);
    assert.equal(JSON.stringify(profile), snapshot);
  }
});

test("Splatoon lessons and record kinds translate without moving guide targets", (t) => {
  t.after(() => {
    setLanguage("zh-CN");
  });
  const course = splatoon3CorePlugin.onboarding!.courses![0];
  const kinds = splatoon3CorePlugin.workspace!.recordKinds!;
  for (const language of ["en", "ja", "zh-CN"]) {
    setLanguage(language);
    assert.equal(kinds.find((item) => item.id === "coop")?.label, msg("打工"));
    const lessons = course.lessons;
    assert.equal(lessons.length, splatoon3Course.length);
    for (const [i, lesson] of lessons.entries()) {
      const original = splatoon3Course[i];
      for (const key of ["id", "target", "action", "scene"] as const)
        assert.equal(lesson[key], original[key]);
      for (const key of ["chapter", "title", "text", "next"] as const) {
        if (!original[key]) continue;
        if (language === "zh-CN") assert.equal(lesson[key], original[key]);
        else assert.notEqual(lesson[key], original[key], original[key]);
      }
      assert.equal(
        course.stepTheme?.(lesson),
        ["对局与打工", "逐波复盘"].includes(original.chapter)
          ? "coop"
          : "splatoon3",
      );
    }
  }
});

test("Splatoon import previews and undo markers follow the locale without rewriting stored values", (t) => {
  t.after(() => {
    setLanguage("zh-CN");
  });
  const raw = {
    ...template,
    battles: [
      {
        ...template.battles[0],
        title: "胜率",
        stage: "醋饭海洋世界",
        weapon: "斯普拉射击枪",
      },
      { id: "malformed", title: "bad", result: "bad" },
    ],
  };
  const saved = "已撤销 · 新增 1 · 重复 0 · 跳过待确认 2";
  const source = "stat.ink 打工 @player · 第 1–3 页";
  const read = () => {
    const { rows, errors } = parseInput(raw);
    assert.equal(rows.length, 1);
    assert.equal(errors.length, 1);
    const { id, ...row } = rows[0];
    return { row, error: errors[0] };
  };
  setLanguage("zh-CN");
  const initial = read();
  assert.equal(batchMessage(saved), saved);
  assert.equal(batchName(source), source);
  setLanguage("en");
  const english = read();
  assert.deepEqual(english.row, initial.row);
  assert.match(english.error, /Record 2 · Use win, lose or other/);
  assert.equal(batchName(source), "stat.ink Salmon Run @player · Page 1–3");
  assert.ok(isUndone(saved));
  assert.equal(
    batchMessage(saved),
    "Undone · New 1 · Duplicate 0 · Pending review skipped 2",
  );
  const record = { ...initial.row, id: "1" };
  const [title] = changes(record, { ...record, title: "タイトル" });
  assert.deepEqual(title, {
    field: "Title",
    before: "胜率",
    after: "タイトル",
  });
  setLanguage("ja");
  const japanese = read();
  assert.deepEqual(japanese.row, initial.row);
  assert.match(japanese.error, /2 件目 · result/);
  assert.ok(isUndone(saved));
  assert.match(batchMessage(saved), /^取り消し済み/);
  assert.equal(batchName("play · 3.json"), "play · 3.json");
  assert.equal(term("对战 No.1"), "バトル No.1");
});
