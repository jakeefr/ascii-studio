import type { Control, Definition } from "./catalog.js";
import { OBSERVED_CONTROLS } from "./observed-controls.js";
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
const blend = [
  "0",
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "11",
  "12",
  "13",
];
export function observedStyle(
  id: string,
  category: string,
  description: string,
  extra: Control[] = [],
): Definition {
  const record = OBSERVED_CONTROLS[id];
  if (!record) throw new Error("Missing observed mode " + id);
  const definition = style(id, record.name, category, description, [
    ...record.controls.filter((c) => !!c.key),
    ...extra,
  ]);
  const conditions: Record<string, Control["when"]> = {
    moltenTint: { key: "moltenPalette", equals: "custom" },
    topographyInk: { key: "topographyTheme", equals: "custom" },
    schematicInk: { key: "schematicPalette", equals: "custom" },
    formSeed: { key: "form-jitter", notEquals: 0 },
    lensdNoiseFreq: { key: "lensdNoise", notEquals: 0 },
    lensdNoiseOffset: { key: "lensdNoise", notEquals: 0 },
  };
  for (const c of definition.controls)
    if (conditions[c.key]) c.when = conditions[c.key];
  return definition;
}
function style(
  id: string,
  name: string,
  category: string,
  description: string,
  controls: Control[],
): Definition {
  return {
    id,
    name,
    category,
    description,
    controls,
    defaults: Object.fromEntries(controls.map((c) => [c.key, c.default])),
  };
}
// Names and bounded UI facts were observed in the reference. Algorithms are original.
export const REFERENCE_STYLE_ADDITIONS: Definition[] = [
  style(
    "asciiStudio",
    "ASCII Studio",
    "ASCII & type",
    "Characters and mixed geometric marks sampled from the source.",
    [
      range("fontSize", "Font Size", 11, 3, 80),
      select("asciiGlyphKind", "Glyph", "chars", ["shapes", "chars"]),
      select("asciiShapeSet", "Shape", "mixed", [
        "dotsRings",
        "basic",
        "squares",
        "stars",
        "hatch",
        "mixed",
      ]),
      select("asciiMixMode", "Mix", "ramp", [
        "ramp",
        "interleave",
        "checker",
        "noise",
        "stack",
        "random",
      ]),
      select("asciiStudioCharPreset", "Preset", "standard", [
        "custom",
        "standard",
        "classic",
        "ink",
        "minimal",
        "blocks",
        "bars",
        "quadrants",
        "braille",
        "numeric",
        "binary",
        "hacker",
        "alpha",
        "dots",
        "geometric",
        "math",
        "katakana",
      ]),
      {
        key: "asciiStudioChars",
        label: "Chars",
        type: "text",
        default: "@#S08Xx+=-;:. ",
      },
      select("asciiPalette", "Palette", "acidPop", [
        "source",
        "acidPop",
        "cmykShock",
        "yvesDots",
        "candyDots",
        "toxicGreen",
        "purplePop",
        "nightDots",
        "lemonade",
        "neonSunset",
        "cottonCandy",
        "laserGrid",
        "vapor",
        "heat",
        "mono",
        "blueprint",
        "extract",
      ]),
      range("asciiSeed", "Variation", 42),
      range("charOpacity", "Char Opacity", 100),
      color("background", "Paper", "#080808"),
    ],
  ),
  style(
    "keycap",
    "Keycap ASCII",
    "ASCII & type",
    "An image-built field of beveled keys with real character and tile controls.",
    [
      select("kcBackground", "Background", "dark", ["dark", "light"]),
      select("kcPalette", "Palette", "teal", [
        "teal",
        "graphite",
        "amber",
        "phosphor",
        "ice",
        "rose",
      ]),
      range("kc-size", "Tile Size", 30),
      range("kc-aspect", "Key Width", 15),
      range("kc-gap", "Gap", 60),
      range("kc-radius", "Corner Radius", 22),
      range("kc-border", "Border", 25),
      range("kc-glyph", "Character Size", 74),
      range("kc-focus", "Subject Focus", 50),
      range("kc-cutoff", "Empty Below", 26),
      range("kc-invert", "Inverted Keys", 20),
      range("kc-scatter", "Scatter", 20),
      range("kc-grid", "Grid Lines", 12),
      select("kcChars", "Set", "classic", [
        "classic",
        "blocks",
        "binary",
        "hex",
        "letters",
        "custom",
      ]),
      {
        key: "kcCustomChars",
        label: "Custom chars",
        type: "text",
        default: "@#S08Xx+=-;:. ",
      },
      select("kcFont", "Font", "geistmono", [
        "geistmono",
        "geist",
        "typewriter",
      ]),
      select("kcColor", "Mode", "tint", ["tint", "source"]),
      range("kc-accent", "Accent", 0),
      color("kcTint", "Key tint", "#60c4b6"),
      color("kcGround", "Ground colour", "#080b0c"),
    ],
  ),
  style(
    "neongrid",
    "Neon Grid",
    "Geometric",
    "A source-shaped field of luminous, warped grid cells.",
    [
      range("grid-scale", "Scale", 0),
      range("grid-glow", "Glow", 60),
      range("grid-confine", "Confine", 65),
      range("grid-warp", "Warp", 35),
      select("gridPalette", "Palette", "cyan", [
        "cyan",
        "magenta",
        "acid",
        "amber",
        "violet",
        "ice",
        "white",
        "custom",
      ]),
      {
        key: "invertToggle",
        label: "Invert Mapping",
        type: "toggle",
        default: false,
      },
    ],
  ),
  style(
    "hexhalftone",
    "Honeycomb Screen",
    "Print & paper",
    "Rotated honeycomb ink screens with photo-colour dots and paper control.",
    [
      range("sfx-hexhalftone-size", "Dot Size", 13, 3, 40),
      range("sfx-hexhalftone-angle", "Screen Angle", 0, 0, 60),
      range("sfx-hexhalftone-color", "Photo Colour Ink", 0, 0, 1, 0.01),
      range("sfx-hexhalftone-paper", "Paper Tone", 0.45, 0, 1, 0.01),
      range("sfx-hexhalftone-shape", "Dot Shape", 0, 0, 1, 0.01),
      select("sfx-hexhalftone-blendmode", "Blend Mode", "0", blend),
    ],
  ),
  style(
    "paperstock",
    "Crumpled Print",
    "Print & paper",
    "A deformed paper surface with creases, fibres, directional light and torn edges.",
    [
      range("sfx-paperstock-intensity", "Paper Strength", 0.8, 0, 1, 0.01),
      range("sfx-paperstock-crumple", "Crush", 0.95, 0, 2, 0.01),
      range("sfx-paperstock-crumple_scale", "Crease Size", 5, 1, 10, 0.1),
      range("sfx-paperstock-flatness", "Smoothing", 7, 1, 60),
      range("sfx-paperstock-displace", "Warp", 0.0016, 0, 0.08, 0.0001),
      range("sfx-paperstock-fiber", "Pulp Fibres", 0.44, 0, 1, 0.01),
      range("sfx-paperstock-fiber_scale", "Fibre Length", 1.7, 0.5, 4, 0.1),
      range("sfx-paperstock-light_angle", "Lamp Angle", 0.18, 0, 1, 0.01),
      range("sfx-paperstock-light_elev", "Lamp Height", 0.52, 0, 1, 0.01),
      range("sfx-paperstock-tear", "Torn Edge", 0, 0, 1, 0.01),
      select("sfx-paperstock-blendmode", "Blend Mode", "0", blend),
      range("sfx-paperstock-seed", "Seed", 0, 0, 999),
    ],
  ),
  style(
    "oilpool",
    "Petrol Sheen",
    "Material & texture",
    "Thin-film colour bands, pooled islands and a source-preserving interference sheen.",
    [
      range("sfx-oilpool-scale", "Scale", 1, 0.3, 3, 0.01),
      range("sfx-oilpool-bands", "Bands", 0.6, 0, 1, 0.01),
      range("sfx-oilpool-strength", "Strength", 0.6, 0, 1, 0.01),
      range("sfx-oilpool-islands", "Puddle Islands", 0, 0, 1, 0.01),
      select("sfx-oilpool-blendmode", "Blend Mode", "0", blend),
      range("sfx-oilpool-seed", "Seed", 0, 0, 999),
    ],
  ),
  style(
    "anodized",
    "Heat Tint",
    "Material & texture",
    "Brushed metal and oxide interference, with controllable torch rings.",
    [
      range("sfx-anodized-shift", "Oxide Shift", 0.18, 0, 1, 0.01),
      range("sfx-anodized-brush", "Brushing", 0.5, 0, 1, 0.01),
      range("sfx-anodized-metal", "Metal", 0.6, 0, 1, 0.01),
      range("sfx-anodized-torch", "Torch Rings", 0, 0, 1, 0.01),
      select("sfx-anodized-blendmode", "Blend Mode", "0", blend),
    ],
  ),
];
for (const definition of REFERENCE_STYLE_ADDITIONS) {
  for (const control of definition.controls) {
    if (control.key === "asciiShapeSet" || control.key === "asciiMixMode")
      control.when = { key: "asciiGlyphKind", equals: "shapes" };
    if (control.key === "asciiStudioChars")
      control.when = { key: "asciiStudioCharPreset", equals: "custom" };
    if (control.key === "asciiStudioCharPreset")
      control.when = { key: "asciiGlyphKind", equals: "chars" };
    if (control.key === "kcCustomChars")
      control.when = { key: "kcChars", equals: "custom" };
  }
}
const center = [
  range("centerX", "Centre X", 50),
  range("centerY", "Centre Y", 50),
];
for (const id of ["specimen", "forensics", "smudge"])
  REFERENCE_STYLE_ADDITIONS.push(
    observedStyle(
      id,
      "Experimental",
      "Source-relative regions and brush marks, editable on the canvas and through AI.",
      id === "specimen"
        ? [color("specimenInk", "Annotation ink", "#eae8d7")]
        : id === "smudge"
          ? [
              color("smudgeShadow", "Shadow ink", "#10212c"),
              color("smudgeHighlight", "Highlight ink", "#ead2a3"),
            ]
          : [],
    ),
  );
