import type {
  Battle,
  CoopBossStat,
  CoopPlayer,
  CoopShift,
  CoopWave,
  GearPiece,
  Media,
  Player,
} from "../../../src/model";
import type { Scope } from "../../../src/core";

const DEMO_OUTCOME = "胜胜负胜负胜胜负胜胜胜负负胜胜负胜负胜胜";

function demoWinAt(idx: number): boolean {
  const j = idx % 20;
  return DEMO_OUTCOME[(j + Math.floor(idx / 20) * 5) % 20] === "胜";
}

function demoPowerProgression(i: number, win: boolean): {
  before: number;
  after: number;
} {
  let power = 2040.0;
  let before = power;
  for (let k = 0; k <= i; k++) {
    before = power;
    const isWin = k === i ? win : demoWinAt(k);
    const isKo = k % 3 === 0;
    const delta = isWin
      ? isKo
        ? 10.5 + (k % 4) * 0.5
        : 8.0 + (k % 5) * 0.5
      : -(isKo ? 12.0 + (k % 4) * 0.5 : 10.5 + (k % 4) * 0.5);
    power = Math.round((power + delta) * 10) / 10;
  }
  return { before, after: power };
}

function demoWinStreak(i: number, win: boolean): number {
  if (!win) return 0;
  let streak = 1;
  for (let k = i - 1; k >= 0; k--) {
    if (!demoWinAt(k)) break;
    streak++;
  }
  return Math.min(streak, 4);
}

function demoRankInfo(
  i: number,
  win: boolean,
): {
  rankBefore: string;
  rankAfter: string;
  rankExpChange: number;
  rankUp?: boolean;
} {
  const rankExpChange = win ? 42 + ((i * 7) % 17) : -(24 + ((i * 5) % 15));
  if (i === 19)
    return {
      rankBefore: "S+2",
      rankAfter: "S+3",
      rankExpChange,
      rankUp: true,
    };
  if (i === 38)
    return {
      rankBefore: "S+3",
      rankAfter: "S+4",
      rankExpChange,
      rankUp: true,
    };
  if (i === 58)
    return {
      rankBefore: "S+4",
      rankAfter: "S+5",
      rankExpChange,
      rankUp: true,
    };
  const rank =
    i < 19 ? "S+2" : i < 38 ? "S+3" : i < 58 ? "S+4" : "S+5";
  return { rankBefore: rank, rankAfter: rank, rankExpChange };
}

function demoMedals(row: Battle, i: number): string[] {
  const medals: string[] = [];
  const push = (label: string) => {
    if (medals.length < 3 && !medals.includes(label)) medals.push(label);
  };
  if ((row.kills ?? 0) >= 9) push("最多击倒第一名");
  if ((row.ink ?? 0) >= 1000) push("最多涂地面积第一名");
  if (row.ko && row.result === "win") {
    const modeMedal =
      row.mode === "area"
        ? "区域推进第一名"
        : row.mode === "yagura"
          ? "塔楼推进第一名"
          : row.mode === "hoko"
            ? "鱼虎搬运第一名"
            : "真格蛤蜊运送时间 No.1";
    push(modeMedal);
  }
  if ((row.assists ?? 0) >= 3) push("最多助攻第一名");
  if ((row.deaths ?? 99) <= 3) push("最佳生存第一名");
  if ((row.specials ?? 0) >= 4) push("最多特殊武器使用第一名");

  const silvers = [
    "主动涂地第二名",
    "前线牵制第二名",
    "最多击倒第二名",
    "关键助攻第二名",
  ];
  if (medals.length === 0) {
    push(silvers[i % silvers.length]);
    if (row.result === "win") push(silvers[(i + 1) % silvers.length]);
  } else if (medals.length === 1 && row.result === "win") {
    push(silvers[(i + 2) % silvers.length]);
  }
  return medals;
}

const DEMO_REPLAY_CODES: Record<number, string> = {
  3: "R2VX-84KT-M7HN-5C9Q",
  12: "R7LP-39DF-B6WJ-4M2S",
  18: "R5HY-61QR-N8TC-7K3W",
  19: "R9BC-25XM-P4GL-8V6N",
  28: "R3JW-76NP-K2FD-9R4T",
  33: "R8DF-52YT-H6MX-3Q7P",
  38: "R4GH-98KV-W3CL-5N2B",
  47: "R6QT-43BN-J9PS-7X5M",
  52: "R2MK-87WR-F5VD-4H6C",
  55: "R4TM-79HX-C2VB-6Y8D",
  58: "R8KQ-42M7-W9PL-3N5V",
  59: "R6NP-53KW-J8FD-2Q4X",
};

const TEAM_COLORS: [string, string][] = [
  ["#6042df", "#d8e61a"],
  ["#2563eb", "#f97316"],
  ["#0ea5e9", "#ec4899"],
  ["#7c3aed", "#10b981"],
  ["#e11d48", "#06b6d4"],
  ["#4f46e5", "#f59e0b"],
];

const PLAYER_TITLES = [
  "深夜 涂地达人",
  "全力冲刺的 前排手",
  "冷静补枪的 后排手",
  "稳健推进的 区域守卫",
  "热爱冲锋的 滚筒玩家",
  "专注大招的 支援手",
  "不慌不忙的 残局先生",
  "节奏明快的 游击手",
  "精准压枪的 控图手",
  "默契配合的 小队核心",
  "随时待命的 补位队员",
  "逆风翻盘的 突击手",
  "热爱涂地的 墨水专家",
  "身法灵动的 边路奇兵",
  "沉着冷静的 指挥官",
  "全神贯注的 挑战者",
];

const MY_TITLES = [
  "热衷于 区域控制",
  "全力冲刺的 前排手",
  "冷静补枪的 涂地达人",
];

