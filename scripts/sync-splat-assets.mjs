// Downloads Splatoon 3 gear, nameplate, and badge PNGs locally into ./splat-assets/
// from pinned Leanny/splat3 commit for personal local preview only.
// Original assets © Nintendo; data provided by Lean (github.com/Leanny/splat3).
// ./splat-assets/ is gitignored and never bundled into public distributions.
import fs from "node:fs";
import path from "node:path";

const COMMIT = "b669d55e0eef1f1a7f18cb7468c636ed7746c189";
const MUSH = "1200";
const OUT_DIR = path.resolve("splat-assets");
const CONCURRENCY = 12;

const norm = (s) => s.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();
const rawUrl = (rel) =>
  `https://raw.githubusercontent.com/Leanny/splat3/${COMMIT}/${rel}`;

async function fetchJson(rel) {
  const r = await fetch(rawUrl(rel), {
    headers: { "User-Agent": "Matchstamp-AssetSync/0.5" },
  });
  if (!r.ok) throw new Error(`${rel} -> HTTP ${r.status}`);
  return r.json();
}

async function downloadFile(rel, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return "skip";
  const r = await fetch(rawUrl(rel), {
    headers: { "User-Agent": "Matchstamp-AssetSync/0.5" },
  });
  if (!r.ok) return `miss:${r.status}`;
  const buf = Buffer.from(await r.arrayBuffer());
  fs.writeFileSync(dest, buf);
  return "ok";
}

async function runPool(tasks, limit) {
  let idx = 0;
  let ok = 0;
  let skip = 0;
  let miss = 0;
  async function worker() {
    while (idx < tasks.length) {
      const i = idx++;
      const res = await tasks[i]();
      if (res === "ok") ok++;
      else if (res === "skip") skip++;
      else miss++;
      if ((ok + skip + miss) % 100 === 0) {
        console.log(`Progress: ${ok + skip + miss}/${tasks.length} (new ${ok}, cached ${skip}, miss ${miss})`);
      }
    }
  }
  await Promise.all(Array.from({ length: limit }, worker));
  return { ok, skip, miss };
}

for (const sub of ["gear", "npl", "badge", "brand", "weapon", "coopSkin"]) {
  fs.mkdirSync(path.join(OUT_DIR, sub), { recursive: true });
}

console.log(`Fetching metadata from Leanny/splat3 @ ${COMMIT.slice(0, 12)}...`);
const [cn, en, jp, nplInfo, badgeInfo, headInfo, clothInfo, shoeInfo, weaponInfo] =
  await Promise.all([
    fetchJson("data/language/CNzh.json"),
    fetchJson("data/language/USen.json"),
    fetchJson("data/language/JPja.json"),
    fetchJson(`data/mush/${MUSH}/NamePlateBgInfo.json`),
    fetchJson(`data/mush/${MUSH}/BadgeInfo.json`),
    fetchJson(`data/mush/${MUSH}/GearInfoHead.json`),
    fetchJson(`data/mush/${MUSH}/GearInfoClothes.json`),
    fetchJson(`data/mush/${MUSH}/GearInfoShoes.json`),
    fetchJson(`data/mush/${MUSH}/WeaponInfoMain.json`),
  ]);

const index = {
  commit: COMMIT,
  gear: {},
  npl: {},
  badge: {},
  brand: {},
  weapon: {},
  coopSkin: {},
};
const tasks = [];

function registerGear(list, msgKey, prefix) {
  const langs = [cn[msgKey] || {}, en[msgKey] || {}, jp[msgKey] || {}];
  for (const g of list) {
    const rowId = g.__RowId;
    if (!rowId) continue;
    const file = `${rowId}.png`;
    const key = rowId.replace(new RegExp(`^${prefix}`), "");
    index.gear[norm(rowId)] = file;
    if (g.Id != null) index.gear[norm(String(g.Id))] = file;
    for (const dict of langs) {
      if (dict[key]) index.gear[norm(dict[key])] = file;
    }
    tasks.push(() =>
      downloadFile(`images/gear/${file}`, path.join(OUT_DIR, "gear", file)),
    );
  }
}

registerGear(headInfo, "CommonMsg/Gear/GearName_Head", "Hed_");
registerGear(clothInfo, "CommonMsg/Gear/GearName_Clothes", "Clt_");
registerGear(shoeInfo, "CommonMsg/Gear/GearName_Shoes", "Shs_");

