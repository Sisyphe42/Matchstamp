import { createScheduleRelay } from "../plugins/splatoon3/server/scheduleRelay";
import { createSchedulesHandler } from "../plugins/splatoon3/server/schedules";
import { readWebServices } from "../scripts/plugin-web";
import { createScheduleReader } from "../plugins/splatoon3/rotations/reader";
import assert from "node:assert/strict";
import test from "node:test";
import {
  hour,
  readShared,
  ReadFailure,
  sharedPath,
} from "../plugins/splatoon3/rotations/cache";
import { publicScheduleCache } from "../plugins/splatoon3/rotations/upstream";
import { parseSpla3 } from "../plugins/splatoon3/rotations/schedule";

const origin = ["https:", "", "matchstamp.test"].join("/");

test("部署检查覆盖日程读取与上传编号接口的匿名拒绝", () => {
  const { checks } = readWebServices(["splatoon3"]);
  assert.equal(checks.get(sharedPath), 200);
  assert.equal(checks.get("/api/stat-uploads"), 405);
});

function fixtures(now: number) {
  const time = {
    start_time: new Date(now - hour).toISOString(),
    end_time: new Date(now + 4 * hour).toISOString(),
  };
  const stages = [{ name: "キンメダイ美術館", image: "discard" }];
  const regular = { ...time, rule: { key: "TURF_WAR" }, stages };
  const event = {
    ...time,
    rule: { key: "CLAM" },
    stages,
    event: { id: "PairCup", name: "大会" },
  };
  const result = {
    regular: [regular],
    bankara_challenge: [],
    bankara_open: [],
    x: [],
    event: [event],
    fest: [{ ...time, rule: null, stages: null, is_fest: false }],
    fest_challenge: [],
  };
  const shift = {
    ...time,
    stage: { name: "シェケナダム" },
    boss: { name: "ジョー" },
    weapons: Array(4).fill({ name: "ランダム", image: "discard" }),
    is_big_run: false,
  };
  return {
    result,
    shift,
    primary: {
      data: {
        currentPlayer: { name: "discard" },
        eventSchedules: { nodes: [] },
        coopGroupingSchedule: {
          regularSchedules: {
            nodes: [
              {
                startTime: time.start_time,
                endTime: time.end_time,
                setting: {
                  coopStage: shift.stage,
                  weapons: Array(4).fill({ name: "Random" }),
                  boss: shift.boss,
                },
              },
            ],
          },
        },
        regularSchedules: {
          nodes: [
            {
              startTime: time.start_time,
              endTime: time.end_time,
              regularMatchSetting: {
                vsRule: { rule: "TURF_WAR" },
                vsStages: stages,
              },
            },
          ],
        },
      },
    },
  };
}

test("公开日程只接受固定匿名读取，合并并发并按剩余时间缓存", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const requests: string[] = [];
  const { primary } = fixtures(now);
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const target = new URL(url);
    requests.push(target.host + target.pathname);
    if (requests.length > 2)
      return new Response(null, {
        status: 429,
        headers: { "Retry-After": "7200" },
      });
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    assert.deepEqual(
      [...new Headers(init.headers).keys()],
      ["accept", "user-agent"],
    );
    return Response.json(primary);
  });
  const { default: schedules } = await import("../api/schedules");
  const handler = schedules.fetch;
  const request = (suffix = "", init?: RequestInit) =>
    new Request(origin + sharedPath + suffix, init);
  for (const [r, code] of [
    [request(".ts"), 404],
    [request("/other"), 404],
    [request("?source=x"), 400],
    [request("", { method: "POST" }), 405],
    [request("", { headers: { Authorization: "test" } }), 400],
    [request("", { headers: { Cookie: "test" } }), 400],
  ] as const) {
    const res = await handler(r);
    assert.equal(res.status, code);
    assert.match(res.headers.get("cache-control")!, /no-store/);
  }
  assert.equal(requests.length, 0);
  const [a, b] = await Promise.all([handler(request()), handler(request())]);
  assert.equal(a.status, 200);
  const json = await a.json();
  assert.deepEqual(json, await b.json());
  assert.doesNotMatch(JSON.stringify(json), /discard|currentPlayer|image/);
  assert.equal(
    a.headers.get("vercel-cdn-cache-control"),
    "public, s-maxage=3600",
  );
  now += hour / 2;
  const cached = await handler(request());
  assert.equal(
    cached.headers.get("vercel-cdn-cache-control"),
    "public, s-maxage=1800",
  );
  assert.deepEqual(await cached.json(), json);
  assert.deepEqual(requests, ["splatoon3.ink/data/schedules.json"]);
  now += hour / 2;
  assert.equal((await handler(request())).status, 200);
  assert.equal(requests.length, 2);
  now += hour;
  const limited = await handler(request());
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "7200");
  assert.match(limited.headers.get("cache-control")!, /no-store/);
  assert.equal(limited.headers.has("vercel-cdn-cache-control"), false);
  assert.equal(await limited.json(), null);
  now += hour;
  assert.equal((await handler(request())).status, 429);
  assert.equal(requests.length, 6);
});

