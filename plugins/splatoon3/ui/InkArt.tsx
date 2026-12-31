import { msg } from "../i18n";
import { poster, leap } from "../assets/previewImages";

export function InkArt({ className }: { className?: string }) {
  if (!className) return <img src={leap} className="shelfLeap" alt="" />;
  return (
    <div className={className} aria-hidden="true">
      <img src={poster.city} className="cityStrip" alt="" />
      <img src={poster.splash} className="splashPrint" alt="" />
      <img src={poster.cast} className="cast" alt="" />
    </div>
  );
}
export function SplatoonCredits() {
  return (
    <details className="panel credits">
      <summary>{msg("素材与署名")}</summary>
      <p>
        {msg(
          "《斯普拉遁 3》美术 © Nintendo。场地、装备与铭牌等素材由 Leanny/splat3 收录。Data provided by Lean。本应用为非官方个人预览。",
        )}
      </p>
    </details>
  );
}
