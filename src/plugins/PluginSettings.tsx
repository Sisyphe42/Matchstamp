import { msg } from "../i18n";
import type { ReactNode } from "react";
import { Gamepad2, Puzzle, UserRound } from "lucide-react";
import type { Profile } from "../model";
import type { Vault } from "../storage";
import type { BundledPlugin, PluginTab, Scope } from "./api";
import { PluginShortcuts } from "./PluginPage";
import {
  binding,
  defaults,
  preferences,
  readState,
  recordAccess,
  saveState,
  selectPlugin,
  setDefault,
  setPreference,
  setRecordAccess,
} from "./settings";

export const installed = import.meta.env.GAME_PLUGINS as BundledPlugin[];

function Row({
  label,
  hint,
  control,
  children,
}: {
  label: string;
  hint: string;
  control: string;
  children: ReactNode;
}) {
  return (
    <div className="settingRow">
      <div className="settingInfo">
        <b>
          <label htmlFor={control}>{label}</label>
        </b>
        <small id={control + "-hint"}>{hint}</small>
      </div>
      {children}
    </div>
  );
}
function attrs(id: string) {
  return { id, "aria-describedby": id + "-hint" };
}

type Props = {
  db: Vault;
  profile: Profile;
  plugin?: BundledPlugin;
  catalog?: BundledPlugin[];
  mutate: (change: (db: Vault) => void) => void;
  practice: boolean;
  guide: ReactNode;
  open: (tab: PluginTab) => void;
};

export function PluginSettings({
  db,
  profile,
  plugin,
  catalog = installed,
  mutate,
  practice,
  guide,
  open,
}: Props) {
  const game = profile.game;
  if (!game) return null;
  const id = binding(db, profile);
  const values = defaults(db, profile, plugin);
  const prefs = plugin ? preferences(db, profile, plugin) : {};
  const canRead = plugin?.permissions?.includes("records:read");
  const canClear = plugin && readState(db, profile, plugin) !== null;
  function group(scope: Scope) {
    if (!plugin) return null;
    const settings = plugin.settings?.filter((s) => s.scope === scope) ?? [];
    const custom = plugin.preferences?.filter((s) => s.scope === scope) ?? [];
    const personal = scope === "profile";
    const access = personal && !practice;
    if (
      !settings.length &&
      !custom.length &&
      !(access && (canRead || canClear))
    )
      return null;
    const Icon = personal ? UserRound : Gamepad2;
    return (
      <section className="settingsGroup" data-plugin-scope={scope}>
        <h2 className="settingsGroupTitle">
          <Icon size={16} aria-hidden />
          <span>
            {personal
              ? msg("当前档案 · {0}", profile.name)
              : msg("游戏共用 · {0}", game?.name)}
          </span>
        </h2>
        <div className="settingsCard">
          {access && canRead && (
            <Row
              control="plugin-read"
              label={msg("允许读取对局摘要")}
              hint={msg("仅向此插件提供本档案的时间、赛果、比分、模式、场地和角色。标题、笔记和媒体保持私密。")}
            >
              <input
                className="settingToggleInput"
                type="checkbox"
                {...attrs("plugin-read")}
                checked={recordAccess(db, profile, plugin)}
                onChange={(e) => {
                  const enabled = e.target.checked;
                  mutate((d) => setRecordAccess(d, profile, plugin, enabled));
                }}
              />
            </Row>
          )}
          {settings.map(({ label, hint, field, options }) => {
            const control = "plugin-" + field;
            return (
              <Row key={control} control={control} label={label} hint={hint}>
                <div className="settingSelectLabel">
                  <select
                    {...attrs(control)}
                    data-guide={control}
                    value={values[field] ?? ""}
                    onChange={(e) => {
                      const value = e.target.value;
                      mutate((d) =>
                        setDefault(d, profile, plugin, field, value),
                      );
                    }}
                  >
                    <option value="">{msg("不预填")}</option>
                    {options.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </div>
              </Row>
            );
          })}
          {custom.map((pref) => {
            const control = "plugin-pref-" + pref.key;
            const value = prefs[pref.key];
            const change = (next: string | boolean) =>
              mutate((d) => setPreference(d, profile, plugin, pref.key, next));
            return (
              <Row
                key={control}
                control={control}
                label={pref.label}
                hint={pref.hint}
              >
                {pref.type === "toggle" ? (
                  <input
                    type="checkbox"
                    className="settingToggleInput"
                    {...attrs(control)}
                    checked={value === true}
                    onChange={(e) => change(e.target.checked)}
                  />
                ) : pref.type === "select" ? (
                  <div className="settingSelectLabel">
                    <select
                      {...attrs(control)}
                      value={String(value)}
                      onChange={(e) => change(e.target.value)}
                    >
                      {pref.options.map((v) => (
                        <option value={v} key={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <input
                    className="pluginText"
                    type="text"
                    {...attrs(control)}
                    value={String(value)}
                    onChange={(e) => change(e.target.value)}
                  />
                )}
              </Row>
            );
          })}
          {access && canClear && (
            <div className="settingRow">
              <div className="settingInfo">
                <b>{msg("页面数据")}</b>
                <small id="plugin-clear-hint">
                  {msg("清除当前档案中此插件保存的内容，保留对局和设置。")}
                </small>
              </div>
              <button
                type="button"
                className="btn settingBtn"
                aria-describedby="plugin-clear-hint"
                onClick={() => {
                  if (
                    confirm(
                      msg("清除「{0}」在当前档案保存的页面数据？此操作无法撤销。", plugin.name),
                    )
                  )
                    mutate((d) => saveState(d, profile, plugin, "null"));
                }}
              >
                {msg("清除页面数据")}
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }
  return (
    <div className="settingsShell pluginSettings">
      <section className="settingsHero">
        <div className="settingsHeroMain">
          <Puzzle size={20} aria-hidden />
          <div className="settingInfo">
            <h2>
              {practice ? (
                plugin?.name
              ) : (
                <label htmlFor="plugin-picker">{msg("启用插件")}</label>
              )}
            </h2>
            <small id="plugin-picker-hint">
              {game.name} ·{" "}
              {practice
                ? msg("临时练习")
                : id && !plugin
                  ? msg("插件未安装，已保留原有设置")
                  : msg("本游戏的所有档案共用此选择")}
            </small>
          </div>
        </div>
        {!practice && (
          <div className="settingSelectLabel">
            <select
              {...attrs("plugin-picker")}
              value={id ?? ""}
              onChange={(e) => {
                const next = catalog.find(
                  (item) => item.id === e.target.value,
                );
                mutate((d) => selectPlugin(d, profile, next));
              }}
            >
              <option value="">{msg("不启用")}</option>
              {id && !plugin && (
                <option value={id} disabled>
                  {msg("{0}（未安装）", id)}
                </option>
              )}
              {catalog.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {!practice && guide}
      </section>
      {!practice && plugin?.tabs && (
        <PluginShortcuts tabs={plugin.tabs} open={open} />
      )}
      {group("profile")}
      {group("game")}
    </div>
  );
}
