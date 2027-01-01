import { msg } from "./i18n";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export function Modal({
  title,
  children,
  close,
  wide = false,
  locked = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
  locked?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // Close before detaching the dialog so the browser can restore its opener.
  useLayoutEffect(() => {
    const d = ref.current!;
    d.showModal();
    d.querySelector<HTMLInputElement>("[data-search-input]")?.select();
    return () => d.close();
  }, []);
  return (
    <dialog
      className={"sheet " + (wide ? "wide" : "")}
      aria-label={title}
      ref={ref}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!locked) close();
      }}
      onClick={(e) => {
        if (!locked && e.target === e.currentTarget) close();
      }}
    >
      <div className="sheetContent">
        <div className="row between sheetTitle">
          <h2>{title}</h2>
          <button aria-label={msg("关闭")} onClick={close} disabled={locked}>
            <X />
          </button>
        </div>
        <div className="sheetBody">{children}</div>
      </div>
    </dialog>
  );
}
