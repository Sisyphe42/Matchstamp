import { moduleServices } from "../../../sdk/v3";
import type { Media, Profile } from "../../../sdk/compat";

// Previous 480p demo. Retain the user's title, bookmarks and opt-out when
// reconnecting this same edit of the trailer in HD.
const legacy =
  "27463314c0959e8eaa47740d151ab0082140da79ef0f82eaa3483412a92b6cfb9b2fe90e";
const sources = {
  "nawabari.webm": "任天堂美国《斯普拉遁 3》发售日预告 · 1080p 60 帧",
  "nawabari.mp4": "任天堂《斯普拉遁 3》美版发售日预告 · 3DJuegos México 发布",
  "nawabari-short.mp4": "任天堂日本官网 · 涂地对战短片",
};
type Recording = keyof typeof sources;
const demoFilms = import.meta.env ? import.meta.env.DEMO_FILMS : undefined;
const recordings = (Object.keys(sources) as Recording[]).filter((name) =>
  demoFilms?.includes(name),
);

async function readVideo(name: string, signal: AbortSignal) {
  const isDev = Boolean(import.meta.env && import.meta.env.DEV);
  const response = await fetch((isDev ? "./video-lab/" : "./") + name, {
    signal,
    mode: "same-origin",
    redirect: "error",
  });
  const type = name.endsWith(".webm") ? "video/webm" : "video/mp4";
  if (!response.ok || !response.headers.get("Content-Type")?.startsWith(type))
    throw new Error("本地样片缺失");
  const blob = await response.blob();
  return new File([blob], name, { type });
}

// Never attach the sparse keyframe file to a player or a personal archive.
export async function demoSamples(file: File, signal: AbortSignal) {
  const name = import.meta.env ? import.meta.env.DEMO_SAMPLES : undefined;
  if (!name || name !== (await moduleServices().media.fingerprint(file)) + ".scan.mp4") return;
  return readVideo(name, signal);
}

// Remember only the fingerprint. File lifetime and ownership remain with
// the host, keyed by profile and media ID, including after a rename.
const known = new Map<Recording, string>();

async function readFilm(
  name: Recording,
  profile: Profile,
  seeded: Set<string>,
  signal: AbortSignal,
) {
  const fp = known.get(name);
  if (fp && seeded.has(fp)) {
    const item = profile.media.find(
      (m) => m.kind === "video" && m.fingerprint === fp,
    );
    if (!item) return;
    const file = moduleServices().media.file(profile.id, item.id);
    if (file) return { file, fingerprint: fp, source: sources[name] };
  }
  const file = await readVideo(name, signal);
  const id = await moduleServices().media.fingerprint(file);
  signal.throwIfAborted();
  known.set(name, id);
  return { file, fingerprint: id, source: sources[name] };
}

export function hasDemoFilms(profile: Profile) {
  return (
    !!profile.demo &&
    !profile.game &&
    recordings.length > 0 &&
    /^https?:$/.test(location.protocol)
  );
}

// Seed once per fingerprint. The ordinary media record owns all subsequent
// edits; a renamed item reconnects, and deleting it never recreates it.
export async function loadDemoFilms(profile: Profile, signal: AbortSignal) {
  const seeded = new Set(
    (profile.prefs.demoFilms as string[] | undefined) ?? [],
  );
  const results = await Promise.allSettled(
    recordings.map((name) => readFilm(name, profile, seeded, signal)),
  );
  signal.throwIfAborted();
  const additions: Media[] = [];
  let upgrade:
    | { id: string; fingerprint: string; renameFrom?: string; renameTo?: string }
    | undefined;
  const credits = new Map<string, string>();
  for (const result of results) {
    if (result.status !== "fulfilled" || !result.value) continue;
    const { file, fingerprint: fp, source } = result.value;
    credits.set(fp, source);
    let item = profile.media.find(
      (m) => m.kind === "video" && m.fingerprint === fp,
    );
    if (
      !item &&
      file.name === "nawabari.webm" &&
      seeded.has(legacy) &&
      !seeded.has(fp)
    ) {
      item = profile.media.find(
        (m) => m.kind === "video" && m.fingerprint === legacy,
      );
      seeded.add(fp);
      if (!item) continue;
      upgrade = {
        id: item.id,
        fingerprint: fp,
        renameFrom: "nawabari.mp4",
        renameTo: "nawabari.webm",
      };
    }
    if (!item) {
      if (seeded.has(fp)) continue;
      item = {
        id: crypto.randomUUID(),
        kind: "video",
        name: file.name,
        fingerprint: fp,
        links: [],
        marks: [],
      };
      additions.push(item);
    }
    seeded.add(fp);
    const { media } = moduleServices();
    if (item.id === upgrade?.id || !media.file(profile.id, item.id))
      media.cacheDemoFile(profile.id, item.id, file);
  }
  return {
    additions,
    upgrade,
    credits,
    seeded: [...seeded],
    failed: results.some((result) => result.status === "rejected"),
  };
}
