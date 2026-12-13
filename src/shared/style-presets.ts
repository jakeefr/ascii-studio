import type { Params } from "./catalog.js";
export type StylePreset = { name: string; params: Params };
// Original local settings for observed functional preset names.
export const STYLE_PRESETS: Record<string, StylePreset[]> = {
  crt: [
    {
      name: "Trinitron",
      params: {
        crtMask: "grille",
        "crt-pitch": 28,
        "crt-scanlines": 32,
        "crt-curvature": 16,
        "crt-glow": 48,
        "crt-noise": 8,
        "crt-intensity": 100,
        crtMono: false,
        crtTint: "#ffffff",
      },
    },
    {
      name: "Green Terminal",
      params: {
        crtMask: "grille",
        "crt-pitch": 18,
        "crt-scanlines": 48,
        "crt-glow": 65,
        "crt-noise": 12,
        crtMono: true,
        crtTint: "#6aef8b",
      },
    },
    {
      name: "Amber Monitor",
      params: {
        crtMask: "slot",
        "crt-pitch": 22,
        "crt-scanlines": 45,
        "crt-glow": 55,
        crtMono: true,
        crtTint: "#ffba54",
      },
    },
    {
      name: "Arcade",
      params: {
        crtMask: "slot",
        "crt-pitch": 45,
        "crt-scanlines": 50,
        "crt-curvature": 35,
        "crt-glow": 68,
        crtMono: false,
        crtTint: "#ffffff",
      },
    },
    {
      name: "Shadow Mask",
      params: {
        crtMask: "dots",
        "crt-pitch": 60,
        "crt-scanlines": 25,
        "crt-glow": 20,
        crtMono: false,
        crtTint: "#ffffff",
      },
    },
    {
      name: "Broken Signal",
      params: {
        crtMask: "slot",
        "crt-pitch": 55,
        "crt-scanlines": 80,
        "crt-curvature": 65,
        "crt-noise": 95,
        "crt-intensity": 150,
        crtMono: false,
      },
    },
    {
      name: "Vapor",
      params: {
        crtMask: "grille",
        "crt-pitch": 12,
        "crt-scanlines": 25,
        "crt-glow": 90,
        "crt-noise": 25,
        crtMono: false,
        crtTint: "#f3a7ff",
      },
    },
  ],
  thermal: [
    {
      name: "FLIR",
      params: {
        thermalPalette: "ironbow",
        "thermal-sensitivity": 55,
        "thermal-bleed": 35,
        "thermal-noise": 18,
        "thermal-scale": 20,
        "thermal-solarize": 0,
      },
    },
    {
      name: "Predator",
      params: {
        thermalPalette: "rainbow",
        "thermal-sensitivity": 35,
        "thermal-bleed": 10,
        "thermal-noise": 8,
        "thermal-scale": 8,
      },
    },
    {
      name: "Military IR",
      params: {
        thermalPalette: "whitehot",
        "thermal-sensitivity": 70,
        "thermal-bleed": 20,
        "thermal-noise": 35,
        "thermal-scale": 40,
      },
    },
    {
      name: "Night Watch",
      params: {
        thermalPalette: "blackhot",
        "thermal-sensitivity": 65,
        "thermal-noise": 45,
        "thermal-scale": 30,
      },
    },
    {
      name: "Lava Cam",
      params: {
        thermalPalette: "lava",
        "thermal-sensitivity": 35,
        "thermal-bleed": 70,
        "thermal-solarize": 20,
      },
    },
    {
      name: "Arctic",
      params: {
        thermalPalette: "arctic",
        "thermal-sensitivity": 55,
        "thermal-bleed": 25,
        "thermal-noise": 8,
      },
    },
    {
      name: "Old Sensor",
      params: {
        thermalPalette: "ironbow",
        "thermal-scale": 85,
        "thermal-noise": 75,
        "thermal-bleed": 65,
        "thermal-solarize": 35,
      },
    },
  ],
  frosted: [
    {
      name: "Shower door",
      params: {
        "frost-scale": 120,
        "frost-scatter": 70,
        "frost-haze": 60,
        "frost-milk": 20,
        "frost-grain": 30,
        frostTint: "#e5eff5",
      },
    },
    {
      name: "Condensation",
      params: {
        "frost-scale": 80,
        "frost-scatter": 40,
        "frost-haze": 80,
        "frost-milk": 32,
        "frost-grain": 15,
      },
    },
    {
      name: "Sea glass",
      params: {
        "frost-scale": 140,
        "frost-scatter": 55,
        "frost-haze": 45,
        "frost-milk": 38,
        frostTint: "#98cfc1",
      },
    },
    {
      name: "Rose quartz",
      params: {
        "frost-scale": 100,
        "frost-scatter": 35,
        "frost-haze": 50,
        "frost-milk": 45,
        frostTint: "#efbbc8",
      },
    },
    {
      name: "Amber",
      params: {
        "frost-scale": 130,
        "frost-scatter": 45,
        "frost-haze": 35,
        "frost-milk": 40,
        frostTint: "#eeb65f",
      },
    },
    {
      name: "Whisper",
      params: {
        "frost-scale": 65,
        "frost-scatter": 12,
        "frost-haze": 18,
        "frost-milk": 6,
        "frost-grain": 5,
      },
    },
    {
      name: "Clear",
      params: {
        "frost-scatter": 0,
        "frost-haze": 0,
        "frost-milk": 0,
        "frost-grain": 0,
      },
    },
  ],
  fluted: [
    {
      name: "Reeded",
      params: {
        fgShape: "lines",
        fgDistShape: "lens",
        fgSize: 0.35,
        fgAngle: 0,
        fgDistortion: 0.45,
      },
    },
    {
      name: "Cathedral",
      params: {
        fgShape: "lines",
        fgDistShape: "prism",
        fgSize: 0.7,
        fgAngle: 0,
        fgDistortion: 0.65,
        fgHighlights: 0.25,
      },
    },
    {
      name: "Pleated",
      params: {
        fgShape: "zigzag",
        fgDistShape: "prism",
        fgSize: 0.25,
        fgDistortion: 0.6,
      },
    },
    {
      name: "Rain",
      params: {
        fgShape: "linesIrregular",
        fgDistShape: "cascade",
        fgSize: 0.3,
        fgDistortion: 0.45,
        fgGrainOverlay: 0.2,
      },
    },
    {
      name: "Prism",
      params: {
        fgShape: "lines",
        fgDistShape: "prism",
        fgSize: 0.5,
        fgAngle: 45,
        fgDistortion: 0.75,
      },
    },
    {
      name: "Chevron",
      params: {
        fgShape: "zigzag",
        fgDistShape: "contour",
        fgSize: 0.4,
        fgAngle: 90,
        fgDistortion: 0.6,
      },
    },
    {
      name: "Fracture",
      params: {
        fgShape: "pattern",
        fgDistShape: "cascade",
        fgSize: 0.25,
        fgDistortion: 0.8,
        fgShift: 0.25,
      },
    },
  ],
};