test("边缘函数无法使用静态超时方法时仍可读取主源和备用日程", async (t) => {
  const data = fixtures(Date.now());
  const request = new Request(origin + sharedPath);
  const timeout = Object.getOwnPropertyDescriptor(AbortSignal, "timeout")!;
  t.after(() => Object.defineProperty(AbortSignal, "timeout", timeout));
  Object.defineProperty(AbortSignal, "timeout", { value: undefined });
  for (const useBackup of [false, true]) {
    const handler = createSchedulesHandler(async (url, init) => {
      assert.ok(init?.signal);
      const { host, pathname } = new URL(String(url));
      if (host === "splatoon3.ink") {
        if (useBackup) throw new TypeError("offline");
        return Response.json(data.primary);
      }
      if (pathname === "/api/schedule")
        return Response.json({ result: data.result });
      return Response.json({
        results: pathname === "/api/coop-grouping/schedule" ? [data.shift] : [],
      });
    });
    const response = await handler(request);
    assert.equal(response.status, 200);
    assert.equal(
      (await response.json()).provider,
      useBackup ? "spla3" : undefined,
    );
  }
});

test("日程主源超时会中止请求，备用源单独计时并在成功后清理", async (t) => {
  const data = fixtures(Date.now());
  const signals: AbortSignal[] = [];
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const cache = publicScheduleCache(async (url, init) => {
    const signal = init?.signal;
    assert.ok(signal);
    signals.push(signal);
    const { host, pathname } = new URL(String(url));
    if (host === "splatoon3.ink")
      return new Promise<Response>((_, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason));
      });
    if (pathname === "/api/schedule")
      return Response.json({ result: data.result });
    return Response.json({
      results: pathname === "/api/coop-grouping/schedule" ? [data.shift] : [],
    });
  });
  const pending = cache.refresh();
  t.mock.timers.tick(5500);
  assert.equal(signals[0].aborted, true);
  assert.equal((await pending).snapshot?.provider, "spla3");
  assert.equal(signals.length, 4);
  t.mock.timers.tick(5500);
  assert.ok(signals.slice(1).every((s) => s === signals[1] && !s.aborted));
});

test("边缘函数没有 DOMException 时区分超时和网络错误并返回重试时间", async (t) => {
  const request = new Request(origin + sharedPath);
  const descriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "DOMException",
  )!;
  t.after(() => Object.defineProperty(globalThis, "DOMException", descriptor));
  Object.defineProperty(globalThis, "DOMException", { value: undefined });
  for (const [error, status] of [
    [{ name: "TimeoutError" }, 504],
    [new TypeError("offline"), 502],
    [null, 502],
  ] as const) {
    const handler = createSchedulesHandler(async () => {
      throw error;
    });
    const response = await handler(request);
    assert.equal(response.status, status);
    assert.match(response.headers.get("cache-control")!, /no-store/);
    assert.ok(Number(response.headers.get("retry-after")) > 0);
  }
});

