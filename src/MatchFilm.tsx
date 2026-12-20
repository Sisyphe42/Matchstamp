import { useState } from "react";
import {
  ArrowUpRight,
  Clapperboard,
  Play,
  ExternalLink,
  RotateCcw,
} from "lucide-react";
import { Modal } from "./Home";
import { stageImage } from "./stageArt";
import { RuleIcon } from "./RuleIcon";
import "./matchFilm.css";

import { watch, player, short } from "./filmSource";

const embed = player + "?playsinline=1&rel=0&hl=zh-CN&autoplay=1&mute=1";
const onWeb = location.protocol === "http:" || location.protocol === "https:";

export function FilmCover({ open }: { open: () => void }) {
  return (
    <button className="filmCover" onClick={open} aria-label="观看官方演示">
      <img src={stageImage("鳗鲶区")} alt="" />
      <span className="filmPlay">
        <Play size={22} fill="currentColor" />
      </span>
      <span>
        <small>任天堂官方演示</small>
        <strong>鳗鲶区 · 涂地对战</strong>
      </span>
      <span className="filmOpen">
        观看视频 <ArrowUpRight size={16} />
      </span>
    </button>
  );
}

export function MatchFilm({ close }: { close: () => void }) {
  const [full, setFull] = useState(onWeb);
  const [failed, setFailed] = useState(false);
  const change = (value: boolean) => {
    setFull(value);
    setFailed(false);
  };
  return (
    <Modal wide title="官方对局演示" close={close}>
      <div className="filmPanel">
        <div className="filmPlayer">
          {full ? (
            <iframe
              title="任天堂官方完整对局 · 鳗鲶区"
              src={embed}
              referrerPolicy="strict-origin-when-cross-origin"
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
            />
          ) : failed ? (
            <div className="filmError">
              <Clapperboard />
              <b>暂时无法播放官网短片</b>
              <button className="btn" onClick={() => setFailed(false)}>
                <RotateCcw size={16} />
                重新加载
              </button>
            </div>
          ) : (
            <video
              controls
              playsInline
              muted
              autoPlay
              poster={stageImage("鳗鲶区")}
              src={short}
              onError={() => setFailed(true)}
            />
          )}
        </div>
        <div className="filmInfo">
          <div>
            <small>斯普拉遁 3　/　Nintendo</small>
            <h2>
              <RuleIcon mode="nawabari" />
              {full ? "鳗鲶区 · 涂地对战" : "涂地对战 · 官网短片"}
            </h2>
          </div>
          <a href={watch} target="_blank" rel="noreferrer">
            在 YouTube 观看完整对局 <ExternalLink size={14} />
          </a>
        </div>
        <div className="filmChoice" role="group" aria-label="演示视频">
          {onWeb ? (
            <button aria-pressed={full} onClick={() => change(true)}>
              <Play size={15} />
              完整对局
            </button>
          ) : null}
          <button aria-pressed={!full} onClick={() => change(false)}>
            <Clapperboard size={16} />
            官网短片 · 25 秒
          </button>
        </div>
        <small>
          {!onWeb
            ? "单文件模式可播放官网短片，完整对局请用上方链接打开。"
            : full
              ? "播放器加载失败时，可切换到任天堂官网短片。"
              : ""}
          官方视频仅供观看。要解析和标记自己的录像，请在媒体库打开本地文件。
        </small>
      </div>
    </Modal>
  );
}
