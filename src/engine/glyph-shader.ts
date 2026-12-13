// The first pass chooses a glyph per cell. The second composites coverage
// from the native font atlas in row order, including adjacent overhangs.
export const glyphShader = /* wgsl */ `
struct Settings {
  width: f32, height: f32, cols: f32, rows: f32,
  cw: f32, ch: f32, count: f32, tile: f32,
  opacity: f32, shadow: f32, invert: f32, mono: f32,
  ink: vec4f, paper: vec4f,
  pattern: f32, density: f32, strength: f32, phase: f32,
  brightness: f32, margin: f32, original: f32, studio: f32,
  paletteSize: f32, pad1: f32, pad2: f32, pad3: f32,
  palette: array<vec4f,4>,
}
struct Cell { rgba: u32, glyph: u32 }
@group(0) @binding(0) var<uniform> s: Settings;
@group(0) @binding(1) var<storage, read> source: array<u32>;
@group(0) @binding(2) var<storage, read> columns: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> cells: array<Cell>;
@group(0) @binding(4) var<storage, read> atlas: array<u32>;
@group(0) @binding(5) var<storage, read_write> pixels: array<u32>;

@group(0) @binding(6) var<storage, read> choices: array<vec2f>;

const tau = 6.28318530718;
// Keep the light fields in sync with glyph-motion.ts. The column seed is
// computed once on the host to avoid vendor-dependent random sequences.
fn field(u: f32, v: f32, seed: f32) -> f32 {
  let x = (u - 0.5) * s.width / s.height;
  let y = v - 0.5;
  let angle = s.phase * tau;
  switch u32(s.pattern) {
    case 1u: {
      let a = x * s.density;
      let center = 0.19 * sin(a + angle) + 0.1 * cos(1.7 * a - angle);
      let spread = 0.11 + 0.055 * sin(a * 2 - angle);
      let d = (y - center) / spread;
      return exp(-d * d * 0.5) * (0.77 + 0.23 * cos(a * 6 + angle + d));
    }
    case 2u: {
      return 0.5 + 0.5 * sin(tau * s.density * (y + 0.12 * sin(4 * x - angle)) - angle);
    }
    case 3u: {
      return 0.5 + 0.5 * cos(tau * length(vec2f(x,y)) * s.density - angle);
    }
    case 4u: {
      let trail = fract(seed + s.phase * (1 + floor(seed * 3)) - v * s.density / 4);
      return exp(-trail * 5) * (1 - exp(-trail * 90));
    }
    default: { return 1; }
  }
}

@compute @workgroup_size(8,8)
fn choose(@builtin(global_invocation_id) pos: vec3u) {
  if (pos.x >= u32(s.cols) || pos.y >= u32(s.rows)) {return;}
  let col = columns[pos.x];
  let cy = (f32(pos.y) + 0.5) * s.ch;
  let light = field((f32(pos.x) + 0.5) * s.cw / s.width, cy / s.height, col.w);
  let sy = clamp(select(0.0,0.5,s.studio > 0) + cy + (light - 0.5) * s.strength * 0.09 * s.height, 0, s.height-1);
  let sample = unpack4x8unorm(source[u32(sy) * u32(s.width) + min(u32(col.x),u32(s.width)-1)]);
  let rgb = round(clamp(sample.rgb * s.brightness,vec3f(0),vec3f(1)) * 255) / 255;
  let tone = dot(rgb, vec3f(0.2126,0.7152,0.0722));
  let value = clamp(select(tone, 1 - tone, s.invert > 0) + (light - 0.56) * s.strength, 0, 1);
  let at = pos.y*u32(s.cols)+pos.x;
  if (s.studio > 0) {
    let chance = choices[at];
    var color = rgb;
    if(s.paletteSize < 0) {
      let point = vec2u(min(floor(chance * vec2f(s.width,s.height) + 0.5),vec2f(s.width-1,s.height-1)));
      color = unpack4x8unorm(source[point.y*u32(s.width)+point.x]).rgb;
      color = round(min(color*s.brightness,vec3f(1))*255)/255;
    } else if(s.paletteSize > 0) {
      let k = min(u32(s.paletteSize)-1,u32((value*0.6 + chance.x*0.4)*s.paletteSize));
      color = s.palette[k].rgb;
    }
    let alpha = sample.a * s.opacity * (1 - s.strength * (1 - light));
    let index = u32((1-value) * (s.count - 0.001));
    cells[at] = Cell(pack4x8unorm(vec4f(color,alpha)), index*4 + u32(col.z));
    return;
  }
  let index = u32(value * (s.count - 0.001));
  let alpha = select(sample.a * s.opacity * (1 - s.strength * (1 - light)), 0.0, value < s.shadow || sample.a < 16.0/255.0);
  let ink = select(rgb, s.ink.rgb, s.mono > 0);
  cells[at] = Cell(pack4x8unorm(vec4f(ink,alpha)),index*4 + u32(col.z));
}

@compute @workgroup_size(8,8)
fn paint(@builtin(global_invocation_id) pos: vec3u) {
  if (pos.x >= u32(s.width) || pos.y >= u32(s.height)) {return;}
  let at = pos.y * u32(s.width) + pos.x;
  let paper = select(s.paper,unpack4x8unorm(source[at]),s.original > 0);
  var dst = vec4f(paper.rgb * paper.a,paper.a);
  let column = i32(f32(pos.x) / s.cw);
  let row = i32(f32(pos.y) / s.ch);
  let tile = u32(s.tile);
  for(var r = max(0,row-1); r <= min(i32(s.rows)-1,row+1); r++) {
    let dy = i32(pos.y) - r*i32(s.ch) + i32(s.margin);
    if (dy < 0 || dy >= i32(tile)) { continue; }
    for(var c = max(0,column-1); c <= min(i32(s.cols)-1,column+1); c++) {
      let dx = i32(pos.x) - i32(columns[c].y) + i32(s.margin);
      if (dx < 0 || dx >= i32(tile)) {continue;}
      let cell = cells[r*i32(s.cols)+c];
      let coverage = f32(atlas[(cell.glyph*tile + u32(dy))*tile + u32(dx)] >> 24u) / 255;
      let ink = unpack4x8unorm(cell.rgba);
      let a = round(coverage * ink.a * 255) / 255;
      if (a > 0) {
        dst = vec4f(ink.rgb,1) * a + dst * (1-a);
      }
    }
  }
  pixels[at] = pack4x8unorm(vec4f(dst.rgb / max(dst.a,1.0/255.0),dst.a));
}
`;