const WEAPON_GEAR: Record<string, GearPiece[]> = {
  斯普拉射击枪: [
    {
      slot: "head",
      name: "海胆BB帽",
      brand: "帆立",
      main: "回归",
      subs: ["游泳速度提升", "超级跳跃时间缩短", "对手墨汁影响减轻"],
    },
    {
      slot: "clothing",
      name: "无法无天T恤配手链",
      brand: "无法无天",
      main: "忍者鱿鱼",
      subs: ["游泳速度提升", "副武器影响减轻", "行动强化"],
    },
    {
      slot: "shoes",
      name: "虾蛄关节运动鞋",
      brand: "鱿皇",
      main: "隐身跳跃",
      subs: ["游泳速度提升", "特殊武器减少量降低", "行动强化"],
    },
  ],
  斯普拉滚筒: [
    {
      slot: "head",
      name: "飞行员护目镜",
      brand: "锻品",
      main: "回归",
      subs: ["游泳速度提升", "副武器效率提升", "超级跳跃时间缩短"],
    },
    {
      slot: "clothing",
      name: "巴哈连帽上衣 天蓝色",
      brand: "海月",
      main: "忍者鱿鱼",
      subs: ["游泳速度提升", "游泳速度提升", "副武器影响减轻"],
    },
    {
      slot: "shoes",
      name: "磨砂皮革靴xSJ",
      brand: "罗肯贝格",
      main: "隐身跳跃",
      subs: ["游泳速度提升", "对手墨汁影响减轻", "特殊武器减少量降低"],
    },
  ],
  电动马达滚筒: [
    {
      slot: "head",
      name: "工作室耳机",
      brand: "锻品",
      main: "主武器效率提升",
      subs: ["墨汁回复力提升", "超级跳跃时间缩短", "副武器影响减轻"],
    },
    {
      slot: "clothing",
      name: "长腿护甲 莱姆绿",
      brand: "鱿皇",
      main: "最后冲刺",
      subs: ["主武器效率提升", "游泳速度提升", "对手墨汁影响减轻"],
    },
    {
      slot: "shoes",
      name: "摇滚靴 粉红色",
      brand: "罗肯贝格",
      main: "隐身跳跃",
      subs: ["主武器效率提升", "特殊武器增加量提升", "特殊武器减少量降低"],
    },
  ],
  新叶射击枪: [
    {
      slot: "head",
      name: "海胆BB帽",
      brand: "帆立",
      main: "最后冲刺",
      subs: ["副武器效率提升", "墨汁回复力提升", "特殊武器增加量提升"],
    },
    {
      slot: "clothing",
      name: "巴哈连帽上衣 天蓝色",
      brand: "海月",
      main: "副武器效率提升",
      subs: ["副武器效率提升", "特殊武器增加量提升", "副武器影响减轻"],
    },
    {
      slot: "shoes",
      name: "虾蛄关节运动鞋",
      brand: "鱿皇",
      main: "特殊武器增加量提升",
      subs: ["游泳速度提升", "超级跳跃时间缩短", "对手墨汁影响减轻"],
    },
  ],
  窄域标记枪: [
    {
      slot: "head",
      name: "飞行员护目镜",
      brand: "锻品",
      main: "复活时间缩短",
      subs: ["游泳速度提升", "超级跳跃时间缩短", "对手墨汁影响减轻"],
    },
    {
      slot: "clothing",
      name: "无法无天T恤配手链",
      brand: "无法无天",
      main: "复活时间缩短",
      subs: ["复活时间缩短", "游泳速度提升", "副武器影响减轻"],
    },
    {
      slot: "shoes",
      name: "摇滚靴 粉红色",
      brand: "罗肯贝格",
      main: "隐身跳跃",
      subs: ["复活时间缩短", "行动强化", "特殊武器减少量降低"],
    },
  ],
  桶装旋转枪: [
    {
      slot: "head",
      name: "工作室耳机",
      brand: "锻品",
      main: "人类移动速度提升",
      subs: ["人类移动速度提升", "对手墨汁影响减轻", "超级跳跃时间缩短"],
    },
    {
      slot: "clothing",
      name: "长腿护甲 莱姆绿",
      brand: "鱿皇",
      main: "人类移动速度提升",
      subs: ["人类移动速度提升", "特殊武器增加量提升", "副武器影响减轻"],
    },
    {
      slot: "shoes",
      name: "磨砂皮革靴xSJ",
      brand: "罗肯贝格",
      main: "对物体攻击力提升",
      subs: ["人类移动速度提升", "游泳速度提升", "特殊武器减少量降低"],
    },
  ],
};

const ALT_SUBS = [
  "游泳速度提升",
  "超级跳跃时间缩短",
  "副武器影响减轻",
  "对手墨汁影响减轻",
  "特殊武器减少量降低",
  "行动强化",
];

function gearForWeapon(weapon: string, seed: number): GearPiece[] {
  const base = WEAPON_GEAR[weapon] ?? WEAPON_GEAR["斯普拉射击枪"];
  return base.map((piece, idx) => {
    const subs = piece.subs ? [...piece.subs] : [];
    if (seed % 3 === 1 && subs.length === 3 && idx === 1) {
      subs[2] = ALT_SUBS[(seed + idx) % ALT_SUBS.length];
    } else if (seed % 4 === 2 && subs.length === 3 && idx === 2) {
      subs.pop();
    }
    return {
      slot: piece.slot,
      name: piece.name,
      brand: piece.brand,
      main: piece.main,
      subs,
    };
  });
}

