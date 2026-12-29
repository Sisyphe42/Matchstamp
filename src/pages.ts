import type { Page } from "./model";

export const pages: Record<Page, string> = {
  home: "总览",
  battles: "对局",
  analysis: "分析",
  media: "媒体",
  notes: "复盘",
  settings: "资料与设置",
};

export const workspacePages = { ...pages, rotations: "轮换" };
export type WorkspacePage = keyof typeof workspacePages;
