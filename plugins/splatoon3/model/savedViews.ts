import type { Scope } from "../../../src/core";
import { demoViews } from "./demoData";
import { defaultGameId, gameId } from "../../../src/games";
import type { Profile } from "../../../src/model";

export type Saved = { name: string; q: Scope };

const presets = demoViews();

function sameScope(a: Scope, b?: Scope) {
  if (a === b) return true;
  if (!b) return false;
  const key = ({ fields, ...other }: Scope) =>
    JSON.stringify([
      Object.entries(other).sort(([a], [b]) => a.localeCompare(b)),
      Object.entries(fields ?? {}).sort(([a], [b]) => a.localeCompare(b)),
    ]);
  return key(a) === key(b);
}

export function defaultView(views: Saved[], scope?: Scope) {
  if (!scope) return;
  return (
    views.find((v) => v.q === scope) ?? views.find((v) => sameScope(v.q, scope))
  );
}

export function builtInView(p: Profile, view: Saved) {
  return Boolean(
    p.demo &&
    gameId(p) === defaultGameId &&
    presets.some(({ name, q }) => name === view.name && sameScope(q, view.q)),
  );
}

export function removeSavedView(
  p: Profile,
  views: Saved[],
  view: Saved,
  update: (fn: (d: { prefs: Record<string, unknown> }) => void) => void,
  notify: (text: string) => void,
) {
  if (builtInView(p, view) || !views.includes(view)) return;
  const isDefault =
    view === defaultView(views, p.prefs.scope as Scope | undefined);
  if (
    !confirm(
      "删除视图「" +
        view.name +
        "」？" +
        (isDefault ? "将同时取消该默认视图。" : "") +
        "对局记录会保留。",
    )
  )
    return;
  update((d) => {
    d.prefs.views = views.filter((v) => v !== view);
    if (isDefault) delete d.prefs.scope;
  });
  notify("视图已删除");
}
