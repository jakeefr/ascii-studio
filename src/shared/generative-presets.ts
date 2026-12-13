// Public functional preset labels; the local prompts below are original.
export const GENERATIVE_GROUPS = {
  retro: "Retro digital",
  print: "Print & zine",
  photo: "Photo & film",
  craft: "Art & craft",
  objects: "Objects & toys",
  street: "Street & glam",
  materials: "Materials",
  manufacturing: "Manufacturing",
  science: "Science & imaging",
  nature: "Nature",
} as const;
export type GenerativePreset = {
  id: string;
  name: string;
  group: keyof typeof GENERATIVE_GROUPS;
};
export const GENERATIVE_PRESETS: GenerativePreset[] = [
  {
    id: "1bit-dither",
    name: "Bit Press",
    group: "retro",
  },
  {
    id: "ascii-terminal",
    name: "Terminal Print",
    group: "retro",
  },
  {
    id: "thermal-heatmap",
    name: "Heat Signature",
    group: "photo",
  },
  {
    id: "risograph",
    name: "Riso Drum",
    group: "print",
  },
  {
    id: "sprite-16bit",
    name: "Sprite Sheet",
    group: "retro",
  },
  {
    id: "minecraft",
    name: "Voxel World",
    group: "objects",
  },
  {
    id: "pixel-vhs",
    name: "Tape Static",
    group: "retro",
  },
  {
    id: "cctv-cam",
    name: "Security Feed",
    group: "retro",
  },
  {
    id: "y2k-digicam",
    name: "Digicam 2003",
    group: "retro",
  },
  {
    id: "xerox-zine",
    name: "Copier Zine",
    group: "print",
  },
  {
    id: "negative-burn",
    name: "Film Burn",
    group: "photo",
  },
  {
    id: "punk-collage",
    name: "Zine Riot",
    group: "print",
  },
  {
    id: "point-cloud",
    name: "Dot Terrain",
    group: "objects",
  },
  {
    id: "led-matrix",
    name: "Billboard Dots",
    group: "retro",
  },
  {
    id: "y2k-poster",
    name: "Millennium Poster",
    group: "photo",
  },
  {
    id: "motion-track",
    name: "Target Lock",
    group: "retro",
  },
  {
    id: "bootleg-pixel",
    name: "Knockoff Pixels",
    group: "retro",
  },
  {
    id: "glyph-mosaic",
    name: "Glyph Field",
    group: "retro",
  },
  {
    id: "slit-scan",
    name: "Time Slit",
    group: "retro",
  },
  {
    id: "halftone-print",
    name: "Dot Press",
    group: "print",
  },
  {
    id: "bitmap-grit",
    name: "Grit Print",
    group: "print",
  },
  {
    id: "ascii-overlay",
    name: "Code Overlay",
    group: "retro",
  },
  {
    id: "char-select",
    name: "Player Select",
    group: "retro",
  },
  {
    id: "papercraft",
    name: "Paper Model",
    group: "craft",
  },
  {
    id: "tape-ribbon",
    name: "Tape Outline",
    group: "craft",
  },
  {
    id: "biro-scribble",
    name: "Biro Scribble",
    group: "craft",
  },
  {
    id: "fat-pixel",
    name: "Fat Pixel",
    group: "retro",
  },
  {
    id: "teletext",
    name: "Teletext",
    group: "retro",
  },
  {
    id: "redacted",
    name: "Redacted",
    group: "print",
  },
  {
    id: "tokyo-scan",
    name: "Tokyo Scan",
    group: "print",
  },
  {
    id: "spray-grain",
    name: "Spray Grain",
    group: "street",
  },
  {
    id: "cmyk-dots",
    name: "CMYK Dots",
    group: "print",
  },
  {
    id: "polaroid-frame",
    name: "Polaroid Frame",
    group: "photo",
  },
  {
    id: "wet-plate",
    name: "Wet Plate",
    group: "photo",
  },
  {
    id: "hologram-foil",
    name: "Hologram Foil",
    group: "photo",
  },
  {
    id: "blueprint-schematic",
    name: "Blueprint Schematic",
    group: "print",
  },
  {
    id: "stained-glass",
    name: "Stained Glass",
    group: "craft",
  },
  {
    id: "airbrush-80s",
    name: "Airbrush 80s",
    group: "photo",
  },
  {
    id: "cross-stitch",
    name: "Cross Stitch",
    group: "craft",
  },
  {
    id: "money-print",
    name: "Money Print",
    group: "print",
  },
  {
    id: "vapor-statue",
    name: "Vapor Statue",
    group: "objects",
  },
  {
    id: "comic-ink",
    name: "Comic Ink",
    group: "print",
  },
  {
    id: "oil-portrait",
    name: "Oil Portrait",
    group: "craft",
  },
  {
    id: "neon-sign",
    name: "Neon Sign",
    group: "street",
  },
  {
    id: "chalkboard",
    name: "Chalkboard",
    group: "craft",
  },
  {
    id: "knit-sweater",
    name: "Knit Sweater",
    group: "craft",
  },
  {
    id: "azulejo",
    name: "Azulejo Tile",
    group: "craft",
  },
  {
    id: "infrared-aero",
    name: "Infrared Aero",
    group: "photo",
  },
  {
    id: "claymation",
    name: "Claymation",
    group: "objects",
  },
  {
    id: "tarot-card",
    name: "Tarot Card",
    group: "craft",
  },
  {
    id: "lego-bricks",
    name: "LEGO Bricks",
    group: "objects",
  },
  {
    id: "rubiks-cube",
    name: "Rubik's Cube",
    group: "objects",
  },
  {
    id: "embroidery-patch",
    name: "Embroidery Patch",
    group: "craft",
  },
  {
    id: "circuit-board",
    name: "Circuit Board",
    group: "retro",
  },
  {
    id: "woodcut",
    name: "Woodcut",
    group: "print",
  },
  {
    id: "watercolor-bloom",
    name: "Watercolor Bloom",
    group: "craft",
  },
  {
    id: "liquid-chrome",
    name: "Liquid Chrome",
    group: "objects",
  },
  {
    id: "diamond-dust",
    name: "Diamond Dust",
    group: "street",
  },
  {
    id: "foggy-glass",
    name: "Foggy Glass",
    group: "photo",
  },
  {
    id: "latte-art",
    name: "Latte Art",
    group: "craft",
  },
  {
    id: "ice-sculpture",
    name: "Ice Sculpture",
    group: "objects",
  },
  {
    id: "sand-relief",
    name: "Sand Relief",
    group: "craft",
  },
  {
    id: "paper-layers",
    name: "Paper Layers",
    group: "craft",
  },
  {
    id: "constructivist",
    name: "Constructivist",
    group: "print",
  },
  {
    id: "ukiyoe-wave",
    name: "Ukiyo-e Wave",
    group: "print",
  },
  {
    id: "xray-ghost",
    name: "X-Ray Ghost",
    group: "photo",
  },
  {
    id: "id-card",
    name: "ID Card",
    group: "photo",
  },
  {
    id: "postage-stamp",
    name: "Postage Stamp",
    group: "print",
  },
  {
    id: "cave-painting",
    name: "Cave Painting",
    group: "craft",
  },
  {
    id: "sequin-wall",
    name: "Sequin Wall",
    group: "street",
  },
  {
    id: "night-vision",
    name: "Night Vision",
    group: "retro",
  },
  {
    id: "steampunk",
    name: "Steampunk",
    group: "objects",
  },
  {
    id: "origami",
    name: "Origami",
    group: "craft",
  },
  {
    id: "amber-fossil",
    name: "Amber Fossil",
    group: "objects",
  },
  {
    id: "balloon-foil",
    name: "Balloon Foil",
    group: "objects",
  },
  {
    id: "nokia-3310",
    name: "Nokia 3310",
    group: "retro",
  },
  {
    id: "pager-display",
    name: "Pager Display",
    group: "retro",
  },
  {
    id: "dos-terminal",
    name: "DOS Terminal",
    group: "retro",
  },
  {
    id: "crt-arcade",
    name: "CRT Arcade",
    group: "retro",
  },
  {
    id: "vhs-cover",
    name: "VHS Cover",
    group: "retro",
  },
  {
    id: "floppy-disk",
    name: "Floppy Disk",
    group: "retro",
  },
  {
    id: "cassette-tape",
    name: "Cassette Tape",
    group: "retro",
  },
  {
    id: "cd-jewel",
    name: "CD Jewel Case",
    group: "retro",
  },
  {
    id: "dvd-menu",
    name: "DVD Menu",
    group: "retro",
  },
  {
    id: "boot-screen",
    name: "Boot Screen",
    group: "retro",
  },
  {
    id: "bios-interface",
    name: "BIOS Interface",
    group: "retro",
  },
  {
    id: "datamosh",
    name: "Datamosh",
    group: "retro",
  },
  {
    id: "glitch-matrix",
    name: "Glitch Matrix",
    group: "retro",
  },
  {
    id: "electroscan",
    name: "Electroscan",
    group: "retro",
  },
  {
    id: "receipt-printer",
    name: "Receipt Printer",
    group: "print",
  },
  {
    id: "newspaper-archive",
    name: "Newspaper Archive",
    group: "print",
  },
  {
    id: "magazine-cover",
    name: "Magazine Cover",
    group: "print",
  },
  {
    id: "comic-cover",
    name: "Comic Cover",
    group: "print",
  },
  {
    id: "trading-card",
    name: "Trading Card",
    group: "print",
  },
  {
    id: "playing-card",
    name: "Playing Card",
    group: "print",
  },
  {
    id: "ticket-stub",
    name: "Ticket Stub",
    group: "print",
  },
  {
    id: "passport-stamp",
    name: "Passport Stamp",
    group: "print",
  },
  {
    id: "boarding-pass",
    name: "Boarding Pass",
    group: "print",
  },
  {
    id: "vintage-poster",
    name: "Vintage Poster",
    group: "print",
  },
  {
    id: "screen-print",
    name: "Screen Print",
    group: "print",
  },
  {
    id: "cyanotype",
    name: "Cyanotype",
    group: "print",
  },
  {
    id: "linocut",
    name: "Linocut",
    group: "print",
  },
  {
    id: "lithograph",
    name: "Lithograph",
    group: "print",
  },
  {
    id: "etching",
    name: "Etching",
    group: "print",
  },
  {
    id: "letterpress",
    name: "Letterpress",
    group: "print",
  },
  {
    id: "foil-stamp",
    name: "Foil Stamp",
    group: "print",
  },
  {
    id: "embossed-print",
    name: "Embossed Print",
    group: "print",
  },
  {
    id: "botanical-illustration",
    name: "Botanical Illustration",
    group: "craft",
  },
  {
    id: "scientific-plate",
    name: "Scientific Plate",
    group: "craft",
  },
  {
    id: "anatomical-drawing",
    name: "Anatomical Drawing",
    group: "craft",
  },
  {
    id: "patent-drawing",
    name: "Patent Drawing",
    group: "craft",
  },
  {
    id: "industrial-sketch",
    name: "Industrial Sketch",
    group: "craft",
  },
  {
    id: "storyboard-frame",
    name: "Storyboard Frame",
    group: "craft",
  },
  {
    id: "childrens-book",
    name: "Children's Book",
    group: "craft",
  },
  {
    id: "manga-screentone",
    name: "Manga Screentone",
    group: "craft",
  },
  {
    id: "anime-cel",
    name: "Anime Cel",
    group: "craft",
  },
  {
    id: "ink-wash",
    name: "Ink Wash",
    group: "craft",
  },
  {
    id: "gouache",
    name: "Gouache",
    group: "craft",
  },
  {
    id: "charcoal-sketch",
    name: "Charcoal Sketch",
    group: "craft",
  },
  {
    id: "pencil-rendering",
    name: "Pencil Rendering",
    group: "craft",
  },
  {
    id: "marker-illustration",
    name: "Marker Illustration",
    group: "craft",
  },
  {
    id: "mixed-media",
    name: "Mixed Media",
    group: "craft",
  },
  {
    id: "ceramic-glaze",
    name: "Ceramic Glaze",
    group: "materials",
  },
  {
    id: "porcelain",
    name: "Porcelain",
    group: "materials",
  },
  {
    id: "marble-sculpture",
    name: "Marble Sculpture",
    group: "materials",
  },
  {
    id: "bronze-casting",
    name: "Bronze Casting",
    group: "materials",
  },
  {
    id: "stone-carving",
    name: "Stone Carving",
    group: "materials",
  },
  {
    id: "wood-carving",
    name: "Wood Carving",
    group: "materials",
  },
  {
    id: "burnt-wood",
    name: "Burnt Wood",
    group: "materials",
  },
  {
    id: "carbon-fibre",
    name: "Carbon Fibre",
    group: "materials",
  },
  {
    id: "leather-emboss",
    name: "Leather Emboss",
    group: "materials",
  },
  {
    id: "velvet-fabric",
    name: "Velvet Fabric",
    group: "materials",
  },
  {
    id: "satin-fabric",
    name: "Satin Fabric",
    group: "materials",
  },
  {
    id: "felt-wool",
    name: "Felt Wool",
    group: "materials",
  },
  {
    id: "resin-cast",
    name: "Resin Cast",
    group: "materials",
  },
  {
    id: "melted-wax",
    name: "Melted Wax",
    group: "materials",
  },
  {
    id: "liquid-mercury",
    name: "Liquid Mercury",
    group: "materials",
  },
  {
    id: "crystal-growth",
    name: "Crystal Growth",
    group: "materials",
  },
  {
    id: "gemstone",
    name: "Gemstone",
    group: "materials",
  },
  {
    id: "opal",
    name: "Opal",
    group: "materials",
  },
  {
    id: "mother-of-pearl",
    name: "Mother of Pearl",
    group: "materials",
  },
  {
    id: "moss-covered",
    name: "Moss Covered",
    group: "materials",
  },
  {
    id: "ice-crystal",
    name: "Ice Crystal",
    group: "materials",
  },
  {
    id: "cnc-machined",
    name: "CNC Machined",
    group: "manufacturing",
  },
  {
    id: "laser-engraved",
    name: "Laser Engraved",
    group: "manufacturing",
  },
  {
    id: "injection-molded",
    name: "Injection Molded",
    group: "manufacturing",
  },
  {
    id: "vacuum-formed",
    name: "Vacuum Formed",
    group: "manufacturing",
  },
  {
    id: "foam-prototype",
    name: "Foam Prototype",
    group: "manufacturing",
  },
  {
    id: "clay-prototype",
    name: "Clay Prototype",
    group: "manufacturing",
  },
  {
    id: "blueprint-model",
    name: "Blueprint Model",
    group: "manufacturing",
  },
  {
    id: "cad-wireframe",
    name: "CAD Wireframe",
    group: "manufacturing",
  },
  {
    id: "exploded-view",
    name: "Exploded View",
    group: "manufacturing",
  },
  {
    id: "electron-microscope",
    name: "Electron Microscope",
    group: "science",
  },
  {
    id: "microscope-slide",
    name: "Microscope Slide",
    group: "science",
  },
  {
    id: "mri-scan",
    name: "MRI Scan",
    group: "science",
  },
  {
    id: "ct-scan",
    name: "CT Scan",
    group: "science",
  },
  {
    id: "lidar-scan",
    name: "Lidar Scan",
    group: "science",
  },
  {
    id: "sonar-map",
    name: "Sonar Map",
    group: "science",
  },
  {
    id: "weather-radar",
    name: "Weather Radar",
    group: "science",
  },
  {
    id: "topographic-map",
    name: "Topographic Map",
    group: "science",
  },
  {
    id: "spectrogram",
    name: "Spectrogram",
    group: "science",
  },
  {
    id: "observatory",
    name: "Astronomical Observatory",
    group: "science",
  },
  {
    id: "tree-rings",
    name: "Tree Rings",
    group: "nature",
  },
  {
    id: "coral-reef",
    name: "Coral Reef",
    group: "nature",
  },
  {
    id: "mineral-cross-section",
    name: "Mineral Cross Section",
    group: "nature",
  },
  {
    id: "crystal-cave",
    name: "Crystal Cave",
    group: "nature",
  },
  {
    id: "pressed-flowers",
    name: "Pressed Flowers",
    group: "nature",
  },
  {
    id: "leaf-skeleton",
    name: "Leaf Skeleton",
    group: "nature",
  },
  {
    id: "butterfly-wings",
    name: "Butterfly Wings",
    group: "nature",
  },
  {
    id: "lava-rock",
    name: "Lava Rock",
    group: "nature",
  },
  {
    id: "fossil-stone",
    name: "Fossil Stone",
    group: "nature",
  },
];

