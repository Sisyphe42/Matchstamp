const recordings: string[] = import.meta.env.DEMO_FILMS ?? [];
export function localFilm(full: boolean) {
  const name = full ? "nawabari.mp4" : "nawabari-short.mp4";
  return /^https?:$/.test(location.protocol) && recordings.includes(name)
    ? name
    : undefined;
}

export async function readFilm(name: string, signal?: AbortSignal) {
  if (!recordings.includes(name)) throw new Error("样片未配置");
  const response = await fetch("./" + name, {
    signal,
    mode: "same-origin",
    redirect: "error",
  });
  if (
    !response.ok ||
    !response.headers.get("Content-Type")?.startsWith("video/mp4")
  )
    throw new Error("本地样片缺失");
  const blob = await response.blob();
  return new File([blob], name, { type: "video/mp4" });
}
