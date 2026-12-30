import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { z } from "zod";

type Query = (
  name: "list_records" | "get_record" | "analyze" | "list_media" | "get_media",
  args: object,
) => Promise<Record<string, unknown>>;
const ref = z.object({ handle: z.uuid() });
const group = z.object({
  key: z.string(),
  count: z.number(),
  wins: z.number(),
  losses: z.number(),
  rate: z.number().nullable(),
});
const wave = z.object({
  quota: z.number().optional(),
  delivered: z.number().optional(),
});
const player = z.object({
  me: z.boolean().optional(),
  rescues: z.number(),
  golden: z.number(),
});

export async function evaluateDemo(invoke: Query) {
  const xml = await readFile(
    new URL("./evaluation.xml", import.meta.url),
    "utf8",
  );
  const expected = [...xml.matchAll(/<answer>([^<]+)<\/answer>/g)].map(
    (m) => m[1],
  );
  assert.equal(expected.length, 10);
  async function groups(groupBy: string, filter: object = {}) {
    const result = await invoke("analyze", { groupBy, ...filter });
    return z.object({ items: z.array(group) }).parse(result.groups).items;
  }
  async function detail(filter: object) {
    const rows = await invoke("list_records", { ...filter, limit: 1 });
    const { handle } = z.array(ref).parse(rows.items)[0];
    return invoke("get_record", { handle });
  }
  async function topShift(metric: "hazardLevel" | "goldenEggs") {
    const { items } = await invoke("list_records", { kind: "coop" });
    const rows = z
      .array(ref.extend({ hazardLevel: z.number(), goldenEggs: z.number() }))
      .parse(items);
    return invoke("get_record", {
      handle: rows.sort((a, b) => b[metric] - a[metric])[0].handle,
    });
  }
  async function replay(mode: string) {
    const { items } = await invoke("list_media", { kind: "code" });
    for (const { handle } of z.array(ref).parse(items)) {
      const media = await invoke("get_media", { handle });
      const links = z
        .object({ items: z.array(z.object({ record: z.uuid() })) })
        .parse(media.links);
      for (const link of links.items) {
        const record = await invoke("get_record", { handle: link.record });
        if (record.mode === mode) return { record, media };
      }
    }
    throw new Error("缺少演示回放关联");
  }
  const recent = await detail({ outcome: "lose" });
  const common = (await groups("weapon"))[0].key;
  const ten = await invoke("analyze", { weapon: common, recent: 10 });
  const best = (await groups("weapon"))
    .filter((g) => g.count >= 10)
    .sort((a, b) => b.rate! - a.rate!)[0].key;
  const stage = (await groups("stage", { weapon: best })).sort(
    (a, b) => b.losses - a.losses || b.count - a.count,
  )[0];
  const days = (await groups("date")).sort((a, b) =>
    b.key.localeCompare(a.key),
  );
  const period = await invoke("analyze", {
    from: days[1].key,
    to: days[0].key,
  });
  const second = z.array(wave).parse((await topShift("hazardLevel")).waves)[1];
  const most = z.array(player).parse((await topShift("goldenEggs")).players);
  const regular = await detail({
    kind: "coop",
    mode: "regular",
    outcome: "clear",
  });
  const team = z.array(player).parse(regular.players);
  const failed = await detail({
    kind: "coop",
    mode: "big_run",
    outcome: "fail",
  });
  const last = z.array(wave).parse(failed.waves).at(-1)!;
  const { record } = await replay("hoko");
  const { media } = await replay("yagura");
  const bookmarks = z
    .object({ items: z.array(z.object({ time: z.number() })) })
    .parse(media.bookmarks);
  const times = bookmarks.items.map((m) => m.time);
  const wins = z.object({ wins: z.number() });
  assert.deepEqual(
    [
      Number(recent.deaths) - Number(recent.kills),
      wins.parse(ten.totals).wins,
      stage.key,
      wins.parse(period.totals).wins,
      second.delivered! - second.quota!,
      most.find((p) => p.me)!.golden,
      Math.max(...team.map((p) => p.rescues)) - team.find((p) => p.me)!.rescues,
      last.quota! - last.delivered!,
      record.ink,
      Math.max(...times) - Math.min(...times),
    ].map(String),
    expected,
  );
  console.log("通过演示档案的十项跨工具只读查询。");
}