for (const id of [
  "disco",
  "waves",
  "glitch",
  "datamosh",
  "ukiyoe",
  "molten",
  "vitrine",
  "lightwind",
  "starburst",
  "warpbloom",
  "lofi",
  "beacon",
  "emboss",
  "lens",
  "glassorb",
  "liquidglass",
]) {
  const extra: Control[] = [];
  if (id === "disco" || id === "waves")
    extra.push(
      range(
        "fontSize",
        id === "waves" ? "Wave Scale" : "Font Size",
        id === "waves" ? 17 : 11,
        3,
        80,
      ),
    );
  if (["starburst", "warpbloom", "glassorb", "lens"].includes(id))
    extra.push(...center);
  if (["glitch", "datamosh"].includes(id))
    extra.push(
      range("variation", "Variation", 42, 0, 999),
      select("layout", "Layout", "horizontal", [
        "horizontal",
        "vertical",
        "scattered",
      ]),
    );
  if (id === "datamosh")
    extra.push(
      color("inkA", "Shadow ink", "#163239"),
      color("inkB", "Highlight ink", "#edb576"),
    );
  if (id === "ukiyoe")
    extra.push(
      select("ukPalette", "Palette", "blue", [
        "blue",
        "sunset",
        "sakura",
        "night",
      ]),
    );
  if (id === "molten")
    extra.push(
      select("moltenPalette", "Palette", "gold", [
        "gold",
        "copper",
        "mercury",
        "obsidian",
        "crimson",
        "custom",
      ]),
      color("moltenTint", "Custom metal", "#e5b451"),
    );
  if (id === "emboss") extra.push(color("embossTint", "Metal tint", "#c0c5cb"));
  if (id === "beacon")
    extra.push(range("beaconAngle", "Direction", 0, 0, 360), {
      key: "beaconAuto",
      label: "Auto direction",
      type: "toggle",
      default: false,
    });
  if (id === "liquidglass")
    extra.push(
      select("glassVariant", "Glass", "crossReeded", [
        "crossReeded",
        "hammered",
        "diamond",
        "hexagon",
        "ripple",
        "iceCrackle",
        "chevron",
        "seedy",
        "pixel",
        "jello",
      ]),
    );
  REFERENCE_STYLE_ADDITIONS.push(
    observedStyle(
      id,
      ["glitch", "datamosh"].includes(id)
        ? "Glitch & signal"
        : ["glassorb", "liquidglass", "vitrine", "lens"].includes(id)
          ? "Glass"
          : "Light & material",
      "An original source-conditioned optical or material treatment.",
      extra,
    ),
  );
}
for (const id of ["cross", "diamond", "lines", "diagonal"])
  REFERENCE_STYLE_ADDITIONS.push(
    style(
      id,
      id.charAt(0).toUpperCase() + id.slice(1),
      "Geometric",
      "A fixed geometric glyph ramp sampled from the original image.",
      [
        range("fontSize", "Font Size", 11, 3, 80),
        range("charOpacity", "Char Opacity", 100),
        range("coverage", "Coverage", 100),
        range("hideShadows", "Hide shadows", 8, 0, 60),
        color("background", "Paper", "#080808"),
        {
          key: "invertToggle",
          label: "Invert Mapping",
          type: "toggle",
          default: false,
        },
        {
          key: "dotGridToggle",
          label: "Dot Grid Overlay",
          type: "toggle",
          default: false,
        },
        {
          key: "randomCharsToggle",
          label: "Randomize Characters",
          type: "toggle",
          default: false,
        },
      ],
    ),
  );