const brandLangs = [
  cn["CommonMsg/Gear/GearBrandName"] || {},
  en["CommonMsg/Gear/GearBrandName"] || {},
  jp["CommonMsg/Gear/GearBrandName"] || {},
];
for (const code of Object.keys(brandLangs[0])) {
  if (!/^B\d+$/.test(code)) continue;
  const file = `${code}.png`;
  index.brand[norm(code)] = file;
  for (const dict of brandLangs) {
    if (dict[code]) index.brand[norm(dict[code])] = file;
  }
  tasks.push(() =>
    downloadFile(`images/brand/${file}`, path.join(OUT_DIR, "brand", file)),
  );
}

const weaponLangs = [
  cn["CommonMsg/Weapon/WeaponName_Main"] || {},
  en["CommonMsg/Weapon/WeaponName_Main"] || {},
  jp["CommonMsg/Weapon/WeaponName_Main"] || {},
];
const seenWeapons = new Set();
for (const w of weaponInfo) {
  const rowId = w.__RowId;
  if (!rowId || seenWeapons.has(rowId)) continue;
  if (/_Msn$|_Rival$|_Sdodr/.test(rowId)) continue;
  if (/_Coop$/.test(rowId) && !/_Bear_Coop$/.test(rowId)) continue;
  const imgStem = rowId.replace(/_Bear_Coop$/, "_Bear");
  seenWeapons.add(rowId);
  const file = `${imgStem}.png`;
  index.weapon[norm(rowId)] = file;
  index.weapon[norm(imgStem)] = file;
  for (const dict of weaponLangs) {
    if (dict[rowId]) index.weapon[norm(dict[rowId])] = file;
  }
  tasks.push(() =>
    downloadFile(
      `images/weapon_flat/Path_Wst_${imgStem}.png`,
      path.join(OUT_DIR, "weapon", file),
    ),
  );
}

const coopSkinLangs = [
  cn["CommonMsg/Coop/CoopSkinName"] || {},
  en["CommonMsg/Coop/CoopSkinName"] || {},
  jp["CommonMsg/Coop/CoopSkinName"] || {},
];
for (const code of Object.keys(coopSkinLangs[0])) {
  if (!/^COP\d+$/.test(code)) continue;
  const file = `${code}.png`;
  index.coopSkin[norm(code)] = file;
  for (const dict of coopSkinLangs) {
    if (dict[code]) index.coopSkin[norm(dict[code])] = file;
  }
  tasks.push(() =>
    downloadFile(
      `images/coopSkin/${file}`,
      path.join(OUT_DIR, "coopSkin", file),
    ),
  );
}

for (const n of nplInfo) {
  const rowId = n.__RowId;
  if (!rowId) continue;
  const file = `${rowId}.png`;
  const c = n.TextColor || { R: 1, G: 1, B: 1 };
  const hex = (v) =>
    Math.round(Math.max(0, Math.min(1, v)) * 255)
      .toString(16)
      .padStart(2, "0");
  const entry = { file, textColor: "#" + hex(c.R) + hex(c.G) + hex(c.B) };
  index.npl[norm(rowId)] = entry;
  if (n.Id != null) index.npl[norm(String(n.Id))] = entry;
  tasks.push(() =>
    downloadFile(`images/npl/${file}`, path.join(OUT_DIR, "npl", file)),
  );
}

for (const b of badgeInfo) {
  if (!b.Name) continue;
  const file = `Badge_${b.Name}.png`;
  index.badge[norm(b.Name)] = file;
  index.badge[norm(`Badge_${b.Name}`)] = file;
  if (b.Id != null) index.badge[norm(String(b.Id))] = file;
  tasks.push(() =>
    downloadFile(`images/badge/${file}`, path.join(OUT_DIR, "badge", file)),
  );
}

fs.writeFileSync(
  path.join(OUT_DIR, "index.json"),
  JSON.stringify(index),
  "utf8",
);
console.log(
  `Index written (${Object.keys(index.gear).length} gear keys, ${Object.keys(index.npl).length} npl keys, ${Object.keys(index.badge).length} badge keys). Downloading ${tasks.length} images...`,
);
const stats = await runPool(tasks, CONCURRENCY);
console.log("Done:", stats);
