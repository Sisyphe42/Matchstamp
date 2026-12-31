import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { LockKeyhole, LockKeyholeOpen, Trash2 } from "lucide-react";
import { isCommunityToken, type CredentialSite } from "../network";
import { moduleServices } from "../../../sdk/v3";

type State =
  "checking" | "empty" | "locked" | "unlocked" | "temporary" | "unavailable";

export function WebCredential({
  site,
  profileId,
  input,
  unlocked,
  children,
  busy,
  change,
}: {
  site: CredentialSite;
  profileId: string;
  input: RefObject<HTMLInputElement | null>;
  unlocked: RefObject<string>;
  children: ReactNode;
  busy: (value: boolean) => void;
  change: (active: boolean) => void;
}) {
  const { savedCredential, openCredential, sealCredential, saveCredential, forgetCredential } =
    moduleServices().credentials;
  const [state, setState] = useState<State>("checking");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const action = useRef<AbortController | null>(null);
  const password = useRef<HTMLInputElement>(null);
  const repeat = useRef<HTMLInputElement>(null);
  const scope = { profileId, site };
  const label = site === "stat.ink" ? "stat.ink API 密钥" : "Sendou 读取令牌";
  const locked = state === "locked";
  const active = state === "unlocked";
  const manual =
    state === "empty" || state === "temporary" || state === "unavailable";

  useEffect(() => {
    let mounted = true;
    void savedCredential({ profileId, site }).then(
      (record) => {
        if (mounted)
          setState(
            record !== undefined
              ? "locked"
              : crypto.subtle
                ? "empty"
                : "unavailable",
          );
      },
      () => {
        if (mounted) setState("unavailable");
      },
    );
    return () => {
      mounted = false;
      action.current?.abort();
      unlocked.current = "";
      busy(false);
    };
  }, [profileId, site, unlocked, busy]);

  function reset(next: State) {
    setError("");
    setSaving(false);
    if (password.current) password.current.value = "";
    if (repeat.current) repeat.current.value = "";
    if (input.current) input.current.value = "";
    unlocked.current = "";
    change(false);
    setState(next);
  }

  async function perform(kind: "save" | "unlock" | "delete") {
    if (action.current) return;
    const token = input.current?.value.trim() ?? "";
    const passphrase = password.current?.value ?? "";
    if (kind === "save") {
      if (!isCommunityToken(token)) {
        input.current?.focus();
        return setError("请先填写有效的" + label + "，无需 Bearer 前缀。");
      }
      if (passphrase.trim().length < 8 || passphrase === token)
        return setError("请设置至少 8 位的独立口令，不能使用凭证本身。");
      if (passphrase !== repeat.current?.value)
        return setError("两次输入的口令不一致。");
    }
    if (kind === "unlock" && !passphrase) return setError("请输入解锁口令。");
    if (
      kind === "delete" &&
      !confirm(
        "删除当前档案在此浏览器保存的" + label + "？不会撤销官方站点的凭证。",
      )
    )
      return;
    const controller = new AbortController();
    const { signal } = controller;
    action.current = controller;
    busy(true);
    setError("");
    try {
      if (kind === "delete") {
        await forgetCredential(scope);
        if (!signal.aborted) reset("empty");
        return;
      }
      let value: string;
      if (kind === "save") {
        const sealed = await sealCredential(scope, token, passphrase);
        signal.throwIfAborted();
        await saveCredential(scope, sealed, signal);
        value = token;
      } else {
        const record = await savedCredential(scope);
        if (signal.aborted) return;
        if (record === undefined) {
          reset("empty");
          return setError("浏览器中的凭证已被清除，请重新填写。");
        }
        value = await openCredential(scope, record, passphrase);
      }
      if (signal.aborted) return;
      if (input.current) input.current.value = "";
      unlocked.current = value;
      change(true);
      setSaving(false);
      setState("unlocked");
    } catch {
      if (signal.aborted) return;
      setError(
        kind === "unlock"
          ? "无法解锁，请检查口令。若凭证已损坏，可以删除后重新保存。"
          : kind === "save"
            ? "未保存。请检查浏览器存储权限或重新打开此窗口，仍可临时使用。"
            : "未能删除凭证，请检查浏览器存储权限。",
      );
    } finally {
      action.current = null;
      if (!signal.aborted) {
        if (password.current) password.current.value = "";
        if (repeat.current) repeat.current.value = "";
        busy(false);
      }
    }
  }

  return (
    <div
      className="dt-vault dt-wide"
      onChange={() => setError("")}
      onKeyDown={(e) => {
        if (
          e.key !== "Enter" ||
          !(e.target instanceof HTMLInputElement) ||
          (!saving && !locked)
        )
          return;
        e.stopPropagation();
        e.preventDefault();
        if (!e.nativeEvent.isComposing && !e.repeat)
          void perform(locked ? "unlock" : "save");
      }}
    >
      {state === "checking" && <span role="status">正在检查浏览器存储…</span>}
      {manual && children}
      {(locked || active) && (
        <div className="dt-vault-row">
          <b role="status">
            {active ? <LockKeyholeOpen size={15} /> : <LockKeyhole size={15} />}
            {label} · {active ? "已解锁" : "已加密保存"}
          </b>
          {active && (
            <button
              type="button"
              className="dt-verify"
              onClick={() => reset("locked")}
            >
              锁定
            </button>
          )}
          <button
            type="button"
            className="dt-vault-delete"
            onClick={() => void perform("delete")}
          >
            <Trash2 size={14} />
            删除凭证
          </button>
        </div>
      )}
      {(saving || locked) && (
        <div className="dt-vault-controls">
          <label>
            {locked ? "解锁口令" : "设置独立口令"}
            <input
              ref={password}
              type="password"
              autoComplete="off"
              maxLength={256}
              placeholder={locked ? "输入保存时设置的口令" : "至少 8 位"}
            />
          </label>
          {saving && (
            <label>
              确认口令
              <input
                ref={repeat}
                type="password"
                autoComplete="off"
                maxLength={256}
              />
            </label>
          )}
          <button
            type="button"
            className="btn"
            onClick={() => void perform(locked ? "unlock" : "save")}
          >
            {locked ? "解锁" : "确认保存"}
          </button>
        </div>
      )}
      <div className="dt-vault-row">
        {state === "empty" && (
          <button
            type="button"
            className="dt-verify"
            aria-expanded={saving}
            onClick={() => {
              setError("");
              setSaving(!saving);
            }}
          >
            <LockKeyhole size={14} />
            {saving ? "取消保存" : "加密保存到此浏览器"}
          </button>
        )}
        {(locked || state === "temporary") && (
          <button
            type="button"
            className="dt-verify"
            onClick={() => reset(locked ? "temporary" : "locked")}
          >
            {locked ? "临时使用其他凭证" : "使用已保存的凭证"}
          </button>
        )}
        <small className="muted">
          {state === "unavailable"
            ? "本浏览器无法加密保存，只能临时使用。"
            : saving
              ? "请自行保管口令，忘记后无法找回。"
              : active
                ? "仅本次窗口可用，关闭或切换来源后锁定。"
                : manual
                  ? "默认仅本次使用。"
                  : ""}
        </small>
      </div>
      {error && (
        <div className="dt-warning" role="alert">
          {error}
        </div>
      )}
      {state !== "unavailable" && (
        <small className="muted">
          加密凭证按档案保存。浏览器可能自动清理缓存和网站数据，档案备份不含凭证，请另行保管。
        </small>
      )}
    </div>
  );
}