test("主源限流时切换到 Spla3，保留重试期限与来源，丢弃所有图片地址", async (t) => {
  let now = Date.now(),
    primary = 0,
    backup = 0;
  t.mock.method(Date, "now", () => now);
  const data = fixtures(now);
  const cache = publicScheduleCache(async (url, init) => {
    const { host, pathname } = new URL(String(url));
    if (host === "splatoon3.ink") {
      primary++;
      return primary === 1
        ? new Response(null, {
            status: 429,
            headers: { "Retry-After": "7200" },
          })
        : Response.json(data.primary);
    }
    assert.equal(host, "spla3.yuu26.com");
    assert.equal(init?.credentials, "omit");
    assert.equal(init?.redirect, "error");
    backup++;
    if (pathname === "/api/schedule")
      return Response.json({ result: data.result });
    if (pathname === "/api/coop-grouping/schedule")
      return Response.json({ results: [data.shift] });
    assert.equal(pathname, "/api/coop-grouping-team-contest/schedule");
    return Response.json({ results: [] });
  });
  const state = await cache.refresh();
  assert.equal(state.snapshot?.provider, "spla3");
  assert.doesNotMatch(JSON.stringify(state), /discard|image|https:/);
  assert.deepEqual(state.snapshot?.slots[0].stages, ["金眼鲷美术馆"]);
  const shift = state.snapshot?.slots.find((s) => s.kind === "coop");
  assert.equal(shift?.boss, "巨颚");
  assert.deepEqual(shift?.weapons, Array(4).fill("随机武器"));
  assert.ok(
    state.snapshot?.slots.some(
      (s) => s.kind === "battle" && s.event === "最强搭档争夺战",
    ),
  );
  await cache.refresh();
  assert.equal(backup, 3);
  now += hour;
  await cache.refresh();
  assert.equal(primary, 1);
  assert.equal(backup, 6);
  now += hour;
  await cache.refresh();
  assert.equal(primary, 2);
});
test("首读缺少打工也切换来源，团队竞赛接口故障时保留可核实的组别", async () => {
  const { primary, result, shift } = fixtures(Date.now());
  const cache = publicScheduleCache(async (url) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith(".json"))
      return Response.json({
        data: { regularSchedules: primary.data.regularSchedules },
      });
    if (path === "/api/schedule") return Response.json({ result });
    if (path === "/api/coop-grouping/schedule")
      return Response.json({ results: [shift] });
    return new Response(null, { status: 503 });
  });
  const state = await cache.refresh();
  assert.equal(state.snapshot?.provider, "spla3");
  assert.equal(state.snapshot.known.includes("eggstra_work"), false);
  assert.equal(state.snapshot.slots.length, 3);
});
test("备用活动按标识区分同名活动，再合并同一标识下的场次", () => {
  const { result, shift } = fixtures(Date.now());
  const event = (id: string) => ({
    ...result.event[0],
    event: { id, name: "测试" },
  });
  const schedule = parseSpla3(
    {
      result: {
        ...result,
        event: [event("first"), event("second"), event("first")],
      },
    },
    { results: [shift] },
  );
  assert.deepEqual(
    schedule.slots.flatMap((s) =>
      s.kind === "battle" && s.group === "event" ? [s.eventGroup] : [],
    ),
    [0, 1, 0],
  );
});

test("备用源按实际祭典、三色和打工类型分组，拒绝损坏的时间或规则", () => {
  const { result, shift } = fixtures(Date.now());
  const fest = {
    ...result.regular[0],
    is_fest: true,
    is_tricolor: true,
    tricolor_stages: [{ name: "MakoMart" }],
  };
  const schedule = parseSpla3(
    { result: { ...result, regular: [], fest: [fest] } },
    { results: [{ ...shift, is_big_run: true }] },
    { results: [shift] },
  );
  assert.deepEqual(
    schedule.slots.map((s) => s.group),
    ["event", "splatfest_open", "tricolor", "big_run", "eggstra_work"],
  );
  for (const patch of [{ rule: { key: "unknown" } }, { end_time: "bad" }]) {
    assert.throws(() =>
      parseSpla3(
        { result: { ...result, regular: [{ ...fest, ...patch }] } },
        { results: [shift] },
        { results: [] },
      ),
    );
  }
});
test("共享缓存不可达才直连，限流时禁止绕过，双源故障不抹掉已有记录", async (t) => {
  let now = Date.now(),
    calls = 0;
  t.mock.method(Date, "now", () => now);
  const { primary } = fixtures(now);
  const cache = publicScheduleCache(async (url) => {
    calls++;
    const host = new URL(String(url)).hostname;
    if (host === "matchstamp.forsisyphe.xyz") throw Error();
    if (calls === 2) return Response.json(primary);
    return Response.json({});
  }, true);
  const initial = await cache.refresh();
  assert.ok(initial.snapshot);
  assert.equal(calls, 2);
  now += hour;
  const failed = await cache.refresh();
  assert.equal(failed.error, "invalid");
  assert.deepEqual(failed.snapshot, initial.snapshot);
  assert.equal(failed.retry, now + hour);
  await assert.rejects(
    readShared(
      async () => new Response(null, { status: 429 }),
      async () => assert.fail(),
    ),
    ReadFailure,
  );
});

test("桌面只读转发保留后退和限流，由插件解释数据", async () => {
  const data = fixtures(Date.now());
  let primary = 0;
  const relay = createScheduleRelay(async (url) => {
    const { host, pathname } = new URL(String(url));
    if (host === "matchstamp.forsisyphe.xyz") return new Response(null, { status: 404 });
    if (host === "splatoon3.ink") {
      primary++;
      return new Response(null, { status: 429 });
    }
    if (pathname === "/api/schedule") return Response.json({ result: data.result, extra: "discarded" });
    return Response.json({ results: pathname === "/api/coop-grouping/schedule" ? [data.shift] : [] });
  });
  const read = createScheduleReader(async (source) => {
    const { status, body } = await relay(source);
    assert.ok(!body.includes("discarded"));
    return new Response(body, { status, headers: { "Content-Type": "application/json" } });
  }, true);
  assert.equal((await read()).provider, "spla3");
  assert.equal((await relay("primary")).status, 429);
  assert.equal(primary, 1);
});
