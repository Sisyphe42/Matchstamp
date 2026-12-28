import { useState } from "react";
import {
  ArrowUpRight,
  ChevronRight,
  CloudDownload,
  FilePlus2,
  FolderOpen,
} from "lucide-react";
import { BattleRoster } from "./Battles";
import { coopRuleName } from "./coopImport";
import { CoopCrew, WaveResults } from "./CoopResults";
import { example } from "./core";
import type { ImportSite } from "./DataTools";
import { CoopBossIcon, CoopStageIcon, EggIcon } from "./GameIcons";
import { GuideDialog, type GuideControls, type Lesson } from "./GuideDialog";
import { Modal, Result } from "./Home";
import { BattleSeries } from "./HomeSeries";
import { modeName } from "./labels";
import type { Battle, CoopShift, Profile } from "./model";
import { Moment, stageLabel } from "./StageGallery";

export type SplatoonOptions = {
  profile: Profile;
  online: boolean;
  openImport: (site: ImportSite) => void;
  openEdit: () => void;
};

function BattlePractice({
  battles,
  show,
}: {
  battles: Battle[];
  show: (battle: Battle) => void;
}) {
  const [hover, setHover] = useState<string>();
  const [focus, setFocus] = useState<string>();
  const peek =
    battles.find((b) => b.id === (hover ?? focus)) ?? battles.at(-1)!;
  return (
    <div className="guideBattle">
      <Moment b={peek} />
      <BattleSeries
        battles={battles}
        peek={peek}
        hoverMatch={setHover}
        focusMatch={setFocus}
        open={(id) => show(battles.find((b) => b.id === id)!)}
      />
    </div>
  );
}

function ShiftPractice({
  shifts,
  show,
}: {
  shifts: CoopShift[];
  show: (shift: CoopShift) => void;
}) {
  return (
    <div className="guideShifts">
      {shifts.map((shift) => (
        <button
          key={shift.id}
          aria-haspopup="dialog"
          onClick={() => show(shift)}
        >
          <CoopStageIcon stage={shift.stage} size={28} />
          <span>
            <b>{shift.stage}</b>
            <small>{coopRuleName(shift.rule)}</small>
          </span>
          {shift.king && <CoopBossIcon name={shift.king} size={32} />}
          <span className="guideEggs">
            <EggIcon kind="golden" size={18} />
            <span className="sr-only">金鲑鱼卵</span>
            {shift.goldenEggs}
          </span>
          <b className={"coopStatus " + (shift.cleared ? "clear" : "fail")}>
            {shift.cleared ? "通关" : "失败"}
          </b>
          <ChevronRight size={16} />
        </button>
      ))}
    </div>
  );
}

export function SplatoonGuide({
  profile,
  online,
  openImport,
  openEdit,
  ...controls
}: SplatoonOptions & GuideControls) {
  // Use a fresh sample even if the user changed or cleared the demo profile.
  const [demo] = useState(example);
  const [battle, showBattle] = useState<Battle>();
  const [shift, showShift] = useState<CoopShift>();
  const shifts = [
    demo.coops?.find((s) => s.cleared),
    demo.coops?.find((s) => !s.cleared),
  ].filter((s) => s != null);
  const sources = [
    ["file", "本地文件", "JSON、JSONL、Gzip", FolderOpen],
    ["stat.ink", "stat.ink 同步", "对战或打工", CloudDownload],
    ["splashcat.ink", "Splashcat 同步", "仅对战", CloudDownload],
    ["manual", "手记一局", "无需战绩文件", FilePlus2],
  ] as const;
  const lessons: Lesson[] = [
    {
      name: "对战",
      title: "从胜负条找到一局",
      text: "在「总览」筛选日期和规则，去「分析」比较场地和武器。试着点下方的胜负格打开示例结算，再点一位选手查看配装。",
      content: (
        <BattlePractice battles={demo.battles.slice(-6)} show={showBattle} />
      ),
    },
    {
      name: "打工",
      title: "看看哪一波没达标",
      text: "在「对局」切到「打工」。打开下面的示例，对照每波的潮位、金鲑鱼卵交付量和目标配额，再看队友的救援和击倒。",
      content: <ShiftPractice shifts={shifts} show={showShift} />,
    },
    {
      name: "导入战绩",
      title: "开始记录自己的战绩",
      text:
        (profile.demo
          ? "选择下方入口会先切到个人档案。"
          : "记录会保存在当前档案。") +
        (online
          ? "对战和打工请分批导入。"
          : "离线版支持导入战绩文件，对战和打工请分批选择。") +
        "核对重复和疑似同局后，再确认导入。",
      content: (
        <div className="guideSources">
          {sources.map(([site, name, detail, Icon]) =>
            online || site === "file" || site === "manual" ? (
              <button
                key={site}
                aria-haspopup="dialog"
                onClick={() => {
                  controls.finish();
                  if (site === "manual") openEdit();
                  else openImport(site);
                }}
              >
                <Icon size={20} />
                <span>
                  <b>{name}</b>
                  <small>{detail}</small>
                </span>
                <ArrowUpRight size={16} />
              </button>
            ) : null,
          )}
        </div>
      ),
    },
  ];
  return (
    <>
      <GuideDialog {...controls} lessons={lessons} />
      {battle && (
        <Modal
          title={"示例结算 · " + stageLabel(battle)}
          close={() => showBattle(undefined)}
          wide
        >
          <div className="battleDetailBody" data-result={battle.result}>
            <div className="row wrap matchMeta">
              <Result b={battle} />
              <b>{modeName(battle.mode)}</b>
              <span>
                {battle.ours} 比 {battle.theirs}
              </span>
              <div className="spacer" />
              <span>点选手查看配装</span>
            </div>
            <BattleRoster b={battle} />
          </div>
        </Modal>
      )}
      {shift && (
        <div className="coopView">
          <Modal
            title={"示例打工 · " + shift.stage}
            close={() => showShift(undefined)}
            wide
          >
            <div className="battleDetailBody coopDetailBody">
              <WaveResults shift={shift} />
              <CoopCrew shift={shift} />
            </div>
          </Modal>
        </div>
      )}
    </>
  );
}