const DEMO_SELF_NAME = "Demo_Me";
const DEMO_PLAYER_NAMES = [
  "Demo_01",
  "テスト01",
  "Demo_02",
  "サンプル1",
  "Demo_03",
  "テスト02",
  "Demo_04",
  "サンプル2",
  "Demo_05",
  "テスト03",
  "Demo_06",
  "サンプル3",
  "Demo_07",
  "テスト04",
  "Demo_08",
  "サンプル4",
];

function enrichPlayer(
  p: Player,
  i: number,
  teamIdx: number,
  slotIdx: number,
  row: Battle,
): Player {
  const seed = i * 17 + teamIdx * 31 + slotIdx * 13;
  const name = p.me
    ? DEMO_SELF_NAME
    : DEMO_PLAYER_NAMES[(i * 7 + teamIdx * 4 + slotIdx) % DEMO_PLAYER_NAMES.length];
  const tag = p.me
    ? "0000"
    : String(1 + ((i * 137 + teamIdx * 419 + slotIdx * 211) % 9999)).padStart(
        4,
        "0",
      );
  const title = p.me
    ? MY_TITLES[Math.floor(i / 20) % MY_TITLES.length]
    : PLAYER_TITLES[seed % PLAYER_TITLES.length];
  const hasCrown = p.me
    ? (i >= 45 && (row.kills ?? 0) >= 8) || i === 58 || i === 59
    : (p.kills ?? 0) >= 7 && (i + teamIdx + slotIdx) % 5 === 0;
  const nplPool = [
    { background: "11016", textColor: "#f9e0ff" },
    { background: "11015", textColor: "#070200" },
    { background: "11001", textColor: "#011f66" },
    { background: "11002", textColor: "#8f102c" },
    { background: "11003", textColor: "#bc4d01" },
    { background: "11004", textColor: "#4092c5" },
  ];
  const badgeSets: (string | null)[][] = [
    ["4100801", "3102001", "4100800"],
    ["3102001", "4100800", null],
    ["4100800", "3102000", "3102001"],
    ["3102000", "4100801", null],
  ];
  const pickedNpl = p.me ? nplPool[0] : nplPool[(seed + 1) % nplPool.length];
  const pickedBadges = p.me ? badgeSets[0] : badgeSets[seed % badgeSets.length];
  return {
    ...p,
    name,
    tag,
    title,
    ...(hasCrown ? { crown: "x" } : {}),
    nameplate: {
      background: pickedNpl.background,
      textColor: pickedNpl.textColor,
      badges: pickedBadges,
    },
    gear: gearForWeapon(p.weapon, seed),
  };
}

const DEMO_REVIEWS: Record<
  number,
  { notes: string; tags: string[]; favorite: boolean }
> = {
  12: {
    notes:
      "中盘丢塔后复活节奏脱节，急着单人踩塔被交叉火力带走，应该等队友攒好大招一起反打。",
    tags: ["反打", "节奏"],
    favorite: false,
  },
  18: {
    notes:
      "最后一波推进时和队友同步交大招清高台，护送鱼虎一口气直达终点 KO。",
    tags: ["推进", "大招同步"],
    favorite: true,
  },
  33: {
    notes:
      "低阵亡稳控中场转角视野，靠边路潜伏先手秒掉后排，顺利推过二关直接结束。",
    tags: ["前压", "视野"],
    favorite: false,
  },
  38: {
    notes:
      "S+4 升段局！最后三十秒果断拉扯换位守住关口，靠人数差拖完计时拿下关键胜利。",
    tags: ["升段战", "残局", "守点"],
    favorite: true,
  },
  47: {
    notes:
      "桥面正面强对枪吃亏太多次，被对手长手卡住中路，应该多利用桥下绕后打侧翼。",
    tags: ["对枪", "绕后"],
    favorite: false,
  },
  52: {
    notes:
      "加时阶段为了抢塔露出身位，漏掉了侧翼潜伏的滚筒，残局站位需要更靠掩体。",
    tags: ["残局", "站位"],
    favorite: false,
  },
  55: {
    notes:
      "逆风局稳住心态在遗迹二关反打成功，联手大招反推拿回领先并守到终场。",
    tags: ["反打", "守点", "大招同步"],
    favorite: true,
  },
  58: {
    notes:
      "晋级 S+5 的决胜局！中场首波控图顺利，残局双杀保住鱼虎优势，值得反复回看。",
    tags: ["推进", "升段战", "残局"],
    favorite: true,
  },
};

function enrichDemoBattle(row: Battle, i: number): Battle {
  const win = row.result === "win";
  const rank = demoRankInfo(i, win);
  const power = demoPowerProgression(i, win);
  const streak = demoWinStreak(i, win);
  const [ourColor, theirColor] = TEAM_COLORS[i % TEAM_COLORS.length];
  const review = DEMO_REVIEWS[i];
  const replayCode = DEMO_REPLAY_CODES[i];

  return {
    ...row,
    favorite: review ? review.favorite : false,
    notes: review ? review.notes : "",
    tags: review ? [...review.tags] : [],
    rankBefore: rank.rankBefore,
    rankAfter: rank.rankAfter,
    rankExpChange: rank.rankExpChange,
    ...(rank.rankUp ? { rankUp: true } : {}),
    powerKind: "蛮颓开放分",
    powerBefore: power.before,
    powerAfter: power.after,
    medals: demoMedals(row, i),
    ...(replayCode ? { replayCode } : {}),
    teams: [
      {
        color: ourColor,
        ...(streak >= 2 ? { streak } : {}),
      },
      { color: theirColor },
    ],
    players: row.players?.map((team, ti) =>
      team.map((player, si) => enrichPlayer(player, i, ti, si, row)),
    ),
  };
}

const weapons = [
  "斯普拉射击枪",
  "斯普拉滚筒",
  "电动马达滚筒",
  "新叶射击枪",
  "窄域标记枪",
  "桶装旋转枪",
];

