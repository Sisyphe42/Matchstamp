import { fingerprint, localFiles, mediaKey } from "./mediaCore";
import type { Media, Profile } from "./model";

const sources = {
  "nawabari.mp4": "任天堂《斯普拉遁 3》美版发售日预告 · 3DJuegos México 发布",
  "nawabari-short.mp4": "任天堂日本官网 · 涂地对战短片",
};
type Recording = keyof typeof sources;
const recordings = (Object.keys(sources) as Recording[]).filter((name) =>
  import.meta.env.DEMO_FILMS?.includes(name),
);

async function readFilm(name: Recording, signal: AbortSignal) {
  const response = await fetch(
    (import.meta.env.DEV ? "./video-lab/" : "./") + name,
    {
      signal,
      mode: "same-origin",
      redirect: "error",
    },
  );
  if (
    !response.ok ||
    !response.headers.get("Content-Type")?.startsWith("video/mp4")
  )
    throw new Error("本地样片缺失");
  const blob = await response.blob();
  const file = new File([blob], name, { type: "video/mp4" });
  return { file, fingerprint: await fingerprint(file), source: sources[name] };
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
  const results = await Promise.allSettled(
    recordings.map((name) => readFilm(name, signal)),
  );
  signal.throwIfAborted();
  const seeded = new Set(
    (profile.prefs.demoFilms as string[] | undefined) ?? [],
  );
  const additions: Media[] = [];
  const credits = new Map<string, string>();
  for (const result of results) {
    if (result.status !== "fulfilled") continue;
    const { file, fingerprint: fp, source } = result.value;
    credits.set(fp, source);
    let item = profile.media.find(
      (m) => m.kind === "video" && m.fingerprint === fp,
    );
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
    const key = mediaKey(profile.id, item.id);
    if (!localFiles.has(key)) localFiles.set(key, file);
  }
  return {
    additions,
    credits,
    seeded: [...seeded],
    failed: results.some((result) => result.status === "rejected"),
  };
}
