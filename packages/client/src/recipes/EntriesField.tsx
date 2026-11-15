import { useId } from "react";
import { type EntryField, entryLines } from "./recipe-form.js";

const TITLES: Record<EntryField, string> = { ingredients: "Ingredients", prep: "Prep", steps: "Steps" };

/** REC-27: the text is saved and edited as typed; the recipe shows it with symbols. */
const SYMBOLS_HINT = "On the recipe, 1/2 shows as ½ and 350 deg as 350°.";

/** Never shorter than this many rows, so there is room to type on a phone (X-3). */
const MIN_ROWS = 5;

interface EntriesFieldProps {
  field: EntryField;
  value: string;
  onChange: (value: string) => void;
  /** The messages for this list, each naming its line when it is about one entry (recipe-form.ts, formErrors). */
  errors: readonly string[] | undefined;
}

/**
 * Ingredients, prep or steps typed in one box, one entry per line (REC-21). Enter starts a new line, so a new entry. The box
 * gains a row per entry, and the editor can drag it taller or shorter (styles.css); once dragged, the dragged height stays. The
 * length of each entry is the server's to check: a browser's maxlength counts UTF-16 units, not characters as a person sees them
 * (X-13). Fractions and degrees stay as typed here; the hint says how the recipe shows them (REC-27).
 */
export function EntriesField({ field, value, onChange, errors }: EntriesFieldProps) {
  const id = useId();
  const rows = Math.max(MIN_ROWS, entryLines(value).length + 1);
  return (
    <div className="field">
      <label htmlFor={`${id}-${field}`} className="field-title">
        {TITLES[field]}
      </label>
      <textarea
        id={`${id}-${field}`}
        className="text-input text-area entries-input"
        rows={rows}
        enterKeyHint="enter"
        value={value}
        aria-invalid={errors !== undefined || undefined}
        aria-describedby={errors !== undefined ? `${id}-${field}-error ${id}-${field}-hint` : `${id}-${field}-hint`}
        onChange={(event) => onChange(event.target.value)}
      />
      {errors !== undefined && (
        <p id={`${id}-${field}-error`} className="field-error">
          {errors.join(" ")}
        </p>
      )}
      <p id={`${id}-${field}-hint`} className="field-hint">
        {SYMBOLS_HINT}
      </p>
    </div>
  );
}
