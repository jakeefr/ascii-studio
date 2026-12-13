import { REFERENCE_STYLE_ADDITIONS } from "./reference-styles.js";
import { REFERENCE_PRESENTATION } from "./reference-presentation.js";
import { OBSERVED_CONTROLS } from "./observed-controls.js";
import { GLYPH_STYLE_IDS } from "./glyph-presets.js";
import { PRINT_FOCUS_IDS, expandedControls } from "./expanded-controls.js";
import { STYLE_PRESETS, type StylePreset } from "./style-presets.js";
export type ParamValue = number | string | boolean;
export type Params = Record<string, ParamValue>;
export type Control = {
  key: string;
  label: string;
  type: "range" | "select" | "color" | "text" | "toggle";
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
  optionLabels?: Record<string, string>;
  default: ParamValue;
  when?: { key: string; equals?: ParamValue; notEquals?: ParamValue };
  hidden?: boolean;
  version?: "legacy" | "reference";
};
export function controlIsVisible(c: Control, values: Params) {
  return (
    !c.hidden &&
    !(values.asciiGlyphKind === "shapes" && c.key.startsWith("edge")) &&
    (!c.version || c.version === values.renderVersion) &&
    (!c.when ||
      ("equals" in c.when
        ? values[c.when.key] === c.when.equals
        : values[c.when.key] !== c.when.notEquals))
  );
}
export type Definition = {
  id: string;
  name: string;
  category: string;
  description: string;
  glyph?: boolean;
  controls: Control[];
  defaults: Params;
  versioned?: boolean;
  legacyDefaults?: Params;
  presets?: StylePreset[];
};
const range = (
  key: string,
  label: string,
  value: number,
  min = 0,
  max = 100,
  step = 1,
): Control => ({ key, label, type: "range", default: value, min, max, step });
const select = (
  key: string,
  label: string,
  value: string,
  options: string[],
): Control => ({ key, label, type: "select", default: value, options });
const color = (key: string, label: string, value: string): Control => ({
  key,
  label,
  type: "color",
  default: value,
});
const palette = select("palette", "Palette", "mint", [
  "mint",
  "amber",
  "rose",
  "ice",
  "cobalt",
  "paper",
]);
const cell = range("cell", "Cell size", 9, 3, 64);
const amount = range("amount", "Intensity", 65);
const grain = range("grain", "Paper grain", 12);
const angle = range("angle", "Angle", 45, 0, 360);
const seed = range("seed", "Variation", 42, 0, 99999);
const foreground = color("foreground", "Ink", "#b6f5d2");
const background = color("background", "Paper", "#080b0b");
const glyphControls: Control[] = [
  cell,
  select("colorMode", "Colour", "source", ["source", "mono", "palette"]),
  foreground,
  background,
  select("backdrop", "Backdrop", "solid", ["solid", "original", "transparent"]),
  { key: "chars", label: "Characters", type: "text", default: " .:-=+*#%@" },
  range("coverage", "Coverage", 100),
  range("shadow", "Hide shadows", 8),
  range("opacity", "Character opacity", 100),
  { key: "invert", label: "Invert mapping", type: "toggle", default: false },
];
function def(
  id: string,
  name: string,
  category: string,
  description: string,
  controls: Control[],
  glyph = false,
): Definition {
  return {
    id,
    name,
    category,
    description,
    controls,
    defaults: Object.fromEntries(controls.map((c) => [c.key, c.default])),
    glyph,
  };
}
export const STYLES: Definition[] = [
  def(
    "characters",
    "Characters",
    "ASCII & type",
    "Your image, drawn in light and letters.",
    glyphControls,
    true,
  ),
  def(
    "mixed",
    "Mixed glyphs",
    "ASCII & type",
    "Letters, symbols and marks in a seeded field.",
    [
      ...glyphControls.map((c) =>
        c.key === "chars" ? { ...c, default: "01/+=×:;#<>" } : c,
      ),
      seed,
    ],
    true,
  ),
  def(
    "block",
    "Block",
    "ASCII & type",
    "Solid characters and carefully held shadows.",
    glyphControls.map((c) =>
      c.key === "chars" ? { ...c, default: " ░▒▓█" } : c,
    ),
    true,
  ),
  def(
    "dots",
    "Dots",
    "ASCII & type",
    "A quiet field of tonal punctuation.",
    glyphControls.map((c) =>
      c.key === "chars" ? { ...c, default: " ·∙•●" } : c,
    ),
    true,
  ),
  def(
    "braille",
    "Braille",
    "ASCII & type",
    "Eight-dot characters preserve fine silhouettes.",
    glyphControls.filter((c) => c.key !== "chars"),
    true,
  ),
  def(
    "shapes",
    "ASCII shapes",
    "ASCII & type",
    "Geometric marks, measured by the image.",
    [cell, palette, foreground, background, amount, seed],
  ),
  def(
    "dither",
    "Dither",
    "Print & paper",
    "Ordered or error-diffused ink with a limited palette.",
    [
      range("cell", "Pixel scale", 3, 1, 16),
      select("algorithm", "Algorithm", "bayer", ["bayer", "floyd-steinberg"]),
      palette,
      amount,
      background,
      foreground,
    ],
  ),
  def(
    "pixel",
    "Pixel art",
    "Pixel & form",
    "A small-resolution picture with deliberate colour.",
    [cell, range("levels", "Colour levels", 6, 2, 16)],
  ),
  def(
    "mosaic",
    "Mosaic",
    "Pixel & form",
    "Coloured tiles separated by fine dark grout.",
    [cell, range("gap", "Grout", 14, 0, 70), background],
  ),
  def(
    "studs",
    "Studded tiles",
    "Pixel & form",
    "Tactile blocks with a lit circular stud.",
    [cell, range("depth", "Relief", 50), background],
  ),
  def(
    "voxel",
    "Voxel",
    "Pixel & form",
    "Isometric relief cut from the source colours.",
    [
      range("cell", "Cell size", 16, 6, 64),
      range("depth", "Height", 50),
      background,
    ],
  ),
  def(
    "stippling",
    "Stippling",
    "Print & paper",
    "Sparse, seeded dots carrying the picture.",
    [cell, amount, foreground, background, seed],
  ),
  def(
    "halftone",
    "Halftone",
    "Print & paper",
    "Print dots scaled by local image tone.",
    [cell, angle, foreground, background, amount],
  ),
  def(
    "cmyk",
    "CMYK print",
    "Print & paper",
    "Overprinted cyan, magenta, yellow and black screens.",
    [cell, angle, amount],
  ),
  def(
    "risograph",
    "Risograph",
    "Print & paper",
    "Two offset inks, imperfectly registered on paper.",
    [cell, palette, range("offset", "Registration", 3, 0, 12), grain, seed],
  ),
  def(
    "cyanotype",
    "Cyanotype",
    "Print & paper",
    "Prussian blue, sunlit paper and a little texture.",
    [amount, grain, range("exposure", "Exposure", 52), seed],
  ),
  def(
    "blueprint",
    "Blueprint",
    "Print & paper",
    "Contour lines on a blue drafting grid.",
    [
      range("detail", "Edge detail", 45),
      range("grid", "Grid spacing", 24, 8, 64),
      grain,
    ],
  ),
  def(
    "duotone",
    "Duotone",
    "Colour & light",
    "Two inks with a continuous tonal transition.",
    [foreground, background, range("contrast", "Contrast", 110, 10, 200)],
  ),
  def(
    "gradient",
    "Gradient map",
    "Colour & light",
    "Remap light through a small curated palette.",
    [palette, amount],
  ),
  def(
    "posterize",
    "Posterize",
    "Colour & light",
    "Reduce the image to a few clear colour steps.",
    [range("levels", "Colour levels", 4, 2, 12)],
  ),
  def(
    "crosshatch",
    "Crosshatch",
    "Print & paper",
    "Crossed line screens deepen with the shadows.",
    [cell, angle, foreground, background, amount],
  ),
  def(
    "engraving",
    "Engraving",
    "Print & paper",
    "Fine, wavy cuts made from the source luminance.",
    [cell, amount, foreground, background],
  ),
  def(
    "edge",
    "Edge glow",
    "Colour & light",
    "Luminous contours on a dark ground.",
    [range("detail", "Sensitivity", 55), amount, foreground, background],
  ),
  def(
    "led",
    "LED matrix",
    "Pixel & form",
    "Coloured diodes with softly lit centres.",
    [cell, range("glow", "Glow", 50), background],
  ),
  def(
    "crt",
    "CRT monitor",
    "Signal & glass",
    "Phosphor cells, scanlines and signal falloff.",
    [range("cell", "Phosphor pitch", 3, 1, 12), amount, grain],
  ),
  def(
    "rgb",
    "RGB split",
    "Signal & glass",
    "Separate the channels without losing the source.",
    [range("offset", "Separation", 6, 0, 40), angle, amount],
  ),
  def(
    "thermal",
    "Thermal",
    "Colour & light",
    "A heat-camera palette driven by luminance.",
    [amount, grain, seed],
  ),
  def(
    "scanline",
    "Scanline",
    "Signal & glass",
    "A moving line screen over the original image.",
    [range("cell", "Spacing", 5, 2, 24), amount, range("speed", "Drift", 20)],
  ),
  def(
    "frosted",
    "Frosted glass",
    "Signal & glass",
    "Seeded refraction softened behind a matte surface.",
    [range("cell", "Frost scale", 5, 1, 24), amount, grain, seed],
  ),
  def(
    "fluted",
    "Fluted glass",
    "Signal & glass",
    "Reeded panes bend and shade the image.",
    [
      range("cell", "Flute width", 24, 4, 100),
      range("depth", "Refraction", 55),
      angle,
      amount,
    ],
  ),
  def(
    "radial",
    "Radial blur",
    "Signal & glass",
    "A multi-sample zoom around the image centre.",
    [
      amount,
      range("centerX", "Centre X", 50),
      range("centerY", "Centre Y", 50),
    ],
  ),
  def(
    "tiltshift",
    "Tilt-shift",
    "Signal & glass",
    "A focused band with a gradual falloff.",
    [
      amount,
      range("focus", "Focus position", 50),
      range("width", "Focus width", 35),
      angle,
    ],
  ),
];
STYLES.push(...REFERENCE_STYLE_ADDITIONS);
const keycapStyle = STYLES.find((d) => d.id === "keycap")!;
keycapStyle.controls.push({
  key: "kcCustomFont",
  label: "Uploaded font family",
  type: "text",
  default: "none",
  hidden: true,
});
keycapStyle.defaults.kcCustomFont = "none";
const pixelStyleIds = ["pixel", "mosaic", "studs", "voxel"];
const toneStyleIds = [
  "duotone",
  "gradient",
  "posterize",
  "edge",
  "crt",
  "rgb",
  "thermal",
  "scanline",
];
for (const id of [
  "cyanotype",
  "blueprint",
  "dither",
  ...GLYPH_STYLE_IDS,
  ...pixelStyleIds,
  ...toneStyleIds,
  ...PRINT_FOCUS_IDS,
]) {
  const d = STYLES.find((s) => s.id === id)!,
    old = d.controls.map((c) => ({ ...c, version: "legacy" as const })),
    observed = OBSERVED_CONTROLS[
      REFERENCE_PRESENTATION.find((record) => record.id === id)?.referenceId ||
        id
    ].controls.map((c) => ({
      ...c,
      version: "reference" as const,
    }));
  d.versioned = true;
  d.legacyDefaults = { ...d.defaults };
  d.controls = [
    {
      key: "renderVersion",
      label: "Treatment version",
      type: "select",
      default: "reference",
      options: ["legacy", "reference"],
      hidden: true,
    },
    ...old,
    ...observed,
    ...(id === "crt"
      ? [
          {
            ...color("crtTint", "Phosphor tint", "#ffffff"),
            version: "reference" as const,
          },
          {
            key: "crtMono",
            label: "Monochrome phosphor",
            type: "toggle" as const,
            default: false,
            version: "reference" as const,
          },
        ]
      : []),
    ...expandedControls(id),
    ...(toneStyleIds.includes(id)
      ? [
          {
            key: "invertToggle",
            label: "Invert Mapping",
            type: "toggle" as const,
            default: false,
            version: "reference" as const,
          },
        ]
      : []),
    ...(id === "duotone"
      ? [
          {
            ...color("duotoneShadow", "Shadow ink", "#102535"),
            version: "reference" as const,
            when: { key: "duotonePreset", equals: "custom" },
          },
          {
            ...color("duotoneHighlight", "Highlight ink", "#ffc26f"),
            version: "reference" as const,
            when: { key: "duotonePreset", equals: "custom" },
          },
        ]
      : []),
    ...(id === "scanline"
      ? [
          {
            ...color("scanTint", "Tint colour", "#ffffff"),
            version: "reference" as const,
          },
        ]
      : []),
    ...(pixelStyleIds.includes(id)
      ? [
          ...(id !== "voxel"
            ? [
                {
                  ...range(
                    "fontSize",
                    id === "pixel" ? "Pixel Size" : "Block Size",
                    11,
                    id === "studs" ? 5 : 3,
                    80,
                  ),
                  version: "reference" as const,
                },
              ]
            : []),
          {
            ...select("blendMode", "Blend Mode", "source-over", [
              "source-over",
              "overlay",
              "color-dodge",
              "screen",
              "lighter",
            ]),
            version: "reference" as const,
          },
          {
            ...range("charOpacity", "Char Opacity", 100),
            version: "reference" as const,
          },
          {
            key: "invertToggle",
            label: "Invert Mapping",
            type: "toggle" as const,
            default: false,
            version: "reference" as const,
          },
        ]
      : []),
    ...(GLYPH_STYLE_IDS.includes(id)
      ? [
          {
            ...select("backdrop", "Glyph background", "transparent", [
              "solid",
              "original",
              "transparent",
            ]),
            version: "reference" as const,
          },
          {
            ...range(
              "fontSize",
              id === "dots"
                ? "Dot Size"
                : id === "block"
                  ? "Block Size"
                  : "Font Size",
              11,
              3,
              80,
            ),
            version: "reference" as const,
          },
          {
            ...select("blendMode", "Blend Mode", "source-over", [
              "source-over",
              "overlay",
              "color-dodge",
              "screen",
              "lighter",
            ]),
            version: "reference" as const,
          },
          {
            ...range("charOpacity", "Char Opacity", 100),
            version: "reference" as const,
          },
          {
            ...range("hideShadows", "Hide shadows", 8, 0, 60),
            version: "reference" as const,
          },
          {
            key: "invertToggle",
            label: "Invert Mapping",
            type: "toggle" as const,
            default: false,
            version: "reference" as const,
          },
        ]
      : []),
    ...(id === "dither"
      ? [
          {
            key: "ditherCustom",
            label: "Custom palette",
            type: "text" as const,
            default: "#000000,#ffffff",
            when: { key: "ditherPalette", equals: "custom" },
            version: "reference" as const,
          },
        ]
      : []),
  ];
  d.defaults = Object.fromEntries(d.controls.map((c) => [c.key, c.default]));
  d.presets = STYLE_PRESETS[id];
  if (id === "gradient") {
    const palette = d.controls.find((c) => c.key === "gmPalette")!;
    palette.options = [...palette.options!, "custom"];
  }
  if (id === "characters") {
    const preset = d.controls.find((c) => c.key === "charPreset")!;
    preset.options = [...preset.options!, "custom"];
    const custom = d.controls.find((c) => c.key === "customChars")!;
    custom.when = { key: "charPreset", equals: "custom" };
  }
}
for (const id of ["characters", "asciiStudio"]) {
  const style = STYLES.find((d) => d.id === id)!;
  const when = { key: "edgeToggle", equals: true };
  const controls: Control[] = [
    {
      key: "edgeToggle",
      label: "Follow edges",
      type: "toggle",
      default: false,
    },
    { ...range("edgeThreshold", "Edge threshold", 30), when },
    { ...range("edgeWidth", "Edge width · cells", 1, 0.5, 2, 0.1), when },
    {
      key: "edgeSet",
      label: "Edge characters",
      type: "text",
      default: "|/-\\_",
      when,
    },
  ];
  style.controls.push(...controls);
  for (const c of controls) style.defaults[c.key] = c.default;
}
for (const record of REFERENCE_PRESENTATION) {
  const d = STYLES.find((s) => s.id === record.id);
  if (d) {
    d.name = record.name;
    d.category = record.category;
  }
}
export const EFFECTS: Definition[] = [
  def(
    "brightness",
    "Brightness / contrast",
    "Tone",
    "Adjust the finished image.",
    [
      range("brightness", "Brightness", 0, -100, 100),
      range("contrast", "Contrast", 100, 0, 200),
    ],
  ),
  def("saturation", "Saturation", "Tone", "Control colour intensity.", [
    range("amount", "Saturation", 100, 0, 200),
  ]),
  def("hue", "Hue", "Tone", "Rotate the colour spectrum.", [
    range("amount", "Hue", 0, -180, 180),
  ]),
  def("tint", "Colour tint", "Tone", "Mix a solid ink into the frame.", [
    foreground,
    amount,
  ]),
  def("grayscale", "Greyscale", "Tone", "Reduce colour to light.", [amount]),
  def("invert", "Invert", "Tone", "Invert each colour channel.", [amount]),
  def("threshold", "Threshold", "Tone", "Reduce tone to two values.", [
    range("amount", "Cutoff", 50),
  ]),
  def("blur", "Blur", "Lens", "Soften the whole frame.", [
    range("amount", "Radius", 3, 0, 30),
  ]),
  def("vignette", "Vignette", "Light", "Darken the outer edge.", [
    amount,
    range("size", "Clear centre", 55),
  ]),
  def("bloom", "Bloom", "Light", "Diffuse only the brightest areas.", [
    amount,
    range("threshold", "Threshold", 65),
    range("radius", "Radius", 12, 0, 100),
  ]),
  def(
    "chromatic",
    "Chromatic offset",
    "Signal",
    "Push channels apart radially.",
    [range("amount", "Offset", 6, 0, 30)],
  ),
  def(
    "rgb",
    "RGB split",
    "Signal",
    "Shift red and blue in opposite directions.",
    [range("amount", "Offset", 5, 0, 30)],
  ),
  def(
    "grain",
    "Film grain",
    "Surface",
    "A deterministic texture in the final frame.",
    [range("amount", "Amount", 18), seed],
  ),
  def("scanlines", "Scanlines", "Signal", "A dark horizontal line screen.", [
    range("cell", "Spacing", 5, 2, 24),
    range("amount", "Darkness", 35),
  ]),
  def("sharpen", "Sharpen", "Surface", "Unsharp detail enhancement.", [
    range("amount", "Strength", 45),
  ]),
  def("pixelate", "Pixelate", "Surface", "Downsample the finished frame.", [
    range("cell", "Pixel size", 8, 2, 64),
  ]),
];
EFFECTS.push(
  def(
    "levels",
    "Levels",
    "Tone",
    "Composite and per-channel input, gamma and output points. Edit structured settings in Processing.",
    [],
  ),
  def(
    "curves",
    "Curves",
    "Tone",
    "Editable composite and per-channel tone curves. Edit structured settings in Processing.",
    [],
  ),
  def("crt", "CRT Curvature", "Signal", "Barrel-warp the rendered image.", [
    range("amount", "Curvature", 30),
    range("overscan", "Overscan", 5, 0, 30),
  ]),
  def(
    "characterBloom",
    "Character Bloom",
    "Characters",
    "Bloom bright marks independently in a cell screen.",
    [
      range("amount", "Strength", 60),
      range("cell", "Cell Size", 11, 3, 80),
      range("radius", "Radius", 3, 0, 30),
      range("threshold", "Threshold", 30),
    ],
  ),
  def(
    "characterChromatic",
    "Character Chromatic",
    "Characters",
    "Offset channels with seeded cell-local directions.",
    [
      range("amount", "Offset", 3, 0, 30),
      range("cell", "Cell Size", 11, 3, 80),
      seed,
    ],
  ),
  def(
    "glitch",
    "Glitch",
    "Signal",
    "Displaced bands, block corruption and split channels.",
    [
      range("amount", "Strength", 65),
      range("cell", "Block Size", 18, 2, 80),
      seed,
    ],
  ),
  def("halftone", "Halftone", "Print", "A luminance-driven dot screen.", [
    range("cell", "Dot Size", 8, 2, 60),
    range("amount", "Strength", 100),
  ]),
  def(
    "ascii",
    "ASCII",
    "Characters",
    "Sample the current frame into a real character grid.",
    [
      range("cell", "Font Size", 9, 3, 60),
      {
        key: "chars",
        label: "Characters",
        type: "text",
        default: " .:-=+*#%@",
      },
      foreground,
      background,
    ],
  ),
  def("diffuse", "Diffuse", "Surface", "Seeded directional pixel scattering.", [
    range("amount", "Distance", 4, 0, 40),
    seed,
  ]),
  def(
    "reduceNoise",
    "Reduce Noise",
    "Surface",
    "Edge-aware local colour averaging.",
    [range("amount", "Strength", 60), range("threshold", "Threshold", 35)],
  ),
  ...["pinch", "spherize", "twirl", "ripple", "zigzag", "polar", "shear"].map(
    (id) => {
      const d = STYLES.find((s) => s.id === id)!;
      return { ...d, category: "Distort" };
    },
  ),
  def(
    "fragment",
    "Fragment",
    "Distort",
    "Combine offset copies of the source.",
    [
      range("distance", "Distance", 8, 0, 80),
      range("amount", "Strength", 70),
      angle,
    ],
  ),
  def(
    "filmDust",
    "Film Dust",
    "Surface",
    "Seeded flecks and hairline scratches.",
    [
      range("amount", "Density", 30),
      range("size", "Particle Size", 2, 1, 12),
      seed,
    ],
  ),
  def("noise", "Noise", "Surface", "Monochrome or coloured noise.", [
    range("amount", "Amount", 20),
    { key: "colored", label: "Colored", type: "toggle", default: true },
    seed,
  ]),
);
export const POST_EFFECT_IDS = [
  "levels",
  "curves",
  "vignette",
  "scanlines",
  "crt",
  "chromatic",
  "bloom",
  "characterBloom",
  "characterChromatic",
  "grain",
  "glitch",
  "rgb",
  "pixelate",
  "halftone",
  "ascii",
  "diffuse",
  "threshold",
  "reduceNoise",
  "pinch",
  "spherize",
  "twirl",
  "ripple",
  "zigzag",
  "polar",
  "shear",
  "fragment",
  "filmDust",
  "noise",
  "sharpen",
  "blur",
];
export const styleById = (id: string) => {
  const d = STYLES.find((d) => d.id === id);
  if (!d) throw new Error(`Unknown style: ${id}`);
  return d;
};
export const effectById = (id: string) => {
  const d = EFFECTS.find((d) => d.id === id);
  if (!d) throw new Error(`Unknown effect: ${id}`);
  return d;
};
export function validateParams(definition: Definition, params: Params): Params {
  if (definition.id === "schematic" && "" in params) {
    params = { ...params, invertToggle: params[""] };
    delete params[""];
  }
  const out = { ...definition.defaults };
  if (definition.versioned && params.renderVersion === undefined) {
    out.renderVersion =
      Object.keys(params).length === 0 ||
      Object.keys(params).some(
        (key) =>
          definition.controls.some(
            (c) => c.key === key && c.version === "reference",
          ) && !(key in (definition.legacyDefaults || {})),
      )
        ? "reference"
        : "legacy";
  }
  if (out.renderVersion === "legacy")
    Object.assign(out, definition.legacyDefaults);
  for (const [key, value] of Object.entries(params)) {
    const c = definition.controls.find((c) => c.key === key);
    if (!c) throw new Error(`Unknown parameter ${key} for ${definition.name}`);
    if (
      key === "kcCustomFont" &&
      value !== "none" &&
      !/^FormFont-[a-f0-9]{32}$/.test(String(value))
    )
      throw Error(
        "Import the actual font file first and use its returned family",
      );
    if (
      key === "ditherCustom" &&
      (typeof value !== "string" ||
        !/^#[\da-f]{6}(,\s*#[\da-f]{6}){1,15}$/i.test(value))
    )
      throw new Error("Custom palette needs 2–16 comma-separated hex colours");
    if (
      c.type === "range" &&
      (typeof value !== "number" ||
        !Number.isFinite(value) ||
        value < c.min! ||
        value > c.max!)
    )
      throw new Error(`${c.label} must be between ${c.min} and ${c.max}`);
    if (
      c.type === "select" &&
      (typeof value !== "string" || !c.options!.includes(value))
    )
      throw new Error(`Invalid ${c.label}`);
    if (
      c.type === "color" &&
      (typeof value !== "string" || !/^#[\da-f]{6}$/i.test(value))
    )
      throw new Error(`Invalid ${c.label} colour`);
    if (
      c.type === "text" &&
      (typeof value !== "string" ||
        [...value].length < 1 ||
        [...value].length > 128)
    )
      throw new Error(`${c.label} requires 1–128 characters`);
    if (key === "edgeSet" && !/^.{4,5}$/u.test(String(value)))
      throw Error(
        "Enter 4 or 5 edge characters in order: vertical, rising, horizontal, falling and optional low horizontal.",
      );
    if (c.type === "toggle" && typeof value !== "boolean")
      throw new Error(`Invalid ${c.label}`);
    out[key] = value;
  }
  return out;
}