for (const id of [
  "pinch",
  "spherize",
  "twirl",
  "ripple",
  "zigzag",
  "polar",
  "shear",
  "droste",
  "motionblur",
  "gaussianblur",
])
  REFERENCE_STYLE_ADDITIONS.push(
    observedStyle(
      id,
      ["motionblur", "gaussianblur"].includes(id) ? "Blur & focus" : "Distort",
      "A source-preserving spatial image operation.",
      [
        ...([
          "pinch",
          "spherize",
          "twirl",
          "ripple",
          "zigzag",
          "polar",
          "droste",
        ].includes(id)
          ? center
          : []),
        {
          key: "invertToggle",
          label: "Invert Mapping",
          type: "toggle",
          default: false,
        },
      ],
    ),
  );
for (const [id, category] of [
  ["pixelsort", "Glitch & signal"],
  ["oilpaint", "Material & texture"],
  ["lowpoly", "Geometric"],
  ["comic", "Print & paper"],
  ["sketch", "Print & paper"],
  ["watercolor", "Material & texture"],
  ["chrome", "Material & texture"],
  ["hexmosaic", "Pixel & blocks"],
  ["stainedglass", "Glass"],
  ["anaglyph", "Light & color"],
  ["thinfilm", "Material & texture"],
])
  REFERENCE_STYLE_ADDITIONS.push(
    observedStyle(
      id,
      category,
      "An independently implemented treatment of the retained source image.",
      [
        {
          key: "invertToggle",
          label: "Invert Mapping",
          type: "toggle",
          default: false,
        },
      ],
    ),
  );
