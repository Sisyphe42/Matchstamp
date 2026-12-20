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
export function ArtCredits() {
  return (
    <section className="panel credits">
      <h2>素材与署名</h2>
      <p>
        《斯普拉遁 3》插画、角色、场景与装饰图 © Nintendo。取自任天堂日本官网的
        {["首页", "祭典", "蛮颓镇", "鱿鱼圈 3", "武器与装备"].map(
          (label, i) => (
            <a
              key={label}
              href={
                "https://www.nintendo.com/jp/switch/av5ja/" +
                ["", "fes/", "world/", "online/", "customize/"][i] +
                "index.html"
              }
              target="_blank"
              rel="noreferrer"
            >
              {" "}
              {label}{" "}
            </a>
          ),
        )}
        。 本地个人预览，非官方产品。
        <a
          href="https://www.nintendo.com/jp/about_hp.html"
          target="_blank"
          rel="noreferrer"
        >
          网站使用说明
        </a>
      </p>
      <p>
        26 张对战场地配图 © Nintendo，由{" "}
        <a
          href="https://github.com/Leanny/splat3/tree/b669d55e0eef1f1a7f18cb7468c636ed7746c189/images/stage"
          target="_blank"
          rel="noreferrer"
        >
          Leanny/splat3
        </a>{" "}
        收录。地图用于识别场地，具体布局可能随规则与版本而变化。
      </p>
      <p>
        武器、规则及统计配图来自 hacceuee 的{" "}
        <a
          href="https://github.com/hacceuee/s3-pixel-icons"
          target="_blank"
          rel="noreferrer"
        >
          s3-pixel-icons
        </a>{" "}
        3.2.1，按{" "}
        <a
          href="https://creativecommons.org/licenses/by-nc/4.0/"
          target="_blank"
          rel="noreferrer"
        >
          CC BY-NC 4.0
        </a>{" "}
        署名，限非商业使用。武器名称对照使用 stat.ink 与 Leanny 的 splat3 资料。
      </p>
      <p>
        通用主题图形来自 Game-icons.net，采用{" "}
        <a
          href="https://creativecommons.org/licenses/by/3.0/"
          target="_blank"
          rel="noreferrer"
        >
          CC BY 3.0
        </a>
        ，调整了颜色、缩放、旋转、描边及阴影。
        {genericCredits.map((x) => (
          <a key={x.title} href={x.url} target="_blank" rel="noreferrer">
            {" "}
            {x.title} · {x.author}{" "}
          </a>
        ))}
      </p>
      <p>
        软件控件使用 Lucide，计分数字使用 Archivo
        Black。素材已内嵌，点击来源链接才会访问外部网站。
      </p>
    </section>
  );
}
