import { execFile } from "node:child_process";
import { promisify } from "node:util";
export const execFileAsync = promisify(execFile);
export async function probeVideo(path: string) {
  const { stdout } = await execFileAsync(
    process.env.FORM_FFPROBE || "ffprobe",
    ["-v", "error", "-show_streams", "-show_format", "-of", "json", path],
    { maxBuffer: 8e6, timeout: 30000, windowsHide: true },
  );
  const data = JSON.parse(stdout);
  const v = data.streams?.find((s: any) => s.codec_type === "video");
  if (!v) throw new Error("No video stream found");
  const [a, b] = String(v.avg_frame_rate || "24/1")
    .split("/")
    .map(Number);
  const fps = a / (b || 1) || 24;
  const { stdout: frames } = await execFileAsync(
    process.env.FORM_FFPROBE || "ffprobe",
    [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "frame=best_effort_timestamp_time,duration_time,pkt_duration_time",
      "-of",
      "json",
      path,
    ],
    { maxBuffer: 8e6, timeout: 30000, windowsHide: true },
  );
  const decoded = JSON.parse(frames).frames || [];
  const timestamps: number[] = decoded
    .map((frame: any) => Number.parseFloat(frame.best_effort_timestamp_time))
    .filter(Number.isFinite);
  const lastFrame = decoded.at(-1),
    lastDuration =
      Number(lastFrame?.duration_time || lastFrame?.pkt_duration_time) ||
      1 / fps;
  const timelineDuration =
    (timestamps.at(-1) || 0) - (timestamps[0] || 0) + lastDuration;
  return {
    width: Number(v.width),
    height: Number(v.height),
    duration:
      Math.max(
        Number(v.duration) || 0,
        Number(data.format?.duration) || 0,
        timelineDuration,
      ) || 1,
    fps,
    timestamps,
    hasAudio: data.streams.some((s: any) => s.codec_type === "audio"),
  };
}