function demoPlayers(row: Battle, i: number, sizes = [4, 4]): Player[][] {
  return sizes.map((size, t) =>
    Array.from({ length: size }, (_, n) => {
      const me = !n && !t;
      return {
        name: me ? "我" : "选手 " + (n + 1 + t * 4),
        me,
        weapon: me ? row.weapon : weapons[(i + n + t) % 6],
        kills: me ? row.kills : (i + n + t) % 9,
        assists: me ? row.assists : n,
        deaths: me ? row.deaths : 2 + ((i + n * t) % 7),
        specials: me ? row.specials : n + 1,
        ink: me ? row.ink : 630 + 17 * n + 12 * t,
        disconnected: false,
      };
    }),
  );
}

export function demoBattles(): Battle[] {
  const stages = [
    "海女美术大学",
    "真鲭跨海大桥",
    "鬼头刀 SPA 度假区",
    "鱼露遗迹",
    "竹蛏疏洪道",
    "金眼鲷美术馆",
  ];

  const open = Array.from({ length: 60 }, (_, i): Battle => {
    const j = i % 20,
      win = demoWinAt(i);
    const mode = ["area", "yagura", "hoko"][Math.floor(i / 7) % 3];
    const w = weapons[[0, 1, 0, 2, 3, 0, 1, 0, 0, 1][i % 10]],
      k = [7, 4, 2, 8, 4, 10, 6, 3, 6, 8, 11, 5, 4, 7, 9, 5, 6, 1, 7, 12][j],
      d = [4, 2, 7, 4, 6, 3, 5, 7, 4, 5, 6, 8, 7, 2, 5, 8, 4, 6, 5, 3][j],
      a = i % 5,
      ko = i % 3 === 0;
    const row: Battle = {
      id: "sample-" + i,
      source: "演示",
      time: new Date(2026, 8, 10 + Math.floor(i / 20), 18, j * 7).getTime(),
      duration: ko ? 90 + ((i * 23) % 180) : 300 + (i % 23),
      mode,
      lobby: "bankara_open",
      stage: stages[(Math.floor(i / 7) % 3) * 2 + (j % 2)],
      weapon: w,
      version: "5.0.0",
      result: win ? "win" : "lose",
      ko,
      kills: k,
      assists: a,
      deaths: d,
      specials: (j % 4) + 1,
      ink: 574 + ((i * 73) % 607),
      ours: win ? (ko ? 100 : 85) : 32,
      theirs: win ? 42 : ko ? 100 : 88,
      scoreUnit: "分",
    };

    row.players = demoPlayers(row, i);
    return enrichDemoBattle(row, i);
  });
  return open.concat(demoRuleBattles());
}

type DemoSet = [
  day: number,
  hour: number,
  mode: string,
  lobby: string,
  stages: [string, string],
];

const demoSets: DemoSet[] = [
  [8, 13, "asari", "xmatch", ["十路通高架桥下", "贝见亭"]],
  [8, 16, "nawabari", "regular", ["鳗鲶区", "比目鱼住宅区"]],
  [9, 20, "yagura", "private", ["座头购物中心", "旗鱼机场"]],
  [11, 21, "nawabari", "splatfest_open", ["鲟鱼造船厂", "臭鱼干温泉"]],
  [11, 22, "tricolor", "splatfest", ["蛮颓大巨蛋", "蛮颓大巨蛋"]],
  [12, 11, "area", "event", ["鬼蝠鲼玛利亚号", "葱鲔鱼煤矿场"]],
  [12, 14, "asari", "bankara_challenge", ["竹蛏疏洪道", "金眼鲷美术馆"]],
  [12, 16, "nawabari", "regular", ["鱼露遗迹", "真鲭跨海大桥"]],
];

export function demoRuleBattles(): Battle[] {
  return demoSets.flatMap(([day, hour, mode, queue, stages], set) =>
    Array.from({ length: 5 }, (_, j): Battle => {
      const i = set * 5 + j;
      const lobby =
        queue === "splatfest_open" && j >= 3 ? "splatfest_challenge" : queue;
      const tri = mode === "tricolor";
      const turf = mode === "nawabari" || tri;
      const attack = tri && j % 2 === 1;
      const win = [true, false, true, false, true][(set + j) % 5];
      const ko = !turf && j % 3 === 0;
      const high = tri ? 38.2 + j : turf ? 49.5 + j : ko ? 100 : 81 + j;
      const low = tri ? 29.1 - j : turf ? 41.3 - j : 36 + j;
      const [ours, theirs] = win ? [high, low] : [low, high];
      const [a, b] = TEAM_COLORS[i % TEAM_COLORS.length];
      const row: Battle = {
        id: "sample-rule-" + i,
        source: "演示",
        time: new Date(2026, 8, day, hour, j * 8).getTime(),
        duration: turf ? 180 : ko ? 108 + j * 29 : 300 + j * 3,
        mode,
        lobby,
        stage: stages[j % 2],
        weapon: weapons[(i + 1) % 4],
        version: "5.0.0",
        result: win ? "win" : "lose",
        ...(turf ? {} : { ko }),
        kills: (win ? 6 : 2) + (i % 5),
        assists: i % 4,
        deaths: 2 + j,
        specials: 1 + (i % 3),
        ink: 670 + ((i * 61) % 595),
        ours,
        theirs,
        scoreUnit: turf ? "%" : "分",
        teams: [{ color: a }, { color: b }],
      };
      if (tri) {
        row.third = 25.4;
        row.issue = "三队比赛";
        row.teams = [
          {
            color: "#dc6128",
            name: "日出",
            role: attack ? "attacker" : "defender",
          },
          {
            color: "#624ae8",
            name: "星夜",
            role: attack ? "defender" : "attacker",
          },
          { color: "#a3d830", name: "午后", role: "attacker" },
        ];
      } else if (lobby === "event") {
        row.eventName = "跳跃大作战";
      } else if (lobby === "xmatch") {
        row.powerKind = "X 战力";
        const power = [1880, 1900, 1887, 1909, 1892, 1915];
        row.powerBefore = power[j];
        row.powerAfter = power[j + 1];
      }
      row.medals = demoMedals(row, i);
      const sizes = tri ? (attack ? [2, 4, 2] : [4, 2, 2]) : undefined;
      row.players = demoPlayers(row, i, sizes).map((team, t) =>
        team.map((player, n) => enrichPlayer(player, i, t, n, row)),
      );
      return row;
    }),
  );
}

