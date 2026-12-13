import type { Control } from "./catalog.js";
import { HALFTONE_SHAPES, HALFTONE_TEXTURES } from "./print-marks.js";
const range = (
  key: string,
  label: string,
  defaultValue: number,
  min: number,
  max: number,
): Control => ({ key, label, type: "range", default: defaultValue, min, max });
const colour = (
  key: string,
  label: string,
  defaultValue: string,
  when?: Control["when"],
): Control => ({ key, label, type: "color", default: defaultValue, when });
const select = (
  key: string,
  label: string,
  defaultValue: string,
  options: string[],
): Control => ({ key, label, type: "select", default: defaultValue, options });
export const PRINT_FOCUS_IDS = [
  "stippling",
  "halftone",
  "cmyk",
  "risograph",
  "crosshatch",
  "engraving",
  "led",
  "frosted",
  "fluted",
  "radial",
  "tiltshift",
];
export function expandedControls(id: string): Control[] {
  const controls: Control[] = [];
  if (["stippling", "halftone", "risograph"].includes(id))
    controls.push(
      range(
        "fontSize",
        id === "stippling"
          ? "Dot Spacing"
          : id === "halftone"
            ? "Dot Pitch"
            : "Cell Size",
        id === "halftone" ? 14 : 17,
        3,
        80,
      ),
    );
  if (id === "halftone")
    controls.push(
      select("htTexture", "Texture", "dots", HALFTONE_TEXTURES),
      select("htShape", "Dot shape", "square", HALFTONE_SHAPES),
    );
  if (["stippling", "halftone"].includes(id))
    controls.push(
      colour("printInk", "Ink colour", "#172530"),
      colour("printPaper", "Paper colour", "#f1ead8"),
    );
  if (id === "cmyk") {
    controls.push(colour("hcPaper", "Paper", "#f4ebd6"));
    for (const [ink, hex] of [
      ["C", "#00b6d0"],
      ["M", "#d62b75"],
      ["Y", "#f7d336"],
      ["K", "#24232b"],
    ])
      controls.push(
        colour(
          "hcInk" + ink,
          (
            { C: "Cyan", M: "Magenta", Y: "Yellow", K: "Black" } as Record<
              string,
              string
            >
          )[ink],
          hex,
        ),
      );
  }
  if (id === "crosshatch")
    controls.push(
      select("hatchPalette", "Palette", "drafting", [
        "drafting",
        "graphite",
        "sepia",
        "oxblood",
        "newsprint",
        "chalk",
        "blueline",
        "custom",
      ]),
      colour("hatchInk", "Ink colour", "#203e49", {
        key: "hatchPalette",
        equals: "custom",
      }),
      colour("hatchPaper", "Paper colour", "#f1ebd9", {
        key: "hatchPalette",
        equals: "custom",
      }),
    );
  if (id === "led")
    controls.push(
      colour("ledInk", "LED colour", "#f2ba57", {
        key: "ledColorMode",
        equals: "solid",
      }),
      colour("ledPaper", "Background colour", "#030608"),
    );
  if (id === "frosted")
    controls.push(colour("frostTint", "Tint colour", "#e5eff5"));
  if (id === "radial")
    controls.push(
      range("centerX", "Horizontal centre", 50, 0, 100),
      range("centerY", "Vertical centre", 50, 0, 100),
    );
  if (
    [
      "stippling",
      "halftone",
      "risograph",
      "crosshatch",
      "engraving",
      "led",
      "tiltshift",
    ].includes(id)
  )
    controls.push({
      key: "invertToggle",
      label: "Invert Mapping",
      type: "toggle",
      default: false,
    });
  return controls.map((c) => ({ ...c, version: "reference" }));
}