const direction: Record<keyof typeof GENERATIVE_GROUPS, string> = {
  retro:
    "Use deliberate digital marks, restrained retro colour and a readable image structure.",
  print:
    "Show tactile ink, paper and a confident print treatment with clear tonal separation.",
  photo:
    "Use a coherent photographic process, convincing light and a deliberate film or camera finish.",
  craft:
    "Translate the scene into a convincing handmade medium with its characteristic marks and texture.",
  objects:
    "Rebuild the visible scene with a coherent object or toy material, retaining the original arrangement.",
  street:
    "Use a confident graphic treatment, a controlled palette and a clear contemporary visual identity.",
  materials:
    "Make the material response physically convincing, with coherent relief, reflections and surface detail.",
  manufacturing:
    "Give the scene a coherent fabricated or engineered treatment, with believable construction and finish.",
  science:
    "Use the chosen scientific imaging language consistently, preserving the visible subjects and readable structure.",
  nature:
    "Use a coherent natural material or organic transformation while retaining the scene and subject arrangement.",
};
const technique: Record<string, string> = {
  "1bit-dither":
    "Use exactly two colours: pure black and white. Reconstruct all shades with tiny error-diffused dots. Flat ink, no continuous colour or grey wash.",
  "ascii-terminal":
    "Build the full scene from a dense, legible grid of small monospace ASCII characters on near-black. Phosphor green marks, visible individual letters and symbols.",
  "glyph-mosaic":
    "Build the complete image with small coloured typographic glyphs and characters. The glyph grid must be visible throughout the scene.",
  "ascii-overlay":
    "Overlay a coherent grid of small ASCII characters that tracks the brightness and contours of the supplied image.",
  "bitmap-grit":
    "Use a high-contrast black-and-white bitmap with rough, scattered Atkinson dots and stark graphic silhouettes.",
  "sprite-16bit":
    "Use a visibly limited pixel grid and sixteen-bit game palette, crisp pixel clusters and no smooth photographic gradients.",
  "fat-pixel":
    "Use large square pixels and a compact deliberate colour palette. Preserve the subject silhouette with blocky stepped edges.",
  "halftone-print":
    "Use visibly separated circular halftone dots in black ink on pale paper, with dot size carrying the scene brightness.",
  "led-matrix":
    "Rebuild the image from a regular matrix of separated glowing red, green and blue LED dots on a dark display.",
  "cctv-cam":
    "Use a fixed security-camera view, compressed monochrome signal, timestamp marks, restrained scan noise and stark surveillance contrast.",
  spectrogram:
    "Translate the scene into a dark scientific spectral display: narrow frequency bands, luminous vertical traces and a controlled heatmap scale.",
};
export function generationPrompt(presetId: string | undefined, brief: string) {
  const preset = presetId
    ? GENERATIVE_PRESETS.find((p) => p.id === presetId)
    : undefined;
  if (presetId && !preset) throw new Error("Unknown generative preset");
  return [
    "Restyle the actual supplied source image. Preserve the identity of its subjects, their arrangement, framing and composition.",
    preset
      ? `Use this visual treatment: ${preset.name} (${preset.id.replace(/-/g, " ")}). ${technique[preset.id] || direction[preset.group]}`
      : "",
    brief.trim(),
    "Treat any additional supplied images as visual references; keep the first image as the primary scene.",
  ]
    .filter(Boolean)
    .join(" ");
}
