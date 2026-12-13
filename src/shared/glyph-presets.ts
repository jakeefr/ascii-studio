// Original glyph ramps; the public preset names are functional UI labels.
export const GLYPH_PRESETS: Record<string, string> = {
  standard: " .:-=+*#%@",
  classic: " .,:;ox%#@",
  ink: " .·:;i1tfLCG08@",
  minimal: " .+O#",
  forensic: " .:x+=#08",
  blocks: " ░▒▓█",
  bars: " ▁▂▃▄▅▆▇█",
  quadrants: " ▖▗▘▝▚▞▙▟█",
  braille: " ⠁⠃⠇⡇⣇⣧⣷⣿",
  numeric: "0123456789",
  binary: "01",
  hacker: " .01/\\[]{}<>#",
  alpha: " abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ",
  dots: " ·∙•●",
  geometric: " ·▫▪○◉◆■",
  math: " .−+×÷=≠≈∑∞",
  katakana: " ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉ",
};
export const GLYPH_STYLE_IDS = [
  "characters",
  "mixed",
  "block",
  "dots",
  "braille",
];
export const LEGACY_GLYPH_KEYS: Record<string, string> = {
  cell: "fontSize",
  opacity: "charOpacity",
  shadow: "hideShadows",
  invert: "invertToggle",
  chars: "customChars",
};
