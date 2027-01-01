import { pageLabel as defaultLabel, pages } from "../sdk/compat/pages";
import { hostLabel } from "./i18n";

export { pages };
export type { WorkspacePage } from "../sdk/compat/pages";

export function pageLabel(...args: Parameters<typeof defaultLabel>) {
  const label = defaultLabel(...args);
  return Object.hasOwn(pages, args[0]) ? hostLabel(label) : label;
}