type CoopSeed = {
  id: string;
  dayOffset: number;
  hour: number;
  minute: number;
  stage: string;
  rule: CoopShift["rule"];
  hazardLevel: number;
  gradePoint: number;
  gradePointDelta: number;
  cleared: boolean;
  clearedWaves: number;
  failReason?: "全军覆没" | "时间到";
  king?: "横纲" | "辰龙" | "巨颚" | "头目联合";
  kingDefeated?: boolean;
  scales?: { bronze: number; silver: number; gold: number };
  waves: CoopWave[];
  weaponSet: string[];
  favorite?: boolean;
  notes?: string;
  tags?: string[];
};

const COOP_MATES = [
  "Demo_01",
  "テスト01",
  "Demo_02",
  "サンプル1",
  "Demo_03",
  "テスト02",
];
const COOP_UNIFORMS = [
  "打工连身工作服 新叶",
  "打工连身工作服 橘色",
  "打工连身工作服 绿色",
  "打工连身工作服 黄色",
  "打工连身工作服 粉红色",
  "打工连身工作服 银色",
  "打工连身工作服 金色",
];
const COOP_SPECIALS = [
  "赞气弹",
  "喷射背包",
  "弹跳声呐",
  "帝王鱿鱼",
  "扩音器镭射5.1ch",
  "螃蟹坦克",
  "鲨鱼坐骑",
  "三重龙卷风",
  "终极着陆",
];
const COOP_BOSS_POOL = [
  "炸弹鱼",
  "铁板鱼",
  "铁球鱼",
  "垫肩飞鱼",
  "高塔鱼",
  "蛇鱼",
  "鼹鼠鱼",
  "蝙蝠鱼",
  "柱鱼",
  "潜水鱼",
  "锅盖鱼",
];
const COOP_TITLES = [
  "冷静扑拙的 涂地达人",
  "全力冲刺的 前排手",
  "沉着冷静的 指挥官",
  "无畏风浪的 搬运员",
  "擅长救援的 打工前辈",
  "节奏稳健的 守篮手",
];
const COOP_NPLS = [
  { background: "2303", badges: ["5220000", "5230000", "5210000"] },
  { background: "2101", badges: ["5000070", "5210100"] },
  { background: "2001", badges: ["5000010", "5000020", "5210200"] },
  { background: "2003", badges: ["5000060", "5210000"] },
  { background: "2004", badges: ["5211000", "5000080", "5000090"] },
  { background: "2202", badges: ["5000040", "5110000"] },
];

function buildCoopPlayers(
  seed: CoopSeed,
  idx: number,
  totalGolden: number,
  totalPower: number,
): CoopPlayer[] {
  const waveCount = seed.rule === "eggstra_work" ? 5 : 3;
  const rare = [
    "熊先生印章爆破枪", "熊先生印章防空伞", "熊先生印章狙击枪", "熊先生印章滚筒",
    "熊先生印章猎鱼弓", "熊先生印章机动枪", "熊先生印章泼桶", "熊先生印章刮水刀",
  ];
  const random = [
    "新叶射击枪", "电动马达滚筒", "桶装旋转枪", "双重清洁枪",
    "回旋泼桶", "窄域标记枪", "熊先生印章猎鱼弓", "三发猎鱼弓",
  ];
  const weights = [0.29, 0.26, 0.24, 0.21];
  const powerWeights = [0.28, 0.26, 0.24, 0.22];
  let remGolden = totalGolden;
  let remPower = totalPower;
  return [0, 1, 2, 3].map((slot) => {
    const isLast = slot === 3;
    const golden = isLast
      ? remGolden
      : Math.max(8, Math.round(totalGolden * weights[slot]));
    remGolden -= golden;
    const power = isLast
      ? remPower
      : Math.max(200, Math.round(totalPower * powerWeights[slot]));
    remPower -= power;
    const weapons = Array.from(
      { length: waveCount },
      (_, wave) => {
        const weapon = seed.weaponSet[(slot + wave) % seed.weaponSet.length];
        const index = slot + wave * 3;
        if (weapon === "随机武器（稀有）") return rare[index % rare.length];
        if (weapon === "随机武器") return random[index % random.length];
        return weapon;
      },
    );
    const npl = COOP_NPLS[(idx + slot) % COOP_NPLS.length];
    return {
      name:
        slot === 0
          ? DEMO_SELF_NAME
          : COOP_MATES[(idx + slot) % COOP_MATES.length],
      ...(slot === 0 ? { me: true } : {}),
      weapons,
      species: (idx + slot) % 2 === 0 ? "INKLING" : "OCTOLING",
      special: COOP_SPECIALS[(idx + slot * 2) % COOP_SPECIALS.length],
      uniform:
        slot === 0
          ? "打工连身工作服 新叶"
          : COOP_UNIFORMS[(idx + slot) % COOP_UNIFORMS.length],
      tag: slot === 0 ? "0000" : String(7100 + idx * 17 + slot * 53).slice(-4),
      title: COOP_TITLES[(idx + slot) % COOP_TITLES.length],
      nameplate: {
        background: npl.background,
        badges: [...npl.badges],
      },
      golden,
      assist: 2 + ((idx + slot * 2) % 6),
      power,
      rescues: (seed.cleared ? 1 : 2) + ((idx + slot) % 4),
      rescued: (seed.cleared ? 0 : 2) + ((idx + slot * 3) % 3),
      bosses: 5 + ((idx * 3 + slot * 2) % 9),
      disconnected: false,
    };
  });
}

