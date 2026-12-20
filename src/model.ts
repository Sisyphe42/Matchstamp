export type Player = {
  name: string;
  me?: boolean;
  weapon: string;
  kills?: number;
  assists?: number;
  deaths?: number;
  specials?: number;
  ink?: number;
  disconnected?: boolean;
};
export type Battle = {
  id: string;
  title?: string;
  time?: number;
  duration?: number;
  mode: string;
  lobby: string;
  stage: string;
  weapon: string;
  version: string;
  result: "win" | "lose" | "other";
  ko?: boolean;
  kills?: number;
  totalKills?: number;
  assists?: number;
  deaths?: number;
  specials?: number;
  ink?: number;
  ours?: number;
  theirs?: number;
  scoreUnit?: string;
  players?: Player[][];
  source: string;
  sourceId?: string;
  account?: string;
  batch?: string;
  issue?: string;
  favorite?: boolean;
  notes?: string;
  tags?: string[];
  session?: string;
  aliases?: string[];
  extra?: Record<string, string>;
};
export type Link = {
  battleId: string;
  start: number;
  end?: number;
  offset?: number;
};
export type Mark = {
  id: string;
  time: number;
  end?: number;
  title: string;
  tags?: string[];
  notes?: string;
};
export type Media = {
  id: string;
  kind: "video" | "image" | "code";
  name: string;
  notes?: string;
  code?: string;
  fingerprint?: string;
  links: Link[];
  marks: Mark[];
  position?: number;
  duration?: number;
};
export type Revision = {
  id: string;
  time: number;
  label: string;
  before?: Battle;
  after?: Battle;
};
export type Batch = {
  id: string;
  time: number;
  name: string;
  count: number;
  message?: string;
};
export type GameCover = { data: string; x: number; y: number };
export type Game = {
  id: string;
  name: string;
  style: "arcade" | "racing" | "arena" | "tactics";
  cover?: GameCover;
};
export type Profile = {
  game?: Game;
  id: string;
  name: string;
  demo?: boolean;
  battles: Battle[];
  media: Media[];
  history: Revision[];
  batches: Batch[];
  prefs: Record<string, unknown>;
};
export type Page =
  "home" | "battles" | "analysis" | "media" | "notes" | "settings";
export type Actions = {
  profile: Profile;
  rows: Battle[];
  update: (fn: (p: Profile) => void, afterSave?: () => void) => void;
  notify: (text: string) => void;
  detail: (id: string) => void;
  drill: (rows: Battle[], label: string) => void;
  goto: (page: Page) => void;
  edit: (battle?: Battle) => void;
  openMedia: (id?: string, time?: number) => void;
};
