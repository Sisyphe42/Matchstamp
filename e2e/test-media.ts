import { execFileSync } from "node:child_process";
import { copyFileSync } from "node:fs";
import { basename, join } from "node:path";

function sample(source: string | undefined, output: string, args: string[]) {
  if (source) copyFileSync(join(source, basename(output)), output);
  else
    execFileSync("ffmpeg", [
      "-nostdin",
      "-y",
      "-loglevel",
      "error",
      ...args,
      output,
    ]);
}

export function mcpSamples(
  work: string,
  source = process.env.MATCHSTAMP_TEST_MEDIA,
) {
  const video = join(work, "sample.mp4");
  const image = join(work, "sample.png");
  const uploadClip = join(work, "clip.mp4");
  const still = join(work, "still.png");
  const transitions = join(work, "transitions.mp4");
  sample(source, video, [
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=320x180:rate=12",
    "-t",
    "18",
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-g",
    "6",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
  ]);
  sample(source, image, ["-i", video, "-frames:v", "1"]);
  sample(source, uploadClip, [
    "-ss",
    "2",
    "-i",
    video,
    "-t",
    "11",
    "-c",
    "copy",
  ]);
  sample(source, still, ["-ss", "3", "-i", video, "-frames:v", "1"]);
  sample(source, transitions, [
    "-f",
    "lavfi",
    "-i",
    "color=red:s=320x180:r=12:d=5[a];color=black:s=320x180:r=12:d=2[b];color=blue:s=320x180:r=12:d=6[c];[a][b][c]concat=n=3:v=1:a=0",
    "-c:v",
    "libx264",
    "-g",
    "6",
  ]);
  return { video, image, uploadClip, still, transitions };
}

export function aiSamples(
  work: string,
  source = process.env.MATCHSTAMP_TEST_MEDIA,
) {
  const video = join(work, "private_movie.mp4");
  const image = join(work, "private_photo.png");
  sample(source, video, [
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=320x180:rate=12",
    "-t",
    "12",
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-g",
    "6",
    "-pix_fmt",
    "yuv420p",
  ]);
  sample(source, image, ["-i", video, "-frames:v", "1"]);
  return { video, image };
}
