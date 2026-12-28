import cast from "./art/fes-pc-hero-main.png";
import leap from "./art/index-pc-battle-img_2.png";
import city from "./art/world-pc-description_img.png";
import splash from "./art/index-pc-battle-ink-7.png";
import { genericCredits } from "./community";

export function InkArt({ className }: { className?: string }) {
  if (!className) return <img src={leap} className="shelfLeap" alt="" />;
  return (
    <div className={className} aria-hidden="true">
      <img src={city} className="cityStrip" alt="" />
      <img src={splash} className="splashPrint" alt="" />
      <img src={cast} className="cast" alt="" />
    </div>
  );
}
export function SplatoonCredits() {
  return (
    <details className="panel credits">
      <summary>素材与署名</summary>
      <p>
        《斯普拉遁 3》美术 © Nintendo。场地图由 Leanny/splat3
        收录，仅用于识别场地。本应用为非官方个人预览。
      </p>
      <p>
        像素图标 © 2023 hacceuee，
        <a
          href="https://github.com/hacceuee/s3-pixel-icons"
          target="_blank"
          rel="noreferrer"
        >
          s3-pixel-icons
        </a>{" "}
        3.2.1，调整尺寸与投影，按{" "}
        <a
          href="https://creativecommons.org/licenses/by-nc/4.0/"
          target="_blank"
          rel="noreferrer"
        >
          CC BY-NC 4.0
        </a>{" "}
        署名。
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
