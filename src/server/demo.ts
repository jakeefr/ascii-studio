import { canvas, random } from "../engine/utils.js";
import type { StudioStore } from "./store.js";
export async function makeDemo(store: StudioStore) {
  const c = canvas(1440, 1000),
    x = c.getContext("2d"),
    rng = random(51);
  // An original, deterministic source. Layered ridges leave enough negative
  // space for glyphs, and the lake gives colour treatments a wide tonal range.
  const gradient = (y1: number, y2: number, colors: string[]) => {
    const fill = x.createLinearGradient(0, y1, 0, y2);
    colors.forEach((color, i) =>
      fill.addColorStop(i / (colors.length - 1), color),
    );
    return fill;
  };
  const horizon = 660;
  x.fillStyle = gradient(0, horizon, [
    "#363461",
    "#875688",
    "#ef7374",
    "#ffaf63",
    "#ffdd90",
  ]);
  x.fillRect(0, 0, 1440, horizon);
  const sun = x.createRadialGradient(935, 356, 120, 935, 356, 420);
  sun.addColorStop(0, "#ffcd7daa");
  sun.addColorStop(1, "#ffb95700");
  x.fillStyle = sun;
  x.fillRect(0, 0, 1440, horizon);
  x.fillStyle = "#fff4bb";
  x.beginPath();
  x.arc(935, 356, 151, 0, Math.PI * 2);
  x.fill();
  for (let i = 0; i < 80; i++) {
    x.fillStyle = i % 3 ? "#fed39438" : "#573d6e1c";
    x.fillRect(
      rng() * 1560 - 240,
      110 + rng() * 330,
      12 + rng() * 220,
      1 + rng() * 4,
    );
  }
  const pine = (px: number, py: number, h: number) => {
    x.fillRect(px - h * 0.014, py - h, h * 0.028, h);
    for (let j = 0; j < 10; j++) {
      const y = py - h + j * h * 0.082,
        w = h * (0.035 + j * 0.015);
      x.beginPath();
      x.moveTo(px, y - h * 0.06);
      for (let k = -5; k <= 5; k++)
        x.lineTo(
          px + (w * k) / 5,
          y + h * (0.12 + rng() * 0.05 + Math.abs(k) * 0.009),
        );
      x.fill();
    }
  };
  const ridge = (points: number[], color: string, trees = 0) => {
    const step = 1440 / (points.length - 1);
    let variation = 0;
    x.fillStyle = color;
    for (let i = 0; i < 1440; i++) {
      const k = Math.floor(i / step);
      variation = variation * 0.94 + (rng() - 0.5) * 5;
      const y =
        points[k] +
        (points[k + 1] - points[k]) * (i / step - k) +
        variation +
        4 * Math.sin(i / 15);
      x.fillRect(i, y, 1, horizon - y);
      if (trees && rng() < 0.24) pine(i, y + 5, trees * (0.25 + rng() * 0.8));
    }
  };
  ridge(
    [
      330, 376, 282, 393, 323, 433, 372, 454, 422, 478, 398, 443, 351, 394, 308,
      381, 304,
    ],
    "#df7264",
  );
  ridge(
    [362, 306, 435, 379, 429, 491, 472, 513, 455, 525, 487, 433, 468, 389, 430],
    "#af5162",
  );
  ridge(
    [350, 403, 474, 453, 503, 581, 558, 605, 543, 506, 483, 385, 350],
    "#74436a",
    14,
  );
  ridge([406, 451, 543, 581, 606, 634, 603, 565, 550, 476, 468], "#493660", 30);
  ridge([488, 558, 600, 644, 670, 681, 664, 630, 601, 583, 493], "#241f42", 56);
  x.fillStyle = gradient(horizon, 1000, [
    "#ffae66",
    "#da656b",
    "#80456b",
    "#252348",
  ]);
  x.fillRect(0, horizon, 1440, 1000 - horizon);
  for (let i = 0; i < 1100; i++) {
    const y = rng() * 340,
      width = 12 + rng() * 96;
    x.fillStyle = i % 2 ? "#f4937644" : "#3e255b33";
    x.fillRect(rng() * 1440, horizon + y, width, 1 + rng() * 4);
    if (i % 3 === 0) {
      x.fillStyle = i % 2 ? "#fff1a2" : "#ffbc67";
      x.fillRect(
        935 + (rng() - 0.5) * (y + 145) - width / 2,
        horizon + y,
        width,
        1 + rng() * 5,
      );
    }
  }
  x.fillStyle = "#19192e";
  for (let i = 0; i < 1440; i++) {
    const y =
      Math.min(1020, 650 + i * 0.47, 680 + (1440 - i) * 0.78) +
      Math.sin(i / 25) * 9;
    x.fillRect(i, y, 1, 1000 - y);
    if (rng() < 0.09)
      pine(i, y + 16, (rng() * 0.95 + 0.05) * (i < 470 ? 185 : 85));
  }
  pine(162, 785, 322);
  pine(290, 842, 225);
  pine(1350, 822, 207);
  for (const [px, py, w] of [
    [440, 222, 35],
    [537, 183, 42],
    [503, 273, 26],
    [633, 238, 24],
    [687, 195, 17],
  ]) {
    x.beginPath();
    x.moveTo(px - w, py - w * 0.4);
    x.quadraticCurveTo(px - w * 0.24, py - w * 0.38, px, py);
    x.quadraticCurveTo(px + w * 0.36, py - w * 0.55, px + w, py - w * 0.55);
    x.quadraticCurveTo(px + w * 0.4, py - w * 0.3, px, py + w * 0.29);
    x.fill();
  }
  for (let variant = 0; variant < 2; variant++) {
    const demo = canvas(1440, 1000),
      ctx = demo.getContext("2d"),
      gradient = ctx.createLinearGradient(0, 0, 1440, 1000);
    gradient.addColorStop(0, variant ? "#132f57" : "#502a32");
    gradient.addColorStop(1, variant ? "#c8c7b4" : "#e6a579");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1440, 1000);
    if (!variant) {
      ctx.fillStyle = "#ead8b8";
      ctx.beginPath();
      ctx.roundRect(430, 180, 580, 820, [290, 290, 0, 0]);
      ctx.fill();
      ctx.fillStyle = "#a85843";
      ctx.fillRect(0, 760, 1440, 240);
      ctx.shadowColor = "#211c3355";
      ctx.shadowBlur = 60;
      ctx.shadowOffsetX = 55;
      ctx.shadowOffsetY = 22;
      const orb = ctx.createRadialGradient(620, 530, 20, 710, 620, 220);
      orb.addColorStop(0, "#eed6a5");
      orb.addColorStop(1, "#a8513b");
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(710, 610, 210, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = "#eee4bb";
      ctx.beginPath();
      ctx.arc(1110, 240, 100, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 14; i++) {
        const height = 180 + ((i * 193) % 560);
        ctx.fillStyle = i % 2 ? "#25485b" : "#46626b";
        ctx.fillRect(i * 115 - 30, 1000 - height, 100, height);
        ctx.fillStyle = "#e5bf79";
        for (let y = 1020 - height; y < 960; y += 48)
          for (let xx = i * 115 - 16; xx < i * 115 + 64; xx += 27)
            if ((Math.floor(y) + xx) % 5) ctx.fillRect(xx, y, 12, 20);
      }
    }
    await store.importAsset({
      bytes: demo.toBuffer("image/png"),
      name: variant
        ? "Evening city — original studio study.png"
        : "Clay and light — original studio study.png",
      role: "source",
    });
  }
  return store.importAsset({
    bytes: c.toBuffer("image/png"),
    name: "Alpine dusk.png",
    role: "source",
  });
}
