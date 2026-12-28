import { Puzzle } from "lucide-react";
import type { Profile } from "../model";
import type { Vault } from "../storage";
import type { GamePlugin, Scope } from "./api";
import { binding, defaults, selectPlugin, setDefault } from "./settings";

export const installed = import.meta.env.GAME_PLUGINS as GamePlugin[];

export function PluginSettings({
  db,
  profile,
  plugin,
  scope,
  mutate,
  practice,
}: {
  db: Vault;
  profile: Profile;
  plugin?: GamePlugin;
  scope: Scope;
  mutate: (change: (db: Vault) => void) => void;
  practice: boolean;
}) {
  if (!profile.game) return null;
  const id = binding(db, profile);
  const picker =
    scope === "game" && !practice && (installed.length > 0 || !!id);
  const settings = plugin?.settings?.filter((s) => s.scope === scope) ?? [];
  if (!picker && !settings.length) return null;
  const values = defaults(db, profile, plugin);
  return (
    <section className="settingsGroup pluginSettings">
      <h2 className="settingsGroupTitle">
        <Puzzle size={16} aria-hidden="true" />
        {scope === "game" ? "游戏插件" : plugin?.name}
      </h2>
      <div className="settingsCard">
        {picker && (
          <div className="settingRow">
            <div className="settingInfo">
              <b>启用插件</b>
              <small>只对本机这款游戏生效。停用后保留已选的默认值。</small>
            </div>
            <label className="settingSelectLabel">
              <select
                aria-label="启用插件"
                value={id ?? ""}
                onChange={(e) => {
                  const next = installed.find(
                    (item) => item.id === e.target.value,
                  );
                  mutate((draft) => selectPlugin(draft, profile, next));
                }}
              >
                <option value="">不启用</option>
                {id && !plugin && (
                  <option value={id} disabled>
                    {id}（未安装）
                  </option>
                )}
                {installed.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        {plugin &&
          settings.map(({ label, field, hint, options }) => (
            <div className="settingRow" key={field}>
              <div className="settingInfo">
                <b>{label}</b>
                <small id={"plugin-hint-" + field}>{hint}</small>
              </div>
              <label className="settingSelectLabel">
                <select
                  aria-label={label}
                  aria-describedby={"plugin-hint-" + field}
                  data-guide={"plugin-" + field}
                  value={values[field] ?? ""}
                  onChange={(e) => {
                    const value = e.target.value;
                    mutate((draft) =>
                      setDefault(draft, profile, plugin, field, value),
                    );
                  }}
                >
                  <option value="">不预填</option>
                  {options.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
            </div>
          ))}
      </div>
    </section>
  );
}
