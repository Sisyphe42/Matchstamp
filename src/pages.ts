import type { Page } from "./model";

export const pages: Record<Page, string> = {
  home: "总览",
  battles: "对局",
  analysis: "分析",
  media: "媒体",
  notes: "复盘",
  settings: "资料与设置",
};

export type WorkspacePage = Page | string;

export function pageLabel(
  page: string,
  tabs?: { id: string; label: string; route?: string }[],
): string {
  if (Object.hasOwn(pages, page)) return pages[page as Page];
  const matched = tabs?.find((tab) => tab.route === page || tab.id === page);
  return matched?.label ?? page;
}
