import { execFileAsync } from "./media.js";
import type { ExportOptions } from "../shared/model.js";

export type Encoder = {
  name: string;
  options: string[];
  input?: string[];
  upload?: string;
};
export const software: Encoder = {
  name: "libx264",
  options: ["-preset", "fast", "-crf", "18"],
};

const nvenc: Encoder = {
  name: "h264_nvenc",
  options: ["-preset", "p4", "-rc", "vbr", "-cq", "18", "-b:v", "0"],
};
const qsv: Encoder = {
  name: "h264_qsv",
  options: ["-preset", "fast", "-global_quality", "18"],
};
const amf: Encoder = {
  name: "h264_amf",
  options: ["-quality", "balanced", "-rc", "cqp", "-qp_i", "18", "-qp_p", "19"],
};
const apple: Encoder = {
  name: "h264_videotoolbox",
  options: ["-allow_sw", "0", "-q:v", "75"],
};
const vaapi: Encoder = {
  name: "h264_vaapi",
  input: ["-vaapi_device", "/dev/dri/renderD128"],
  upload: ",format=nv12,hwupload",
  options: ["-qp", "18"],
};

export function videoCodec(encoder: Encoder) {
  return [
    "-c:v",
    encoder.name,
    ...encoder.options,
    "-bf",
    "0",
    ...(encoder.upload
      ? []
      : ["-pix_fmt", encoder === qsv ? "nv12" : "yuv420p"]),
  ];
}

// Listing a codec in ffmpeg -encoders only means FFmpeg was built with it.
// Actually open a hardware session and encode frames before starting a movie.
async function probe(ffmpeg: string) {
  const candidates =
    process.platform === "darwin"
      ? [apple]
      : process.platform === "win32"
        ? [nvenc, qsv, amf]
        : [nvenc, vaapi, qsv];
  for (const encoder of candidates) {
    try {
      await execFileAsync(
        ffmpeg,
        [
          "-v",
          "error",
          "-nostdin",
          ...(encoder.input ?? []),
          "-f",
          "lavfi",
          "-i",
          "color=size=640x360:rate=24",
          "-frames:v",
          "2",
          ...(encoder.upload ? ["-vf", encoder.upload.slice(1)] : []),
          ...videoCodec(encoder),
          "-f",
          "null",
          "-",
        ],
        { timeout: 6000, windowsHide: true, maxBuffer: 65536 },
      );
      return encoder;
    } catch {
      /* Try the next available backend. */
    }
  }
  return software;
}
const detected = new Map<string, Promise<Encoder>>();
export function hardwareEncoder() {
  const ffmpeg = process.env.FORM_FFMPEG || "ffmpeg";
  if (!detected.has(ffmpeg)) detected.set(ffmpeg, probe(ffmpeg));
  return detected.get(ffmpeg)!;
}

export function shouldAccelerate(
  mode: ExportOptions["acceleration"],
  width: number,
  height: number,
  frames: number,
) {
  if (mode === "cpu") return false;
  // Initializing a hardware device costs more than drawing a tiny clip.
  return (
    mode === "gpu" || (frames >= 4 && width * height * frames >= 4_000_000)
  );
}