function buildCoopBosses(seed: CoopSeed, idx: number): CoopBossStat[] {
  const count = seed.rule === "eggstra_work" ? 7 : 6;
  return Array.from({ length: count }, (_, b) => {
    const name = COOP_BOSS_POOL[(idx * 2 + b) % COOP_BOSS_POOL.length];
    const appearances = 3 + ((idx + b * 2) % 5);
    const missed = seed.cleared ? (b % 3 === 0 ? 1 : 0) : 1 + (b % 2);
    const teamDefeated = Math.max(1, appearances - missed);
    const defeated = Math.min(teamDefeated, 1 + ((idx + b) % 3));
    return { name, appearances, teamDefeated, defeated };
  });
}

const COOP_SEEDS: CoopSeed[] = [
  {
    id: "demo-coop-1",
    dayOffset: 2,
    hour: 22,
    minute: 15,
    stage: "麦年海洋发电所",
    rule: "regular",
    hazardLevel: 224,
    gradePoint: 260,
    gradePointDelta: 20,
    cleared: true,
    clearedWaves: 3,
    king: "横纲",
    kingDefeated: true,
    scales: { bronze: 8, silver: 3, gold: 1 },
    waves: [
      { num: 1, tide: "normal", quota: 26, delivered: 38, appearances: 52, cleared: true },
      { num: 2, tide: "high", event: "雾", quota: 28, delivered: 44, appearances: 58, cleared: true },
      { num: 3, tide: "low", quota: 30, delivered: 42, appearances: 56, cleared: true },
      { num: 4, tide: "normal", cleared: true },
    ],
    weaponSet: ["斯普拉射击枪", "碳纤维滚筒", "斯普拉蓄力狙击枪", "回旋泼桶"],
    favorite: true,
    notes: "满潮雾天全员靠篮边拉金鲑鱼，EX 局用加农炮稳清周边 Boss，提前 18 秒击倒横纲！",
    tags: ["横纲击倒", "满潮雾", "高危险度"],
  },
  {
    id: "demo-coop-2",
    dayOffset: 2,
    hour: 21,
    minute: 50,
    stage: "海女美术大学",
    rule: "big_run",
    hazardLevel: 235,
    gradePoint: 240,
    gradePointDelta: 20,
    cleared: true,
    clearedWaves: 3,
    king: "巨颚",
    kingDefeated: true,
    scales: { bronze: 7, silver: 4, gold: 2 },
    waves: [
      { num: 1, tide: "normal", quota: 28, delivered: 48, appearances: 64, cleared: true },
      { num: 2, tide: "low", event: "走私鱼来袭", quota: 30, delivered: 54, appearances: 68, cleared: true },
      { num: 3, tide: "high", quota: 32, delivered: 46, appearances: 62, cleared: true },
      { num: 4, tide: "high", cleared: true },
    ],
    weaponSet: ["窄域标记枪", "斯普拉机动枪", "飞溅泼桶", ".96加仑"],
    favorite: true,
    notes: "大型跑 148 金鲑鱼卵个人新高！W2 走私鱼来袭吸蛋衔接极顺，EX-WAVE 巨颚咬击反杀两只垫肩飞鱼。",
    tags: ["大型跑", "巨颚击倒", "高金鲑鱼卵"],
  },
  {
    id: "demo-coop-3",
    dayOffset: 2,
    hour: 21,
    minute: 22,
    stage: "漂浮落难船",
    rule: "eggstra_work",
    hazardLevel: 218,
    gradePoint: 220,
    gradePointDelta: 0,
    cleared: true,
    clearedWaves: 5,
    waves: [
      { num: 1, tide: "normal", quota: 22, delivered: 38, appearances: 48, cleared: true },
      { num: 2, tide: "high", event: "烤架鱼进发", quota: 26, delivered: 42, appearances: 52, cleared: true },
      { num: 3, tide: "low", event: "巨型龙卷风", quota: 28, delivered: 45, appearances: 54, cleared: true },
      { num: 4, tide: "normal", quota: 30, delivered: 41, appearances: 56, cleared: true },
      { num: 5, tide: "high", quota: 32, delivered: 44, appearances: 60, cleared: true },
    ],
    weaponSet: ["斯普拉射击枪", "斯普拉滚筒", "桶装旋转枪", "喷射清洁枪"],
    favorite: true,
    notes: "团队打工竞赛 5 波全通 210 枚金鲑鱼卵！WAVE 2 烤架鱼进发固定楼梯引怪、WAVE 3 巨型龙卷风接力投掷零失误。",
    tags: ["团队打工竞赛", "烤架鱼进发", "5波通关"],
  },
  {
    id: "demo-coop-4",
    dayOffset: 2,
    hour: 20,
    minute: 55,
    stage: "新卷堡",
    rule: "regular",
    hazardLevel: 204,
    gradePoint: 200,
    gradePointDelta: -10,
    cleared: false,
    clearedWaves: 2,
    failReason: "全军覆没",
    waves: [
      { num: 1, tide: "normal", quota: 24, delivered: 33, appearances: 46, cleared: true },
      { num: 2, tide: "high", event: "狂潮", quota: 27, delivered: 31, appearances: 44, cleared: true },
      { num: 3, tide: "high", quota: 29, delivered: 24, appearances: 48, cleared: false },
    ],
    weaponSet: ["新叶射击枪", "电动马达滚筒", "飞溅泼桶", "远距爆破枪"],
    notes: "",
    tags: [],
  },
  {
    id: "demo-coop-5",
    dayOffset: 1,
    hour: 22,
    minute: 10,
    stage: "生筋子系统交流道遗址",
    rule: "regular",
    hazardLevel: 212,
    gradePoint: 210,
    gradePointDelta: 20,
    cleared: true,
    clearedWaves: 3,
    king: "头目联合",
    kingDefeated: false,
    scales: { bronze: 9, silver: 2, gold: 0 },
    waves: [
      { num: 1, tide: "low", event: "泥鲑鱼喷发", quota: 25, delivered: 36, appearances: 49, cleared: true },
      { num: 2, tide: "normal", quota: 27, delivered: 39, appearances: 52, cleared: true },
      { num: 3, tide: "normal", event: "雾", quota: 29, delivered: 40, appearances: 54, cleared: true },
      { num: 4, tide: "normal", cleared: false },
    ],
    weaponSet: ["斯普拉射击枪", "桶装旋转枪", "双重清洁枪", "随机武器"],
  },
  {
    id: "demo-coop-6",
    dayOffset: 1,
    hour: 21,
    minute: 42,
    stage: "鲑坝",
    rule: "regular",
    hazardLevel: 196,
    gradePoint: 190,
    gradePointDelta: 20,
    cleared: true,
    clearedWaves: 3,
    waves: [
      { num: 1, tide: "normal", quota: 23, delivered: 34, appearances: 45, cleared: true },
      { num: 2, tide: "low", event: "巨型龙卷风", quota: 25, delivered: 38, appearances: 46, cleared: true },
      { num: 3, tide: "high", quota: 27, delivered: 35, appearances: 48, cleared: true },
    ],
    weaponSet: ["窄域标记枪", "斯普拉滚筒", "碳纤维滚筒", "喷射清洁枪"],
  },
  {
    id: "demo-coop-7",
    dayOffset: 1,
    hour: 21,
    minute: 15,
    stage: "海女美术大学",
    rule: "big_run",
    hazardLevel: 230,
    gradePoint: 170,
    gradePointDelta: -10,
    cleared: false,
    clearedWaves: 2,
    failReason: "时间到",
    waves: [
      { num: 1, tide: "normal", quota: 27, delivered: 41, appearances: 55, cleared: true },
      { num: 2, tide: "high", quota: 29, delivered: 36, appearances: 50, cleared: true },
      { num: 3, tide: "low", quota: 31, delivered: 27, appearances: 52, cleared: false },
    ],
    weaponSet: ["斯普拉射击枪", "飞溅泼桶", "电动马达滚筒", "斯普拉蓄力狙击枪"],
  },
  {
    id: "demo-coop-8",
    dayOffset: 1,
    hour: 20,
    minute: 48,
    stage: "新卷堡",
    rule: "eggstra_work",
    hazardLevel: 190,
    gradePoint: 180,
    gradePointDelta: 0,
    cleared: true,
    clearedWaves: 5,
    waves: [
      { num: 1, tide: "normal", quota: 20, delivered: 34, appearances: 44, cleared: true },
      { num: 2, tide: "low", quota: 24, delivered: 36, appearances: 48, cleared: true },
      { num: 3, tide: "high", event: "雾", quota: 26, delivered: 39, appearances: 50, cleared: true },
      { num: 4, tide: "normal", quota: 28, delivered: 38, appearances: 52, cleared: true },
      { num: 5, tide: "low", quota: 30, delivered: 41, appearances: 55, cleared: true },
    ],
    weaponSet: ["新叶射击枪", "桶装旋转枪", "斯普拉机动枪", "回旋泼桶"],
  },
  {
    id: "demo-coop-9",
    dayOffset: 0,
    hour: 22,
    minute: 5,
    stage: "漂浮落难船",
    rule: "regular",
    hazardLevel: 182,
    gradePoint: 160,
    gradePointDelta: 20,
    cleared: true,
    clearedWaves: 3,
    king: "横纲",
    kingDefeated: false,
    scales: { bronze: 8, silver: 1, gold: 0 },
    waves: [
      { num: 1, tide: "normal", quota: 22, delivered: 31, appearances: 42, cleared: true },
      { num: 2, tide: "high", quota: 24, delivered: 33, appearances: 46, cleared: true },
      { num: 3, tide: "normal", event: "走私鱼来袭", quota: 26, delivered: 37, appearances: 48, cleared: true },
      { num: 4, tide: "low", cleared: false },
    ],
    weaponSet: ["斯普拉射击枪", "斯普拉滚筒", "飞溅泼桶", "三发猎鱼弓"],
  },
  {
    id: "demo-coop-10",
    dayOffset: 0,
    hour: 21,
    minute: 38,
    stage: "麦年海洋发电所",
    rule: "regular",
    hazardLevel: 175,
    gradePoint: 140,
    gradePointDelta: 20,
    cleared: true,
    clearedWaves: 3,
    waves: [
      { num: 1, tide: "low", quota: 21, delivered: 30, appearances: 40, cleared: true },
      { num: 2, tide: "normal", event: "烤架鱼进发", quota: 23, delivered: 32, appearances: 43, cleared: true },
      { num: 3, tide: "normal", quota: 25, delivered: 34, appearances: 47, cleared: true },
    ],
    weaponSet: Array<string>(4).fill("随机武器"),
  },
  {
    id: "demo-coop-11",
    dayOffset: 0,
    hour: 21,
    minute: 10,
    stage: "生筋子系统交流道遗址",
    rule: "regular",
    hazardLevel: 165,
    gradePoint: 100,
    gradePointDelta: -20,
    cleared: false,
    clearedWaves: 1,
    failReason: "全军覆没",
    waves: [
      { num: 1, tide: "normal", quota: 20, delivered: 26, appearances: 38, cleared: true },
      { num: 2, tide: "high", event: "狂潮", quota: 22, delivered: 17, appearances: 35, cleared: false },
    ],
    weaponSet: ["窄域标记枪", "碳纤维滚筒", "远距爆破枪", "回旋泼桶"],
  },
  {
    id: "demo-coop-12",
    dayOffset: 0,
    hour: 20,
    minute: 40,
    stage: "鲑坝",
    rule: "regular",
    hazardLevel: 155,
    gradePoint: 60,
    gradePointDelta: 20,
    cleared: true,
    clearedWaves: 3,
    waves: [
      { num: 1, tide: "normal", quota: 19, delivered: 28, appearances: 38, cleared: true },
      { num: 2, tide: "low", quota: 21, delivered: 31, appearances: 41, cleared: true },
      { num: 3, tide: "normal", quota: 23, delivered: 33, appearances: 44, cleared: true },
    ],
    weaponSet: Array<string>(4).fill("随机武器（稀有）"),
  },
];

