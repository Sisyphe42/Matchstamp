import { MediaUpload, readBytes } from "./transfer";
import { gameId } from "../games";
import {
  getRegisteredPlugin,
  resolveGamePlugin,
} from "../host/registry/builtins";
import { retainAnalysis } from "../videoAnalysis";
import type { Profile } from "../model";
import { Access, OperationError, requireAccess } from "./access";
import { analyze, listRecords, getRecord } from "./records";
import {
  listMedia,
  getMedia,
  frames,
  ScanControl,
  inspectFile,
  fileFor,
} from "./media";
import { applyWrite } from "./write";
import { findClip, readHighlights, writeMarker } from "./highlights";
import {
  chunkSize,
  transferLimit,
  mediaCapabilities,
  mediaRequirements,
  type Command,
  type Grants,
  type Result,
} from "./protocol";

type Target = Extract<Command, { action: "open" }>["args"]["target"];
export type Destination = {
  target: Target;
  id?: string;
  highlight?: string;
  time?: number;
  coop?: boolean;
};
export type RuntimeHost = {
  current: () => Profile | undefined;
  tabs: () => { id: string; label: string }[];
  save: (edit: (p: Profile) => void) => Promise<void>;
  open: (to: Destination) => boolean | void;
};
export class RuntimeSession {
  private access: Access;
  private controller = new AbortController();
  private scans = new ScanControl();
  private upload = new MediaUpload();
  private profileId: string;
  private game: string;
  private decoding = false;

