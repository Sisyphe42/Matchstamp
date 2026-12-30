import type { Scope } from "./core";
import { demoViews } from "./demoData";
import { defaultGameId, gameId } from "./games";
import type { Profile } from "./model";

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