export function demoCoops(): CoopShift[] {
  return COOP_SEEDS.map((seed, idx): CoopShift => {
    const goldenEggs = seed.waves.reduce(
      (sum, w) => sum + (w.delivered ?? 0),
      0,
    );
    const powerEggs = 2100 + idx * 145 + goldenEggs * 14;
    const jobScore = Math.round(goldenEggs * 0.72 + powerEggs * 0.011);
    const jobRate = Math.round((2.1 + (seed.hazardLevel - 150) * 0.008) * 100) / 100;
    const jobBonus = seed.cleared ? 100 : 0;
    const jobPoint = Math.round(jobScore * jobRate + jobBonus);
    const players = buildCoopPlayers(seed, idx, goldenEggs, powerEggs);
    return {
      id: seed.id,
      source: "演示",
      time: new Date(
        2026,
        8,
        10 + seed.dayOffset,
        seed.hour,
        seed.minute,
      ).getTime(),
      stage: seed.stage,
      rule: seed.rule,
      suppliedWeapons: [...seed.weaponSet],
      hazardLevel: seed.hazardLevel,
      grade: "传说",
      gradePoint: seed.gradePoint,
      gradePointDelta: seed.gradePointDelta,
      jobPoint,
      jobScore,
      jobRate,
      jobBonus,
      cleared: seed.cleared,
      clearedWaves: seed.clearedWaves,
      goldenEggs,
      powerEggs,
      ...(seed.king ? { king: seed.king } : {}),
      ...(seed.kingDefeated !== undefined
        ? { kingDefeated: seed.kingDefeated }
        : {}),
      ...(seed.scales ? { scales: { ...seed.scales } } : {}),
      waves: seed.waves.map((w, wi) => ({
        ...w,
        specialUses: players
          .filter((_, pi) => (wi + pi + idx) % 3 === 0)
          .map((p) => p.special!)
          .filter(Boolean),
      })),
      players,
      bosses: buildCoopBosses(seed, idx),
      ...(seed.favorite ? { favorite: true } : {}),
      ...(seed.notes ? { notes: seed.notes } : {}),
      ...(seed.tags?.length ? { tags: [...seed.tags] } : {}),
      ...(seed.failReason ? { extra: { 失败原因: seed.failReason } } : {}),
    };
  });
}