  constructor(
    private host: RuntimeHost,
    grants: Grants,
    private expiresAt: number,
  ) {
    const p = host.current();
    requireAccess(p, "请先打开要共享的档案。");
    this.profileId = p.id;
    this.game = gameId(p);
    this.access = new Access({ ...grants });
    if (grants.media && grants.analysis) retainAnalysis(this.controller.signal);
  }
  close() {
    this.controller.abort();
    this.scans.close();
    this.upload.close();
  }
  private assertScope(p: Profile | undefined): asserts p is Profile {
    requireAccess(
      !this.controller.signal.aborted &&
        Date.now() < this.expiresAt &&
        p?.id === this.profileId &&
        gameId(p) === this.game,
      "档案已切换或授权已结束。",
    );
  }
  private navigate(
    p: Profile,
    q: Extract<Command, { action: "open" }>["args"],
  ) {
    const { target, tab, handle, time } = q;
    requireAccess(this.access.grants.navigate, "未授权页面操作。");
    requireAccess(
      (target === "record" ||
        target === "media" ||
        target === "highlight" ||
        !handle) &&
        (target === "plugin" || !tab) &&
        (target === "media" || time === undefined),
      "打开目标和参数不匹配。",
    );
    const to: Destination = { target };
    switch (target) {
      case "plugin":
        requireAccess(
          tab && this.host.tabs().some((t) => t.id === tab),
          "当前游戏未启用该插件页。",
        );
        to.id = tab;
        break;
      case "coop": {
        const ai = resolveGamePlugin(gameId(p)).ai;
        requireAccess(
          ai?.supportsOpenTarget?.(target),
          "当前游戏不支持该记录页面。",
        );
        break;
      }
      case "record": {
        requireAccess(handle, "请提供记录句柄。");
        const item = this.access.lookup(p, handle);
        requireAccess(item.kind !== "media", "请提供记录句柄。");
        to.id = item.row.id;
        to.coop = item.kind !== "battle";
        break;
      }
      case "highlight": {
        requireAccess(
          handle && this.access.grants.media && this.access.grants.highlights,
          "请授权高光并提供高光句柄。",
        );
        const { media, highlight } = findClip(p, handle, this.access);
        to.id = media.id;
        to.highlight = highlight.id;
        break;
      }
      case "media":
        requireAccess(this.access.grants.media, "未授权素材目录。");
        if (handle) {
          const m = this.access.media(p, handle);
          requireAccess(
            time === undefined ||
              (m.kind === "video" && m.duration != null && time < m.duration),
            "请提供有效的录像时间点。",
          );
          to.id = m.id;
          to.time = time;
        } else requireAccess(time === undefined, "请指定录像。");
    }
    requireAccess(
      this.host.open(to) !== false,
      "请先关闭弹窗或完成当前编辑，再打开其他页面。",
    );
    return { opened: target };
  }
  async invoke(cmd: Command): Promise<Result> {
    const p = this.host.current();
    this.assertScope(p);
    const a = this.access,
      { grants } = a;
    if (Object.hasOwn(mediaRequirements, cmd.action)) {
      const required =
        mediaRequirements[cmd.action as keyof typeof mediaRequirements];
      const missing = required.filter((g) => !grants[g]);
      requireAccess(
        !missing.length,
        "未授权" +
          (cmd.action === "read_media_bytes" ? "读取原文件" : "此操作") +
          "，缺少 " +
          missing.join("、"),
      );
    }
    switch (cmd.action) {
      case "get_context": {
        const ai = resolveGamePlugin(gameId(p)).ai;
        const secondaryKind = "coop";
        const coops =
          ai?.supportsKind?.(secondaryKind) && ai.listLegacyRecords
            ? Number(
                ai.listLegacyRecords(
                  p,
                  { kind: secondaryKind, limit: 1, offset: 0 },
                  {
                    profileId: p.id,
                    gameId: gameId(p),
                    privateText: grants.privateText,
                    media: grants.media,
                    analysis: grants.analysis,
                    highlights: grants.highlights,
                    write: grants.write,
                  },
                ).total ?? 0,
              )
            : undefined;
        return {
          data: {
            game: p.game?.name ?? ai?.gameLabel ?? gameId(p),
            builtIn: getRegisteredPlugin(gameId(p))?.manifest.builtin === true,
            demo: !!p.demo,
            profile: grants.privateText ? p.name.slice(0, 100) : undefined,
            battles: p.battles.length,
            coops,
            media: grants.media ? p.media.length : undefined,
            pluginTabs: grants.navigate ? this.host.tabs() : undefined,
            grants,
            mediaCapabilities: mediaCapabilities(grants),
            mediaLimits: {
              chunkBytes: chunkSize,
              uploadBytes: transferLimit,
              frames: 4,
              previewPixels: 1280,
              reelSize: 500,
            },
            expiresAt: this.expiresAt,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            units: {
              time: "Unix 毫秒",
              duration: "秒",
              mediaTime: "秒",
              rate: "百分比",
            },
          },
        };
      }
      case "list_records":
        return { data: listRecords(p, cmd.args, a) };
      case "get_record":
        return { data: getRecord(p, cmd.args, a) };
      case "analyze":
        return { data: analyze(p, cmd.args) };
      case "open":
        return { data: this.navigate(p, cmd.args) };
      case "list_highlights":
      case "get_highlight":
      case "get_highlight_reel":
        return { data: readHighlights(p, cmd, a) };
      case "write_media_chunk":
      case "cancel_media_upload": {
        requireAccess(
          grants.write && grants.media && grants.upload,
          "未授权添加新素材。",
        );
        if (cmd.action === "cancel_media_upload")
          return { data: this.upload.cancel(cmd.args.key) };
        const data = await this.upload.append(
          p,
          cmd.args,
          a,
          this.controller.signal,
          (edit) =>
            this.host.save((draft) => {
              this.assertScope(draft);
              edit(draft);
            }),
        );
        this.assertScope(this.host.current());
        return { data };
      }
      case "read_media_bytes":
      case "list_media":
      case "get_media":
      case "read_frames":
      case "get_video_analysis":
      case "start_video_analysis":
      case "cancel_video_analysis": {
        requireAccess(grants.media, "未授权素材目录。");
        if (cmd.action === "list_media")
          return { data: listMedia(p, cmd.args, a) };
        if (cmd.action === "get_media" && !cmd.args.inspect)
          return { data: getMedia(p, cmd.args, a) };
        if (
          cmd.action !== "read_frames" &&
          cmd.action !== "read_media_bytes" &&
          cmd.action !== "get_media"
        )
          return { data: this.scans.run(p, cmd, a) };
        requireAccess(!this.decoding, "正在读取其他画面，请稍后重试。");
        this.decoding = true;
        try {
          if (cmd.action === "get_media") {
            const m = a.media(p, cmd.args.handle);
            requireAccess(m.kind !== "code", "回放码没有原文件。");
            const file = fileFor(p, m);
            const dimensions = await inspectFile(
              file,
              m.kind,
              this.controller.signal,
            );
            const current = this.host.current();
            this.assertScope(current);
            requireAccess(
              fileFor(current, a.media(current, cmd.args.handle)) === file,
              "素材已更换。",
            );
            return {
              data: { ...getMedia(current, cmd.args, a), ...dimensions },
            };
          }
          const result =
            cmd.action === "read_frames"
              ? await frames(p, cmd.args, a, this.controller.signal)
              : await readBytes(p, cmd.args, a, this.controller.signal);
          const latest = this.host.current();
          this.assertScope(latest);
          a.media(latest, cmd.args.handle);
          return result;
        } finally {
          this.decoding = false;
        }
      }
      default: {
        requireAccess(grants.write, "未授权写入。");
        let data: Record<string, unknown> | undefined;
        await this.host.save((draft) => {
          this.assertScope(draft);
          switch (cmd.action) {
            case "update_bookmark":
            case "suggest_highlight":
            case "update_highlight":
            case "set_highlight_reel":
              data = writeMarker(draft, cmd, a);
              break;
            default:
              data = applyWrite(draft, cmd, a);
          }
        });
        if (!data) throw new OperationError("未写入，请检查档案。");
        this.assertScope(this.host.current());
        return { data };
      }
    }
  }
}