for (const id of [
  "truchet",
  "isoextrude",
  "flowfield",
  "warhol",
  "shatter",
  "lattice",
  "topography",
  "prism",
  "marble",
  "dreamdust",
  "forms",
  "schematic",
  "crystallize",
  "mezzotint",
  "pointillize",
]) {
  const extras: Control[] = [
    {
      key: "invertToggle",
      label: "Invert Mapping",
      type: "toggle",
      default: false,
    },
  ];
  if (["shatter"].includes(id)) extras.push(...center);
  if (id === "forms")
    extras.push(
      range("fontSize", "Form Spacing", 17, 3, 80),
      select("formType", "Form", "flower", [
        "flower",
        "star",
        "ring",
        "circle",
        "square",
        "cross",
        "wave",
      ]),
      range("formSeed", "Variation", 42, 0, 999),
    );
  if (id === "schematic")
    extras.push(
      range("fontSize", "Cell Size", 14, 3, 80),
      select("schematicPalette", "Palette", "blueprint", [
        "blueprint",
        "amber",
        "phosphor",
        "magenta",
        "white",
        "custom",
      ]),
      color("schematicInk", "Dot colour", "#86c9ff"),
    );
  if (id === "topography")
    extras.push(color("topographyInk", "Custom ink", "#ddc679"));
  REFERENCE_STYLE_ADDITIONS.push(
    observedStyle(
      id,
      ["pointillize", "mezzotint"].includes(id)
        ? "Print & paper"
        : id === "crystallize"
          ? "Material & texture"
          : "Geometric",
      "A source-driven geometric, particle or screened treatment.",
      extras,
    ),
  );
}
