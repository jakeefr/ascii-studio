import { useEffect, useState } from "react";
import { api, fileBase64 } from "./api.js";
import type { StudioState } from "./state.js";
type Font = { id: string; name: string; family: string };
export function FontPicker({
  s,
  value,
  onChange,
  builtins = [],
  label = "Typeface",
}: {
  s: StudioState;
  value: string;
  onChange: (value: string) => void;
  builtins?: string[];
  label?: string;
}) {
  const [fonts, setFonts] = useState<Font[]>([]);
  useEffect(() => {
    void api<Font[]>("/fonts")
      .then(setFonts)
      .catch((e) => s.notice(e.message));
  }, []);
  return (
    <div className="font-picker">
      <label className="select-line">
        {label}
        <select
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          {!builtins.length && (
            <option value="none">Choose uploaded font</option>
          )}
          {value.startsWith("FormFont-") &&
            !fonts.some((f) => f.family === value) && (
              <option value={value}>Saved uploaded font</option>
            )}
          {builtins.map((font) => (
            <option key={font} value={font}>
              {font}
            </option>
          ))}
          {fonts.map((font) => (
            <option key={font.id} value={font.family}>
              {font.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Upload font
        <input
          aria-label="Upload font"
          type="file"
          accept=".ttf,.otf,.woff,.woff2"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
              if (file.size > 20e6)
                throw Error("Choose a font smaller than20MB");
              const font = await api<Font>("/fonts", {
                name: file.name,
                base64: await fileBase64(file),
              });
              setFonts((fs) => [font, ...fs.filter((f) => f.id !== font.id)]);
              onChange(font.family);
              s.notice("Font retained on this PC.");
            } catch (e) {
              s.notice((e as Error).message);
            }
          }}
        />
      </label>
    </div>
  );
}
