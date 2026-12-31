import { term } from "../i18n/game";
import { msg } from "../i18n";
import { moduleServices } from "../../../sdk/v3";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Film } from "lucide-react";
import { Modal } from "./Home";
import { kingNames } from "../model/coopRecording";
import type {
  Actions,
  CoopRecording,
  CoopShift,
  Media,
} from "../../../sdk/compat";

function RecordingFields({
  file,
  saved,
  kings,
}: {
  file?: File;
  saved?: CoopRecording;
  kings: readonly string[];
}) {
  const [url, setUrl] = useState("");
  const [time, setTime] = useState(saved?.time);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!file) return;
    const src = URL.createObjectURL(file);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);
  return (
    <>
      {url && (
        <video
          ref={video}
          aria-label={msg("录像预览")}
          src={url}
          controls
          playsInline
          preload="metadata"
          onLoadedMetadata={(e) => {
            if (saved?.time != null) e.currentTarget.currentTime = saved.time;
          }}
        />
      )}
      <div className="row wrap">
        {url && (
          <button
            type="button"
            className="textBtn"
            onClick={() => {
              video.current?.pause();
              setTime(video.current?.currentTime);
            }}
          >
            {msg("标记当前时间")}
          </button>
        )}
        {time != null && (
          <>
            <input type="hidden" name="time" value={time} />
            <b>{moduleServices().media.clock(time)}</b>
            <button
              type="button"
              className="textBtn"
              onClick={() => setTime(undefined)}
            >
              {msg("清除时间")}
            </button>
          </>
        )}
      </div>
      {kings.length > 0 && (
        <div className="coopHpFields">
          {kings.map((name, i) => (
            <label key={name}>
              {msg("{0}剩余血量（%）", term(name))}
              <input
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step="any"
                name={`hp-${i}`}
                defaultValue={saved?.kingHp?.[name]}
              />
            </label>
          ))}
        </div>
      )}
    </>
  );
}

function RecordingPicker({
  a,
  shift,
  videos,
  close,
}: {
  a: Actions;
  shift: CoopShift;
  videos: Media[];
  close: () => void;
}) {
  const [id, select] = useState(shift.recording?.mediaId ?? "");
  const kings = kingNames(shift.king);
  const saved = shift.recording?.mediaId === id ? shift.recording : undefined;

  function commit(recording?: CoopRecording) {
    a.update((p) => {
      const current = p.coops?.find((c) => c.id === shift.id);
      if (!current) return;
      if (recording) current.recording = recording;
      else delete current.recording;
    });
    close();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!id) return;
    const data = new FormData(event.currentTarget);
    const recording: CoopRecording = { mediaId: id };
    if (data.has("time")) recording.time = Number(data.get("time"));
    const values = kings.flatMap((name, i) => {
      const value = data.get(`hp-${i}`);
      return typeof value === "string" && value !== ""
        ? [[name, Number(value)]]
        : [];
    });
    if (values.length) recording.kingHp = Object.fromEntries(values);
    commit(recording);
  }

  return (
    <Modal title={msg("关联录像")} close={close}>
      <form className="coopRecordingForm" onSubmit={submit}>
        <select
          aria-label={msg("选择录像")}
          value={id}
          required
          onChange={(event) => select(event.target.value)}
        >
          <option value="" disabled>
            {msg("选择录像")}
          </option>
          {videos.map((video) => (
            <option key={video.id} value={video.id}>
              {video.name}
            </option>
          ))}
        </select>
        {id && (
          <RecordingFields
            key={id}
            kings={kings}
            saved={saved}
            file={moduleServices().media.file(a.profile.id, id)}
          />
        )}
        <div className="row wrap">
          {shift.recording && (
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                if (
                  confirm(
                    msg(
                      "解除本场录像关联并清除随录像记录的数据？原片不受影响。",
                    ),
                  )
                )
                  commit();
              }}
            >
              {msg("解除关联")}
            </button>
          )}
          <div className="spacer" />
          <button type="button" className="btn" onClick={close}>
            {msg("取消")}
          </button>
          <button type="submit" className="btn primary" disabled={!id}>
            {msg("保存关联")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function CoopRecordingRow({
  a,
  shift,
  leave,
}: {
  a: Actions;
  shift: CoopShift;
  leave: () => boolean;
}) {
  const [editing, setEditing] = useState(false);
  const videos = a.profile.media.filter((m) => m.kind === "video");
  if (!videos.length) return null;
  const linked = videos.find((m) => m.id === shift.recording?.mediaId);
  const time = shift.recording?.time;
  return (
    <div className="row wrap detailMediaRow coopRecording">
      {linked && (
        <button
          type="button"
          className="btn"
          onClick={() => leave() && a.openMedia(linked.id, time)}
        >
          <Film size={16} />
          <span>{linked.name}</span>
          {time != null && <b>{moduleServices().media.clock(time)}</b>}
        </button>
      )}
      <button
        type="button"
        className="textBtn"
        onClick={() => setEditing(true)}
      >
        {linked ? msg("编辑录像关联") : msg("关联录像")}
      </button>
      {editing && (
        <RecordingPicker
          a={a}
          shift={shift}
          videos={videos}
          close={() => setEditing(false)}
        />
      )}
    </div>
  );
}
