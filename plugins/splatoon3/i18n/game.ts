import { getLanguage, msg, uiLabel } from "./index";
import terms from "./terms.json" with { type: "json" };
import weapons from "../data/weaponNames.json" with { type: "json" };
import medals from "../data/medalNames.json" with { type: "json" };
import gear from "../data/gearNames.json" with { type: "json" };
import { stages, stageName } from "../model/stageNames";
import {
  BUNDLED_BRAND_ALIASES,
  BUNDLED_WEAPON_ALIASES,
} from "../model/splatAliases";

const labels = new Map<string, string[]>(Object.entries(terms));
for (const [, zh, traditional, en, ja] of stages) {
  for (const name of [zh, traditional, en, ja]) labels.set(name, [en, ja]);
}
for (const [name, aliases] of Object.entries(weapons)) {
  const [, ja, zh] = aliases;
  const en = aliases.length === 5 ? aliases[3] : name;
  for (const value of [zh, en, ja]) labels.set(value, [en, ja]);
}
for (const [key, [zh, en, ja]] of BUNDLED_WEAPON_ALIASES) {
  if (key.endsWith("_Bear")) labels.set(zh, [en, ja]);
}
for (const [, names] of BUNDLED_BRAND_ALIASES) {
  if (names.length >= 3) labels.set(names[0], names.slice(-2));
}
for (const [en, zh] of Object.entries(gear)) labels.set(zh, [en]);
for (const [en, zh] of Object.entries(medals)) {
  const [name, rank] = zh.split(" No.");
  const japanese = labels.get(name)?.[1];
  labels.set(zh, [
    en,
    japanese && rank ? japanese + " No." + rank : japanese || en,
  ]);
}

// Only display known game fields. Keep the original value for keys, filters and exports.
export function term(value: string | null | undefined): string {
  const language = getLanguage();
  if (!value || language === "zh-CN") return value ?? "";
  const translations =
    labels.get(value) ??
    (value.includes(" ") ? labels.get(stageName(value)) : undefined);
  return (
    translations?.[language === "en" ? 0 : 1] ??
    translations?.[0] ??
    uiLabel(value)
  );
}

export function resultMark(win: boolean) {
  return msg(win ? "胜" : "负").slice(0, 1);
}

export function searchAliases(...fields: (string | undefined)[]) {
  return fields.flatMap((value) => (value ? (labels.get(value) ?? []) : []));
}
