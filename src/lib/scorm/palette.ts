/**
 * Derives the SCORM player's full color palette from the two colors the
 * author picks (background and accent). Every text color is checked against
 * every surface it can sit on and adjusted until it reaches WCAG AA (4.5:1).
 */

const WHITE = "#ffffff";
const INK = "#0f172a";
export const AA = 4.5;

export const DEFAULT_BACKGROUND = "#07111f";
export const DEFAULT_ACCENT = "#65e1b8";

export const isHexColor = (value: unknown): value is string =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

const channels = (color: string) => [1, 3, 5].map((offset) => Number.parseInt(color.slice(offset, offset + 2), 16));

/** Mixes `amount` (0..1) of `toward` into `color`. */
export function mix(color: string, toward: string, amount: number) {
  const from = channels(color);
  const to = channels(toward);
  return `#${from
    .map((value, index) =>
      Math.round(value + (to[index] - value) * amount)
        .toString(16)
        .padStart(2, "0")
    )
    .join("")}`;
}

/** WCAG relative luminance. */
export function luminance(color: string) {
  const [r, g, b] = channels(color).map((value) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colors (1..21). */
export function contrast(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

/** Moves `color` toward `toward` in small steps until it reaches `minimum` contrast on every surface. */
function readableOn(color: string, surfaces: string[], toward: string, minimum = AA) {
  for (let step = 0; step <= 25; step += 1) {
    const candidate = mix(color, toward, step / 25);
    if (surfaces.every((surface) => contrast(candidate, surface) >= minimum)) return candidate;
  }
  return toward;
}

export type PlayerPalette = {
  scheme: "light" | "dark";
  bg: string;
  panel: string;
  panelStrong: string;
  panelSoft: string;
  line: string;
  text: string;
  muted: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  accentContrast: string;
  shadow: string;
  barShadow: string;
};

export function derivePalette(backgroundInput: string, accentInput: string): PlayerPalette {
  const bg = isHexColor(backgroundInput) ? backgroundInput.toLowerCase() : DEFAULT_BACKGROUND;
  const accent = isHexColor(accentInput) ? accentInput.toLowerCase() : DEFAULT_ACCENT;

  // Light or dark is decided by which text color actually reads better on the background.
  const light = contrast(INK, bg) > contrast(WHITE, bg);
  const away = light ? INK : WHITE;
  // Mid-tone backgrounds (neither black nor white text reaches 7:1) get
  // surfaces pushed away from the text color so text on them stays readable.
  const deep = light ? WHITE : "#000000";
  const midTone = contrast(away, bg) < 7;
  // A hint of the accent keeps the neutral surfaces in the same color family.
  const tint = (color: string) => mix(color, accent, 0.03);

  let panelStrong: string, panel: string, panelSoft: string, line: string;
  if (light) {
    panelStrong = mix(bg, WHITE, midTone ? 0.75 : 0.7);
    panel = mix(bg, WHITE, midTone ? 0.6 : 0.45);
    panelSoft = tint(mix(panel, INK, 0.05));
    line = tint(mix(bg, INK, 0.13));
  } else if (midTone) {
    panelStrong = tint(mix(bg, deep, 0.5));
    panel = tint(mix(bg, deep, 0.42));
    panelSoft = tint(mix(bg, deep, 0.32));
    line = tint(mix(bg, WHITE, 0.22));
  } else {
    panelStrong = tint(mix(bg, WHITE, 0.035));
    panel = tint(mix(bg, WHITE, 0.06));
    panelSoft = tint(mix(bg, WHITE, 0.11));
    line = tint(mix(bg, WHITE, 0.17));
  }
  let accentSoft = mix(panel, accent, light ? 0.14 : 0.18);
  // A surface that leaves the main text under 7:1 (for example after an accent
  // tint toward white) is pushed away from the text color until it does not.
  const roomForText = (surface: string) => {
    let adjusted = surface;
    for (let step = 0; step < 20 && contrast(away, adjusted) < 7; step += 1) adjusted = mix(adjusted, deep, 0.08);
    return adjusted;
  };
  panelStrong = roomForText(panelStrong);
  panel = roomForText(panel);
  panelSoft = roomForText(panelSoft);
  accentSoft = roomForText(accentSoft);
  // Text never sits directly on --bg (only the video does), so check the surfaces.
  const surfaces = [panelStrong, panel, panelSoft, accentSoft];

  const text = readableOn(mix(away, bg, 0.04), surfaces, away, 7);
  const muted = readableOn(mix(text, bg, 0.42), surfaces, text);
  // The accent as text (score, active item number) must stay readable too;
  // fills keep the exact accent the author picked.
  const accentText = readableOn(accent, surfaces, away);
  const onAccent = [mix(INK, accent, 0.12), INK, WHITE, "#000000"];
  const accentContrast =
    onAccent.find((color) => contrast(color, accent) >= AA) ??
    onAccent.reduce((best, color) => (contrast(color, accent) > contrast(best, accent) ? color : best));

  return {
    scheme: light ? "light" : "dark",
    bg,
    panel,
    panelStrong,
    panelSoft,
    line,
    text,
    muted,
    accent,
    accentText,
    accentSoft,
    accentContrast,
    shadow: light ? "0 14px 36px rgba(15,23,42,.14)" : "0 18px 44px rgba(0,0,0,.36)",
    barShadow: light ? "0 6px 18px rgba(15,23,42,.06)" : "0 10px 30px rgba(0,0,0,.18)"
  };
}

export function paletteCss(palette: PlayerPalette) {
  const p = palette;
  return (
    `:root{color-scheme:${p.scheme};--bg:${p.bg};--panel:${p.panel};--panel-strong:${p.panelStrong};--panel-soft:${p.panelSoft};` +
    `--line:${p.line};--text:${p.text};--muted:${p.muted};--accent:${p.accent};--accent-text:${p.accentText};` +
    `--accent-soft:${p.accentSoft};--accent-contrast:${p.accentContrast};--shadow:${p.shadow};--bar-shadow:${p.barShadow}}`
  );
}

/** Ready-made background/accent pairs offered in the export settings. */
export const THEME_PRESETS: ReadonlyArray<{ id: string; name: string; background: string; accent: string }> = [
  { id: "navy-mint", name: "كحلي ونعناعي", background: DEFAULT_BACKGROUND, accent: DEFAULT_ACCENT },
  { id: "night-violet", name: "ليلي بنفسجي", background: "#13111f", accent: "#a78bfa" },
  { id: "deep-sky", name: "أزرق عميق", background: "#0b1736", accent: "#38bdf8" },
  { id: "olive-gold", name: "زيتوني وذهبي", background: "#0f1f1a", accent: "#f2c14e" },
  { id: "charcoal-orange", name: "فحمي وبرتقالي", background: "#151515", accent: "#fb923c" },
  { id: "light-blue", name: "فاتح وأزرق", background: "#f5f7fb", accent: "#2563eb" },
  { id: "sand-amber", name: "رملي وكهرماني", background: "#faf6ef", accent: "#b45309" },
  { id: "white-green", name: "أبيض وأخضر", background: "#ffffff", accent: "#059669" }
];
