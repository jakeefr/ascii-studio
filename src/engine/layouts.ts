import type { Canvas } from "@napi-rs/canvas";
import { layoutById } from "../shared/layouts.js";
import { canvas, hex } from "./utils.js";

/** Original compositions using the current rendered artwork, never reference-site media. */
export function renderLayout(
  input: Canvas,
  id: string,
  options: { width?: number; scale?: number; title?: string } = {},
) {
  const layout = layoutById(id),
    width = Math.round(options.width ?? layout.width * (options.scale ?? 1)),
    height = Math.round((width * layout.height) / layout.width);
  if (width < 16 || width > 4800 || height > 4800 || width * height > 24e6)
    throw new Error("Layout dimensions exceed the local still-image budget");
  const c = canvas(width, height),
    x = c.getContext("2d"),
    H = (1000 * layout.height) / layout.width;
  x.scale(width / 1000, width / 1000);
  const title = (options.title || "A different way of seeing.").slice(0, 100),
    ink = "#20221f",
    paper = "#f2f0e8",
    muted = "#7a7d75",
    dark = "#111411";
  const sample = input
    .getContext("2d")
    .getImageData(
      Math.floor(input.width * 0.3),
      Math.floor(input.height * 0.4),
      1,
      1,
    ).data;
  const accent = hex(
    sample[0] * 0.6 + 30,
    sample[1] * 0.6 + 30,
    sample[2] * 0.6 + 30,
  );
  const fill = (
    color: string,
    a: number,
    b: number,
    w: number,
    h: number,
    r = 0,
  ) => {
    x.fillStyle = color;
    x.beginPath();
    x.roundRect(a, b, w, h, r);
    x.fill();
  };
  const text = (
    words: string,
    a: number,
    b: number,
    size = 18,
    color = ink,
    weight = 400,
    max = 900,
  ) => {
    x.fillStyle = color;
    x.font = `${weight} ${size}px "Geist Sans",sans-serif`;
    x.textBaseline = "top";
    x.textAlign = "left";
    x.fillText(words, a, b, max);
  };
  const line = (
    a: number,
    b: number,
    w: number,
    color = "#d5d6ce",
    thickness = 1,
  ) => fill(color, a, b, w, thickness);
  const dot = (a: number, b: number, r: number, color: string) => {
    x.fillStyle = color;
    x.beginPath();
    x.arc(a, b, r, 0, Math.PI * 2);
    x.fill();
  };
  const art = (a: number, b: number, w: number, h: number, r = 0) => {
    x.save();
    x.beginPath();
    x.roundRect(a, b, w, h, r);
    x.clip();
    const s = Math.max(w / input.width, h / input.height),
      sw = w / s,
      sh = h / s;
    x.drawImage(
      input,
      (input.width - sw) / 2,
      (input.height - sh) / 2,
      sw,
      sh,
      a,
      b,
      w,
      h,
    );
    x.restore();
  };
  const card = (
    a: number,
    b: number,
    w: number,
    h: number,
    color = "#ffffff",
    r = 12,
  ) => {
    x.save();
    x.shadowColor = "#00000022";
    x.shadowBlur = 24;
    x.shadowOffsetY = 12;
    fill(color, a, b, w, h, r);
    x.restore();
  };
  const pill = (
    words: string,
    a: number,
    b: number,
    w = 130,
    color = ink,
    fg = paper,
  ) => {
    fill(color, a, b, w, 34, 17);
    text(words, a + 14, b + 9, 13, fg, 500, w - 25);
  };
  const brand = (color = ink) => {
    text("ASCII / STUDIES", 40, 30, 17, color, 600);
    text("Work     Journal     About", 705, 32, 13, color);
  };
  const bars = (
    a: number,
    b: number,
    w: number,
    count = 4,
    color = "#d6d8d0",
  ) => {
    for (let i = 0; i < count; i++)
      fill(color, a, b + i * 15, w * (i === count - 1 ? 0.68 : 1), 5, 2);
  };
  const phone = (
    a: number,
    b: number,
    w: number,
    h: number,
    draw: () => void,
  ) => {
    card(a, b, w, h, "#151715", w * 0.13);
    fill("#343834", a + 4, b + 4, w - 8, h - 8, w * 0.12);
    x.save();
    x.beginPath();
    x.roundRect(a + 8, b + 8, w - 16, h - 16, w * 0.1);
    x.clip();
    fill(paper, a + 8, b + 8, w - 16, h - 16);
    draw();
    x.restore();
    fill("#111411", a + w * 0.33, b + 15, w * 0.34, 18, 9);
    fill("#ffffffbb", a + w * 0.32, b + h - 15, w * 0.36, 4, 2);
  };
  const screen = (a: number, b: number, w: number, h: number) => {
    card(a, b, w, h, "#ffffff", 10);
    fill("#e9eae4", a, b, w, 27, 8);
    for (let i = 0; i < 3; i++)
      dot(a + 14 + i * 12, b + 13, 3, ["#e58b7a", "#dfc36e", "#91b996"][i]);
    text("ASCII Studio", a + w * 0.42, b + 8, 9, muted);
  };
  fill(paper, 0, 0, 1000, H);
  switch (id) {
    case "landing-editorial":
      brand();
      line(40, 73, 920);
      text("A new perspective", 40, 117, 17, muted);
      text(title, 40, 155, 64, ink, 500, 570);
      bars(42, 330, 270, 3);
      pill("Explore the work", 40, 405, 155);
      art(640, 110, 320, 420);
      text("01 / SELECTED STUDY", 640, 550, 11, muted);
      break;
    case "landing-immersive":
      art(0, 0, 1000, H);
      fill("#00000055", 0, 0, 1000, H);
      brand("#ffffff");
      text("MADE TO BE SEEN", 45, H - 240, 13, "#ffffff");
      text(title, 40, H - 198, 78, "#ffffff", 500, 920);
      pill("Discover more", 45, H - 80, 140, "#ffffff", ink);
      break;
    case "landing-product":
      brand();
      text("Something worth", 55, 140, 51, ink, 500, 440);
      text("looking closer at.", 55, 199, 51, ink, 500, 440);
      bars(55, 294, 300, 3);
      pill("Meet the collection", 55, 372, 175);
      card(560, 112, 350, 390, "#e0e3d9", 32);
      art(595, 145, 280, 290, 18);
      text(title, 595, 465, 17, ink, 500, 280);
      break;
    case "portfolio":
      brand();
      text(title, 40, 106, 52, ink, 500);
      text("Independent image studies / Selected work", 42, 172, 15, muted);
      for (let i = 0; i < 3; i++) {
        art(40 + i * 315, 230, 290, i === 1 ? 210 : 280, 4);
        text(`Study 0${i + 1}`, 40 + i * 315, i === 1 ? 462 : 532, 14);
        text(
          "Colour · Form · Texture",
          40 + i * 315,
          i === 1 ? 485 : 555,
          11,
          muted,
        );
      }
      break;
    case "article":
      text("FIELD NOTES", 70, 55, 20, ink, 600);
      line(70, 105, 860);
      text("VISUAL CULTURE / 06 MIN READ", 70, 155, 14, muted);
      text(title, 70, 205, 75, ink, 500, 850);
      text("On finding a fresh point of view.", 70, 325, 24, muted);
      art(70, 410, 860, 510);
      text("An image study, made with curiosity.", 70, 945, 13, muted);
      text("A closer look", 70, 1025, 37, ink, 500);
      bars(70, 1090, 400, 15);
      bars(535, 1090, 395, 15);
      break;
    case "shop-product":
      brand();
      art(40, 105, 535, 440, 8);
      text("THE PRINT COLLECTION", 625, 120, 12, muted);
      text(title, 625, 160, 38, ink, 500, 325);
      text("Edition 01 · Archival print", 625, 265, 16, muted);
      text("$48.00", 625, 310, 24);
      line(625, 357, 325);
      pill("Add to collection", 625, 393, 220);
      text("Printed with care. Made to keep.", 625, 455, 13, muted);
      break;
    case "sign-in":
      art(0, 0, 490, H);
      text("ASCII / STUDIES", 555, 54, 14, ink, 600);
      text("Welcome back.", 555, 169, 42, ink, 500);
      text("A little space for your next idea.", 555, 229, 16, muted);
      for (let i = 0; i < 2; i++) {
        text(i ? "Password" : "Email address", 555, 288 + i * 80, 12, muted);
        fill("#ffffff", 555, 310 + i * 80, 365, 42, 5);
      }
      pill("Continue", 555, 482, 365);
      text("New here? Make yourself at home.", 555, 542, 12, muted);
      break;
    case "link-preview":
      fill("#e0e3d9", 0, 0, 1000, H);
      card(55, 65, 890, H - 130, "#ffffff", 20);
      art(55, 65, 460, H - 130, 20);
      text("ASCII STUDIO / NOTES", 555, 115, 14, muted);
      text(title, 555, 170, 43, ink, 500, 345);
      text("A fresh point of view.", 555, 330, 17, muted);
      break;
    case "not-found":
      brand();
      text("404", 55, 128, 190, ink, 600);
      text("A beautiful wrong turn.", 55, 355, 28);
      pill("Back to the good stuff", 55, 430, 220);
      x.save();
      x.translate(710, 300);
      x.rotate(-0.13);
      art(-155, -180, 310, 360, 20);
      x.restore();
      break;
    case "dashboard":
      fill("#e6e9e1", 0, 0, 1000, H);
      fill("#ffffff", 0, 0, 180, H);
      text("ASCII", 28, 30, 24, ink, 600);
      ["Overview", "Collections", "Activity", "Settings"].forEach((t, i) => {
        if (!i) fill("#e5eadf", 16, 110 + i * 44, 148, 34, 7);
        text(t, 30, 119 + i * 44, 13);
      });
      text("Your overview", 215, 35, 30, ink, 500);
      for (let i = 0; i < 3; i++) {
        card(215 + i * 245, 100, 225, 100, "#ffffff", 10);
        text(
          ["Studies", "Saved looks", "This week"][i],
          233 + i * 245,
          119,
          12,
          muted,
        );
        text(["24", "12", "08"][i], 233 + i * 245, 145, 31, ink, 500);
      }
      art(215, 225, 470, 330, 12);
      card(705, 225, 245, 330);
      text("Recent activity", 725, 249, 16, ink, 600);
      for (let i = 0; i < 5; i++) {
        dot(730, 295 + i * 48, 5, accent);
        bars(747, 290 + i * 48, 170, 2);
      }
      break;
    case "bento":
      brand();
      text("Small details. Big possibilities.", 40, 104, 43, ink, 500);
      art(40, 185, 445, 360, 18);
      card(505, 185, 455, 165, "#e0e4d7", 18);
      text(title, 530, 209, 30, ink, 500, 390);
      text("A point of view, made yours.", 530, 280, 15, muted);
      card(505, 370, 215, 175, accent, 18);
      text("01", 527, 393, 62, "#ffffff", 500);
      card(740, 370, 220, 175, "#ffffff", 18);
      art(757, 387, 185, 95, 8);
      text("Look a little closer.", 757, 502, 12);
      break;
    case "music-desktop":
      fill("#191d1b", 0, 0, 1000, H);
      fill("#111411", 0, 0, 175, H);
      text("SOUND / ASCII", 24, 29, 17, "#ffffff", 600);
      ["Listen now", "Browse", "Your library", "Made for you"].forEach((t, i) =>
        text(t, 25, 110 + i * 40, 13, "#a8b1a8"),
      );
      art(215, 95, 290, 290, 8);
      text("NEW RELEASE", 540, 110, 12, "#a8b1a8");
      text(title, 540, 150, 46, "#ffffff", 500, 400);
      text("Field Recordings · 2026", 540, 270, 16, "#a8b1a8");
      pill("Play the record", 540, 320, 155, "#d4e9b7", ink);
      for (let i = 0; i < 3; i++) {
        line(215, 425 + i * 42, 720, "#343c35");
        text(
          `0${i + 1}   ${["A new light", "Out in the open", "After the rain"][i]}`,
          225,
          440 + i * 42,
          13,
          "#e8eee6",
        );
      }
      break;
    case "card":
      fill("#dedfd6", 0, 0, 1000, H);
      card(160, 90, 680, 570, "#ffffff", 24);
      art(160, 90, 680, 350, 24);
      text("SELECTED STUDY / 01", 195, 474, 12, muted);
      text(title, 195, 510, 41, ink, 500, 600);
      text("An invitation to look again.", 195, 583, 17, muted);
      dot(785, 592, 20, ink);
      text("↗", 775, 578, 25, paper);
      break;
    case "assistant":
      fill("#ebece6", 0, 0, 1000, H);
      card(60, 45, 880, H - 90, "#ffffff", 16);
      text("A little creative space", 90, 72, 18, ink, 500);
      line(90, 112, 820);
      fill("#edf0e8", 540, 139, 365, 57, 14);
      text("Let’s see it in a new light.", 560, 160, 14);
      art(150, 230, 350, 255, 10);
      text(title, 525, 248, 26, ink, 500, 330);
      bars(525, 299, 295, 4);
      fill("#f0f1eb", 90, H - 113, 820, 52, 12);
      text("What are you imagining?", 110, H - 94, 14, muted);
      dot(870, H - 87, 15, ink);
      break;
    case "new-tab":
      art(0, 0, 1000, H);
      fill("#00000033", 0, 0, 1000, H);
      text(
        "Good things take a little looking.",
        260,
        155,
        30,
        "#ffffff",
        500,
        600,
      );
      fill("#ffffffec", 250, 235, 500, 54, 27);
      text("Search something worth finding", 280, 254, 14, muted);
      for (let i = 0; i < 5; i++) {
        dot(350 + i * 75, 350, 22, "#ffffffcc");
        text(["W", "M", "S", "A", "+"][i], 343 + i * 75, 341, 17, ink, 500);
      }
      text("A new view, every day.", 40, H - 40, 12, "#ffffff");
      break;
    case "email-client":
      fill("#e1e4db", 0, 0, 1000, H);
      card(215, 30, 570, H - 60, "#ffffff", 4);
      text("THE OCCASIONAL", 250, 60, 20, ink, 600);
      line(250, 104, 500);
      art(250, 130, 500, 250, 2);
      text(title, 250, 408, 31, ink, 500, 500);
      bars(250, 461, 450, 3);
      pill("Read the story", 250, 530, 150);
      break;
    case "phone-player":
      fill("#d9dfd2", 0, 0, 1000, H);
      phone(325, 55, 350, 690, () => {
        fill("#191f19", 333, 63, 334, 674);
        text("NOW PLAYING", 425, 111, 13, "#bdc6b7");
        art(360, 160, 280, 280, 12);
        text(title, 360, 471, 25, "#ffffff", 500, 280);
        text("Field Recordings", 360, 510, 14, "#bdc6b7");
        line(360, 560, 280, "#7c8979", 3);
        dot(472, 561, 5, "#ffffff");
        dot(500, 625, 28, "#ffffff");
        text("Ⅱ", 490, 610, 27, ink);
        text("‹", 390, 608, 30, "#ffffff");
        text("›", 600, 608, 30, "#ffffff");
      });
      break;
    case "phone-onboarding":
      fill("#e0e3d8", 0, 0, 1000, H);
      text("A fresh start.", 60, 95, 40, ink, 500, 280);
      text("Make room for a new perspective.", 60, 153, 16, muted, 400, 260);
      phone(405, 34, 270, 555, () => {
        art(413, 80, 254, 315);
        text("See things differently.", 430, 419, 23, ink, 500, 220);
        pill("Get started", 430, 505, 220);
      });
      phone(715, 74, 250, 515, () => {
        art(723, 120, 234, 245);
        text(title, 740, 390, 23, ink, 500, 200);
        for (let i = 0; i < 3; i++) dot(815 + i * 15, 470, 3, i ? muted : ink);
      });
      break;
    case "phone-lock":
      fill("#dce0d7", 0, 0, 1000, H);
      phone(250, 90, 500, 1065, () => {
        art(258, 98, 484, 1049);
        fill("#00000033", 258, 98, 484, 1049);
        text("Monday, 16 November", 350, 215, 26, "#ffffff");
        text("09:41", 300, 265, 130, "#ffffff", 400, 430);
        fill("#ffffffbb", 285, 890, 430, 100, 24);
        text(title, 312, 919, 23, ink, 500, 370);
        text("A moment worth keeping.", 312, 955, 17, ink);
      });
      break;
    case "phone-profile":
      fill("#e1e3da", 0, 0, 1000, H);
      phone(315, 48, 370, 705, () => {
        art(323, 90, 354, 230);
        fill(paper, 323, 320, 354, 425);
        x.save();
        x.beginPath();
        x.arc(390, 325, 44, 0, Math.PI * 2);
        x.clip();
        art(346, 281, 88, 88);
        x.restore();
        text("Alex Morgan", 345, 390, 27, ink, 500);
        text(
          "Finding the extraordinary in the everyday.",
          345,
          432,
          13,
          muted,
          400,
          300,
        );
        pill("Follow along", 345, 477, 310);
        for (let i = 0; i < 3; i++) art(345 + i * 100, 545, 92, 130, 6);
      });
      break;
    case "app-store":
      fill("#dae0d3", 0, 0, 1000, H);
      text("Make a little room for wonder.", 45, 35, 40, ink, 500);
      for (let i = 0; i < 3; i++) {
        const a = 45 + i * 320;
        fill(i === 1 ? accent : "#f5f5ed", a, 120, 295, 460, 22);
        text(
          ["Your world, reframed.", "Look closer.", "Keep what moves you."][i],
          a + 22,
          145,
          23,
          i === 1 ? "#ffffff" : ink,
          500,
          250,
        );
        phone(a + 40, 215, 215, 400, () => art(a + 48, 223, 199, 384));
      }
      break;
    case "phone-wallet":
      fill("#e0e4d8", 0, 0, 1000, H);
      phone(320, 45, 360, 710, () => {
        fill("#f4f5ed", 328, 53, 344, 694);
        text("Your wallet", 350, 115, 29, ink, 500);
        card(345, 200, 310, 205, accent, 18);
        art(345, 200, 310, 205, 18);
        fill("#00000033", 345, 200, 310, 205, 18);
        text("ASCII / EVERYDAY", 365, 221, 13, "#ffffff", 600);
        text("••••  2048", 365, 350, 19, "#ffffff");
        text("Recent moments", 350, 454, 17, ink, 500);
        for (let i = 0; i < 3; i++) {
          dot(365, 510 + i * 55, 13, "#d7dccf");
          bars(390, 501 + i * 55, 235, 2);
        }
      });
      break;
    case "smartwatch-face":
      fill("#d6dcd1", 0, 0, 1000, H);
      fill("#303930", 355, -20, 290, H + 40, 65);
      for (let i = 0; i < 9; i++) line(380, 80 + i * 137, 240, "#475247", 6);
      card(260, 330, 480, 590, "#101710", 115);
      x.save();
      x.beginPath();
      x.roundRect(279, 350, 442, 550, 97);
      x.clip();
      art(279, 350, 442, 550);
      fill("#00000044", 279, 350, 442, 550);
      text("MON 16", 395, 420, 28, "#ffffff", 500);
      text("09:41", 330, 490, 106, "#ffffff", 500);
      text("A MOMENT OUTSIDE", 354, 805, 19, "#ffffff");
      x.restore();
      fill("#52604f", 741, 485, 18, 90, 8);
      break;
    case "post-statement":
      fill(ink, 0, 0, 1000, H);
      text("ASCII / STUDIES", 65, 55, 20, paper, 500);
      text(title, 65, 155, 96, paper, 500, 860);
      art(65, 435, 870, 690, 5);
      text("A different way of seeing.", 65, H - 70, 20, paper);
      break;
    case "post-framed":
      art(80, 80, 840, 740, 4);
      text(title, 80, 861, 35, ink, 500, 840);
      text("SELECTED STUDY / 01", 80, 920, 13, muted);
      line(80, 960, 840);
      break;
    case "carousel":
      fill("#e3e5dc", 0, 0, 1000, H);
      for (let i = 0; i < 3; i++) {
        const a = 24 + i * 324;
        card(a, 25, 304, H - 50, i === 1 ? ink : "#ffffff", 4);
        if (i === 0) {
          text("LOOK", a + 22, 47, 53, ink, 600);
          text("AGAIN.", a + 22, 105, 53, ink, 600);
          art(a + 22, 180, 260, 175);
        }
        if (i === 1) {
          art(a + 15, 40, 274, 265);
          text(title, a + 22, 326, 23, paper, 500, 260);
        }
        if (i === 2) {
          text("A little change", a + 22, 55, 28, ink, 500, 260);
          text("in perspective.", a + 22, 91, 28, ink, 500, 260);
          art(a + 22, 151, 260, 200);
        }
        text(`0${i + 1} / 03`, a + 22, H - 58, 11, i === 1 ? paper : muted);
      }
      break;
    case "story":
      art(0, 0, 1000, H);
      fill("#00000044", 0, 0, 1000, H);
      text("ASCII / STUDIES", 65, 100, 24, "#ffffff", 500);
      line(65, 165, 870, "#ffffff77", 2);
      text("A NEW PERSPECTIVE", 65, H - 580, 22, "#ffffff");
      text(title, 65, H - 500, 103, "#ffffff", 500, 870);
      pill("Discover the collection", 65, H - 160, 325, "#ffffff", ink);
      break;
    case "video-thumbnail":
      art(0, 0, 1000, H);
      fill("#00000033", 0, 0, 1000, H);
      fill("#101710dd", 30, 70, 550, 350, 8);
      text("LOOK", 60, 100, 109, "#ffffff", 600);
      text("CLOSER.", 60, 212, 109, "#ffffff", 600);
      text(title, 65, 365, 21, "#ffffff", 400, 480);
      fill("#111111dd", 880, H - 62, 90, 35, 5);
      text("08:24", 895, H - 55, 20, "#ffffff");
      break;
    case "banner":
      art(370, 0, 630, H);
      fill(ink, 0, 0, 370, H);
      text("ASCII / STUDIES", 40, 40, 15, paper, 500);
      text(title, 40, 110, 41, paper, 500, 300);
      text("A new perspective.", 40, H - 55, 17, paper);
      break;
    case "event":
      fill("#e7ebd9", 0, 0, 1000, H);
      text("AN EVENING OF", 65, 65, 25, ink, 600);
      text("NEW VIEWS", 60, 118, 102, ink, 600);
      art(65, 280, 870, 650, 14);
      text(title, 65, 970, 42, ink, 500, 870);
      line(65, 1050, 870);
      text("FRIDAY 20 NOV / 18:00–22:00", 65, 1085, 25, ink, 500);
      text("The Open Room · Everyone welcome", 65, 1140, 22, muted);
      break;
    case "podcast-cover":
      fill(accent, 0, 0, 1000, H);
      text("THE", 55, 45, 63, "#ffffff", 600);
      text("CLOSER LOOK", 50, 116, 110, "#ffffff", 600, 900);
      art(55, 285, 890, 550, 8);
      text(title, 55, 875, 37, "#ffffff", 500, 880);
      text("CONVERSATIONS ON SEEING", 55, 948, 17, "#ffffff");
      break;
    case "poster-exhibition":
      text("ASCII / EXHIBITIONS", 65, 65, 20, ink, 500);
      text(title, 65, 155, 91, ink, 500, 870);
      art(65, 360, 870, 710);
      line(65, 1130, 870);
      text("WAYS OF SEEING", 65, 1170, 27, ink, 500);
      text("16 NOV — 12 DEC / OPEN DAILY", 65, 1230, 19, muted);
      break;
    case "poster-gig":
      fill(ink, 0, 0, 1000, H);
      art(0, 255, 1000, 760);
      text("FIELD / RECORDINGS", 40, 50, 80, "#ffffff", 600, 920);
      text("LIVE AT THE OPEN ROOM", 45, 165, 25, "#ffffff");
      text(title, 45, 1060, 54, "#ffffff", 600, 920);
      text("SATURDAY / 21:00 / ONE NIGHT ONLY", 45, 1200, 26, "#ffffff");
      break;
    case "magazine-cover":
      art(0, 0, 1000, H);
      fill("#00000022", 0, 0, 1000, H);
      text("CLOSER", 45, 25, 170, "#ffffff", 600, 910);
      text("ART / IDEAS / EVERYDAY LIFE", 55, 215, 19, "#ffffff");
      text("ISSUE 01", 805, 245, 20, "#ffffff");
      text(title, 55, H - 410, 88, "#ffffff", 500, 850);
      text("A different way of seeing.", 55, H - 200, 30, "#ffffff");
      for (let i = 0; i < 26; i++)
        fill("#ffffff", 825 + i * 3, H - 110, i % 3 === 0 ? 2 : 1, 50);
      break;
    case "magazine-spread":
      fill("#d6d7cf", 0, 0, 1000, H);
      card(35, 50, 930, H - 100, paper, 3);
      art(35, 50, 450, H - 100);
      text("01 / IN FOCUS", 535, 90, 12, muted);
      text(title, 535, 145, 43, ink, 500, 385);
      bars(535, 270, 370, 12);
      line(500, 50, 1, "#c5c5bd", H - 100);
      text("02", 920, H - 83, 12, muted);
      break;
    case "book-cover":
      fill("#dce0d5", 0, 0, 1000, H);
      x.save();
      x.translate(500, H / 2);
      x.rotate(-0.07);
      card(-220, -260, 440, 520, ink, 5);
      art(-205, -160, 410, 340, 2);
      text(title, -185, -226, 38, paper, 500, 360);
      text("A FIELD GUIDE TO LOOKING", -185, 209, 13, paper);
      fill("#ffffff22", -217, -258, 13, 516);
      x.restore();
      break;
    case "vinyl":
      fill("#d6dbd0", 0, 0, 1000, H);
      dot(640, H / 2, 245, "#171c18");
      for (let i = 0; i < 18; i++) {
        x.strokeStyle = "#343d34";
        x.lineWidth = 0.7;
        x.beginPath();
        x.arc(640, H / 2, 130 + i * 6, 0, Math.PI * 2);
        x.stroke();
      }
      dot(640, H / 2, 83, accent);
      dot(640, H / 2, 7, paper);
      card(80, 78, 480, 480, paper, 2);
      art(80, 78, 480, 480);
      text(title, 105, 475, 37, "#ffffff", 500, 420);
      break;
    case "business-cards":
      fill("#dbe0d3", 0, 0, 1000, H);
      x.save();
      x.translate(360, 230);
      x.rotate(-0.12);
      card(-250, -140, 500, 280, ink, 5);
      text("ASCII / STUDIES", -217, -108, 24, paper, 500);
      text(title, -217, 35, 32, paper, 500, 430);
      x.restore();
      x.save();
      x.translate(620, 450);
      x.rotate(0.1);
      card(-250, -140, 500, 280, paper, 5);
      art(-250, -140, 230, 280, 5);
      text("Alex Morgan", 10, -93, 22, ink, 500);
      text("Independent creative", 10, -55, 13, muted);
      text("hello@ascii.example", 10, 75, 13, muted);
      x.restore();
      break;
    case "ticket":
      fill("#dfe3d7", 0, 0, 1000, H);
      card(40, 95, 920, 310, paper, 16);
      art(40, 95, 290, 310, 16);
      text("ADMIT ONE / A NEW PERSPECTIVE", 360, 125, 13, muted);
      text(title, 360, 174, 38, ink, 500, 430);
      text("20 NOV / 18:00 / THE OPEN ROOM", 360, 320, 15, ink, 500);
      for (let i = 0; i < 20; i++) line(805, 110 + i * 14, 1, "#aeb4a4", 7);
      text("001", 845, 145, 32, ink, 600);
      for (let i = 0; i < 22; i++)
        fill(ink, 840 + i * 4, 225, i % 3 ? 2 : 3, 90);
      break;
    case "gallery-wall":
      fill("#e2dfd5", 0, 0, 1000, H);
      fill("#c9c0ae", 0, H - 115, 1000, 115);
      line(0, H - 115, 1000, "#ada392", 2);
      card(265, 55, 470, 475, "#322f28", 3);
      fill("#faf6eb", 280, 70, 440, 445);
      art(320, 110, 360, 350);
      text(title, 770, 400, 13, ink, 500, 190);
      text("Study 01 / Mixed media", 770, 423, 10, muted);
      break;
    case "billboard":
      fill("#596e73", 0, 0, 1000, H);
      fill("#313e3a", 0, H - 150, 1000, 150);
      fill("#4a5147", 0, H - 175, 1000, 25);
      fill("#212b27", 280, 340, 25, 250);
      fill("#212b27", 730, 340, 25, 250);
      card(90, 80, 820, 310, "#111411", 4);
      art(103, 93, 794, 284);
      fill("#00000044", 103, 93, 794, 284);
      text(title, 135, 125, 65, "#ffffff", 500, 720);
      text("LOOK A LITTLE CLOSER.", 140, 310, 21, "#ffffff");
      break;
    case "street-posters":
      fill("#b9b7aa", 0, 0, 1000, H);
      for (let row = 0; row < 5; row++)
        for (let col = 0; col < 8; col++)
          line(col * 130 + (row % 2 ? 65 : 0), row * 130, 120, "#a5a495", 2);
      for (let i = 0; i < 3; i++) {
        x.save();
        x.translate(180 + i * 315, 85 + (i % 2) * 25);
        x.rotate((i - 1) * 0.035);
        card(-120, 0, 265, 445, paper, 0);
        art(-107, 85, 239, 275);
        text("LOOK AGAIN", -107, 25, 30, ink, 600, 240);
        text(title, -107, 384, 19, ink, 500, 239);
        x.restore();
      }
      break;
    case "desk-laptop":
      fill("#d7ddcf", 0, 0, 1000, H);
      fill("#b7b09b", 0, H - 125, 1000, 125);
      card(170, 70, 660, 410, "#202820", 16);
      art(184, 85, 632, 380, 5);
      fill("#a9b1a5", 110, 480, 780, 35, 7);
      fill("#7d887b", 400, 480, 200, 10, 3);
      dot(900, 480, 45, "#f6f3e7");
      dot(900, 480, 32, "#5d4938");
      break;
    case "skate-decks":
      fill("#d9decf", 0, 0, 1000, H);
      for (let i = 0; i < 3; i++) {
        x.save();
        x.translate(270 + i * 230, 55);
        x.rotate((i - 1) * 0.08);
        card(-85, 0, 170, 510, "#d6b98c", 80);
        art(-78, 8, 156, 494, 74);
        for (const y of [78, 420])
          for (const dx of [-17, 17]) dot(dx, y, 3, "#1c251c");
        x.restore();
      }
      break;
    case "payment-cards":
      fill("#e0e4d9", 0, 0, 1000, H);
      x.save();
      x.translate(365, 220);
      x.rotate(-0.15);
      card(-260, -153, 520, 306, ink, 22);
      text("ASCII / EVERYDAY", -230, -120, 19, paper, 500);
      fill("#c5b785", -225, -50, 57, 44, 8);
      text("••••  ••••  ••••  2048", -225, 40, 28, paper);
      x.restore();
      x.save();
      x.translate(650, 430);
      x.rotate(0.12);
      card(-260, -153, 520, 306, accent, 22);
      art(-260, -153, 520, 306, 22);
      fill("#00000033", -260, -153, 520, 306, 22);
      text("ASCII", -230, -120, 25, "#ffffff", 600);
      text("ALEX MORGAN", -230, 100, 15, "#ffffff");
      dot(195, 95, 22, "#ffffffbb");
      dot(163, 95, 22, "#ffffff66");
      x.restore();
      break;
    case "tote-bag":
      fill("#dce1d4", 0, 0, 1000, H);
      x.save();
      x.strokeStyle = "#c8bda1";
      x.lineWidth = 33;
      x.beginPath();
      x.moveTo(340, 370);
      x.bezierCurveTo(335, 20, 665, 20, 660, 370);
      x.stroke();
      x.restore();
      card(205, 330, 590, 550, "#e8dfc6", 22);
      art(290, 420, 420, 310, 3);
      text(title, 290, 765, 31, ink, 500, 420);
      line(230, 845, 540, "#c9bc9c", 2);
      break;
    case "shop-window":
      fill("#5c665b", 0, 0, 1000, H);
      fill("#d5d0be", 55, 40, 890, H - 40, 4);
      fill("#26372b", 80, 70, 840, H - 70);
      for (let i = 0; i < 3; i++) {
        fill("#bcae92", 125 + i * 265, 158, 220, 330);
        art(135 + i * 265, 168, 200, 265);
        text(title, 140 + i * 265, 450, 13, paper, 500, 185);
      }
      fill("#e8e0c8", 487, 70, 13, H - 70);
      fill("#e8e0c8", 80, 105, 840, 13);
      text("ASCII / THE PRINT ROOM", 120, 123, 17, paper, 500);
      fill("#e8e0c8", 55, H - 55, 890, 55);
      break;
  }
  return c;
}
