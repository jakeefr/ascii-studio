import type { Project } from "../shared/model.js";

const tau = 2 * Math.PI;
const fract = (v: number) => v - Math.floor(v);

// Evaluate the field at the requested frame. No previous frame or playback
// clock is needed, so seeks and parallel renders use exactly the same phase.
export function rainOffset(col: number) {
  return fract(Math.sin((col + 1) * 78.233) * 43758.5453);
}
export function glyphMotion(
  animation: Project["animation"],
  time: number,
  aspect: number,
) {
  const phase =
    fract(time / animation.duration) *
    (animation.cycles ?? 1) *
    (animation.reverse ? -1 : 1);
  const angle = phase * tau,
    density = animation.density ?? 4;
  const strength = animation.amount / 100;
  const field = (u: number, v: number, col: number) => {
    const x = (u - 0.5) * aspect,
      y = v - 0.5;
    switch (animation.pattern) {
      case "rain": {
        // Stagger columns with repeatable offsets and whole turns per loop.
        const offset = rainOffset(col);
        const trail = fract(
          offset + phase * (1 + Math.floor(offset * 3)) - (v * density) / 4,
        );
        return Math.exp(-trail * 5) * (1 - Math.exp(-trail * 90));
      }
      case "ripple": {
        const radius = Math.hypot(x, y);
        return 0.5 + 0.5 * Math.cos(tau * radius * density - angle);
      }
      case "wave":
        return (
          0.5 +
          0.5 *
            Math.sin(
              tau * density * (y + 0.12 * Math.sin(4 * x - angle)) - angle,
            )
        );
      default: {
        // Flowing light curtains with a broad glow and a bright moving ridge.
        const a = x * density;
        const center =
          0.19 * Math.sin(a + angle) + 0.1 * Math.cos(1.7 * a - angle);
        const spread = 0.11 + 0.055 * Math.sin(a * 2 - angle);
        const distance = (y - center) / spread;
        return (
          Math.exp(-distance * distance * 0.5) *
          (0.77 + 0.23 * Math.cos(a * 6 + angle + distance))
        );
      }
    }
  };
  return (u: number, v: number, col: number) => {
    const light = field(u, v, col);
    return {
      offset: (light - 0.5) * strength * 0.09,
      tone: (light - 0.56) * strength,
      opacity: 1 - strength * (1 - light),
    };
  };
}
