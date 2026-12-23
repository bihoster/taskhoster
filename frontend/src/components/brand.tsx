export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export const PRESET_PALETTES: { name: string; primary: string; secondary: string }[] = [
  { name: "Padrão", primary: "#1E3A6B", secondary: "#5B9BD5" },
  { name: "Grafite", primary: "#1F2937", secondary: "#6B7280" },
  { name: "Esmeralda", primary: "#065F46", secondary: "#10B981" },
  { name: "Vinho", primary: "#7F1D1D", secondary: "#F87171" },
  { name: "Roxo", primary: "#4C1D95", secondary: "#A78BFA" },
  { name: "Laranja", primary: "#9A3412", secondary: "#FB923C" },
];

export function normalizeHex(value: string): string {
  let v = value.trim();
  if (!v.startsWith("#")) v = `#${v}`;
  return v;
}

export const sameColor = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Cor com seletor e campo de código. O rótulo aponta para o campo de código; o seletor tem nome próprio. */
export function ColorField({
  id,
  label,
  color,
  hexInput,
  valid,
  onPick,
  onHexChange,
}: {
  id: string;
  label: string;
  color: string;
  hexInput: string;
  valid: boolean;
  onPick: (value: string) => void;
  onHexChange: (value: string) => void;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className={`color-field ${!valid ? "color-field-invalid" : ""}`}>
        <input type="color" value={color} aria-label={`Escolher ${label.toLowerCase()}`} onChange={(e) => onPick(e.target.value)} />
        <input
          id={id}
          className="color-field-hex"
          value={hexInput}
          onChange={(e) => onHexChange(e.target.value)}
          maxLength={7}
          spellCheck={false}
          aria-invalid={!valid}
        />
      </div>
      {!valid && (
        <span className="field-error" role="alert">
          Use o formato #RRGGBB
        </span>
      )}
    </div>
  );
}
