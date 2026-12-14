import { describe, expect, it } from "vitest";
import { AA, contrast, derivePalette, THEME_PRESETS } from "../src/lib/scorm/palette";

const steps = ["00", "33", "66", "99", "cc", "ff"];
const grid = steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => `#${r}${g}${b}`)));
const accents = ["#65e1b8", "#ffb020", "#2563eb", "#ef4444", "#ffffff", "#000000", "#808080"];

function textSurfaces(background: string, accent: string) {
  const p = derivePalette(background, accent);
  return { p, surfaces: [p.panelStrong, p.panel, p.panelSoft, p.accentSoft] };
}

describe("SCORM player palette", () => {
  it("keeps every text color at WCAG AA on every surface, for any background and accent", () => {
    const failures: string[] = [];
    for (const background of grid) {
      for (const accent of accents) {
        const { p, surfaces } = textSurfaces(background, accent);
        for (const [name, color] of [
          ["text", p.text],
          ["muted", p.muted],
          ["accentText", p.accentText]
        ] as const) {
          const worst = Math.min(...surfaces.map((surface) => contrast(color, surface)));
          if (worst < AA) failures.push(`${background}/${accent} ${name} ${worst.toFixed(2)}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it("gives every preset readable button text and keeps the chosen accent for fills", () => {
    for (const preset of THEME_PRESETS) {
      const p = derivePalette(preset.background, preset.accent);
      expect(p.accent).toBe(preset.accent);
      expect(p.bg).toBe(preset.background);
      expect(contrast(p.accentContrast, p.accent)).toBeGreaterThanOrEqual(AA);
    }
  });

  it("picks the scheme by which text color reads better", () => {
    expect(derivePalette("#07111f", "#65e1b8").scheme).toBe("dark");
    expect(derivePalette("#faf6ef", "#b45309").scheme).toBe("light");
  });

  it("darkens a light accent used as text on a light background", () => {
    const p = derivePalette("#ffffff", "#65e1b8");
    expect(p.accentText).not.toBe("#65e1b8");
    expect(contrast(p.accentText, p.panelStrong)).toBeGreaterThanOrEqual(AA);
  });

  it("falls back to the defaults for invalid colors", () => {
    const p = derivePalette("red;display:none", "javascript:alert(1)");
    expect(p.bg).toBe("#07111f");
    expect(p.accent).toBe("#65e1b8");
  });
});