export function demoMedia(): Media[] {
  return [
    {
      id: "demo-media-1",
      kind: "code",
      name: "竹蛏疏洪道 · 升段鱼虎复盘",
      code: DEMO_REPLAY_CODES[58],
      notes: "晋级 S+5 关键局回放码，重点复查中场控图与残局双杀站位。",
      links: [{ battleId: "sample-58", start: 0, end: 312 }],
      marks: [
        {
          id: "demo-mark-1",
          time: 48,
          title: "首波中场占点",
          tags: ["控图", "推进"],
          notes: "队友逼退后排后顺势占据河道高点，建立首波领先。",
        },
        {
          id: "demo-mark-2",
          time: 138,
          title: "残局双杀保点",
          tags: ["残局", "双杀"],
          notes: "绕掩体反打连收两名突进手，稳稳保住鱼虎优势。",
        },
      ],
    },
    {
      id: "demo-media-2",
      kind: "code",
      name: "鱼露遗迹 · 二关反打塔楼",
      code: DEMO_REPLAY_CODES[55],
      notes: "逆风塔楼反打局回放码，记录大招联动反推与终盘守点节奏。",
      links: [{ battleId: "sample-55", start: 0, end: 309 }],
      marks: [
        {
          id: "demo-mark-3",
          time: 95,
          title: "联大招反推",
          tags: ["反打", "大招同步"],
          notes: "双大招同步覆盖塔上与高台，打断对手推进势头。",
        },
        {
          id: "demo-mark-4",
          time: 170,
          title: "终盘稳守拿分",
          tags: ["守点", "终盘"],
          notes: "卡住二关转角压制返场路线，零失误守到终场。",
        },
      ],
    },
  ];
}

export function demoViews(): { name: string; q: Scope }[] {
  return [
    { name: "复盘收藏", q: { kind: "archive", fav: true } },
    {
      name: "KO 速胜",
      q: { kind: "standard", fields: { ko: ["KO"], result: ["win"] } },
    },
  ];
}
