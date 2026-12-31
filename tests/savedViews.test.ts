import assert from "node:assert/strict";
import test from "node:test";
import "../src/bootstrapCore";
import { blank } from "../src/core";
import { example } from "../plugins/splatoon3/model/workspaceCore";
import { demoViews } from "../plugins/splatoon3/model/demoData";
import {
  builtInView,
  defaultView,
} from "../plugins/splatoon3/model/savedViews";

test("only unchanged presets in the built-in demo are locked", () => {
  const profile = example();
  const [fav, ko] = demoViews();
  assert.ok(builtInView(profile, fav));
  assert.ok(
    builtInView(profile, {
      ...ko,
      q: { fields: { result: ["win"], ko: ["KO"] }, kind: "standard" },
    }),
  );
  assert.equal(builtInView(profile, { ...fav, q: ko.q }), false);
  assert.equal(builtInView(profile, { ...ko, name: "自选视图" }), false);
  assert.equal(builtInView(blank("个人"), fav), false);
});

test("the saved default can move behind newer views and survive serialization", () => {
  const [fav, ko] = demoViews();
  const views = [fav, ko];
  assert.equal(defaultView(views), undefined);
  assert.equal(defaultView(views, ko.q), ko);
  assert.equal(defaultView(views, structuredClone(ko.q)), ko);
  assert.equal(defaultView(views, { kind: "archive" }), undefined);
  const copy = { name: "同一条件", q: structuredClone(ko.q) };
  assert.equal(defaultView([copy, ...views], ko.q), ko);
});
