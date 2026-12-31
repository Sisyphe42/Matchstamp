import { poster, leap } from "../assets/previewImages";
import { genericCredits } from "../../../src/community";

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
      <summary>素材与署名</summary>
      <p>
        《斯普拉遁 3》美术 © Nintendo。场地、装备与铭牌等素材由
        Leanny/splat3 收录。Data provided by Lean。本应用为非官方个人预览。
      </p>
    </details>
  );
}
export function ArtCredits() {
  return (
    <details className="panel credits">
      <summary>界面素材与署名</summary>
      <p>
        Game-icons.net 主题图形按{" "}
        <a
          href="https://creativecommons.org/licenses/by/3.0/"
          target="_blank"
          rel="noreferrer"
        >
          CC BY 3.0
        </a>{" "}
        调色、缩放、旋转并添加描边与阴影。
        {genericCredits.map((x) => (
          <a key={x.title} href={x.url} target="_blank" rel="noreferrer">
            {x.title} · {x.author}
          </a>
        ))}
      </p>
      <p>软件图标来自 Lucide，计分字体为 Archivo Black。</p>
    </details>
  );
}
