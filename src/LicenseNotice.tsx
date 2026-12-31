import { useMemo } from "react";

function readLicenses(id: string): string {
  if (typeof document === "undefined") return "";
  const el = document.getElementById(id);
  if (!el) return "";
  if (
    typeof HTMLTemplateElement !== "undefined" &&
    el instanceof HTMLTemplateElement
  ) {
    return el.content.textContent?.trim() ?? "";
  }
  return el.textContent?.trim() ?? "";
}

export function LicenseNotice({
  id,
  title,
  fallback,
}: {
  id: string | readonly string[];
  title: string;
  fallback?: string;
}) {
  const text = useMemo(
    () => (typeof id === "string" ? [id] : id)
      .map(readLicenses).filter(Boolean).join("\n\n"),
    [id],
  ) || fallback;
  if (!text) return null;
  return (
    <details className="settingsDisclosure">
      <summary>{title}</summary>
      <pre className="settingsCodeBox">{text}</pre>
    </details>
  );
}
