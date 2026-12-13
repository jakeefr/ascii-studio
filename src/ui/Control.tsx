import { useState, useEffect, useRef } from "react";
import type { Control as Definition, ParamValue } from "../shared/catalog.js";
import { Slider } from "./primitives/slider.js";
export function Control({
  control: c,
  value,
  onChange,
}: {
  control: Definition;
  value: ParamValue;
  onChange: (v: ParamValue) => void;
}) {
  const [draft, setDraft] = useState(value),
    drag = useRef(false),
    last = useRef(0),
    sent = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!drag.current) setDraft(value);
  }, [value]);
  if (c.type === "toggle")
    return (
      <label className="toggle-line">
        <span>{c.label}</span>
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="toggle-visual" />
      </label>
    );
  if (c.type === "select")
    return (
      <label className="select-line">
        <span>{c.label}</span>
        <select
          aria-label={c.label}
          value={String(value)}
          onChange={(e) => onChange(e.target.value)}
        >
          {c.options?.map((o) => (
            <option key={o} value={o}>
              {c.optionLabels?.[o] ?? o.charAt(0).toUpperCase() + o.slice(1)}
            </option>
          ))}
        </select>
      </label>
    );
  if (c.type === "color")
    return (
      <label className="color-line">
        <span>{c.label}</span>
        <div>
          <input
            type="color"
            aria-label={c.label}
            value={String(value)}
            onChange={(e) => onChange(e.target.value)}
          />
          <code>{String(value).toUpperCase()}</code>
        </div>
      </label>
    );
  if (c.type === "text")
    return (
      <label className="field">
        <span>{c.label}</span>
        <input
          aria-label={c.label}
          value={String(draft)}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => {
            if (c.key === "edgeSet" && !e.currentTarget.checkValidity()) {
              setDraft(value);
              return;
            }
            onChange(draft);
          }}
          pattern={c.key === "edgeSet" ? ".{4,5}" : undefined}
          required={c.key === "edgeSet"}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          maxLength={128}
        />
        {c.key === "edgeSet" && (
          <small>
            Use 4 or 5 symbols in order. Vertical, rising, horizontal, falling,
            then optional low horizontal.
          </small>
        )}
      </label>
    );
  return (
    <div className="range-field">
      <div>
        <label>{c.label}</label>
        <output>{Math.round(Number(draft) * 100) / 100}</output>
      </div>
      <Slider
        className="pebble-slider"
        aria-label={c.label}
        min={c.min}
        max={c.max}
        step={c.step ?? 1}
        value={[Number(draft)]}
        onValueChange={([v]) => {
          drag.current = true;
          setDraft(v);
          if (Date.now() - last.current > 180) {
            last.current = Date.now();
            sent.current = v;
            onChange(v);
          }
        }}
        onValueCommit={([v]) => {
          drag.current = false;
          setDraft(v);
          if (sent.current !== v) onChange(v);
          sent.current = undefined;
        }}
      />
    </div>
  );
}
