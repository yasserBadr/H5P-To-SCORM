import { derivePalette, THEME_PRESETS } from "../lib/scorm/palette";

/** A small mock of the SCORM player drawn with the exact palette the package will use. */
export function ThemePreview({ title, background, accent }: { title: string; background: string; accent: string }) {
  const p = derivePalette(background, accent);
  return (
    <div className="theme-preview" style={{ background: p.bg, color: p.text, borderColor: p.line }} aria-hidden="true">
      <div className="tp-bar" style={{ background: p.panelStrong, borderColor: p.line, boxShadow: p.barShadow }}>
        <b>{title || "عنوان المقرر"}</b>
        <span className="tp-score" style={{ background: p.panelSoft, borderColor: p.line }}>
          <b style={{ color: p.accentText }}>80%</b>
          <small style={{ color: p.muted }}>النتيجة</small>
        </span>
      </div>
      <div className="tp-body">
        <div className="tp-menu" style={{ background: p.panel, borderColor: p.line }}>
          <div className="tp-item">
            <em style={{ background: p.accent, borderColor: p.accent, color: p.accentContrast }}>✓</em>محتوى مكتمل
          </div>
          <div className="tp-item" style={{ background: p.accentSoft, boxShadow: `inset -3px 0 0 ${p.accent}` }}>
            <em style={{ background: p.panelSoft, borderColor: p.accent, color: p.accentText }}>02</em>المحتوى الحالي
          </div>
          <div className="tp-item" style={{ color: p.muted }}>
            <em style={{ background: p.panelSoft, borderColor: p.line }}>03</em>المحتوى التالي
          </div>
        </div>
        <div className="tp-stage">
          <div className="tp-video" style={{ boxShadow: p.shadow }}>
            ▶
          </div>
        </div>
      </div>
      <div className="tp-foot" style={{ background: p.panelStrong, borderColor: p.line }}>
        <span style={{ background: p.panelSoft, borderColor: p.line, color: p.text }}>→ السابق</span>
        <small style={{ color: p.muted }}>2 / 3</small>
        <span style={{ background: p.accent, borderColor: p.accent, color: p.accentContrast }}>التالي ←</span>
      </div>
    </div>
  );
}

/** Ready-made color pairs; the active one is marked when both colors match. */
export function ThemePresets({
  background,
  accent,
  onSelect
}: {
  background: string;
  accent: string;
  onSelect: (background: string, accent: string) => void;
}) {
  return (
    <div className="theme-presets">
      {THEME_PRESETS.map((preset) => {
        const active = preset.background === background.toLowerCase() && preset.accent === accent.toLowerCase();
        return (
          <button
            key={preset.id}
            type="button"
            className={`theme-preset${active ? " active" : ""}`}
            aria-pressed={active}
            onClick={() => onSelect(preset.background, preset.accent)}
          >
            <span className="theme-swatch" style={{ background: preset.background }}>
              <i style={{ background: preset.accent }} />
            </span>
            {preset.name}
          </button>
        );
      })}
    </div>
  );
}
