import { useId } from "react";
import { hasGroupHeadings, ingredientGroups } from "@recipebox/shared";
import { type EntryField, entryLines } from "./recipe-form.js";

const TITLES: Record<EntryField, string> = { ingredients: "Ingredients", prep: "Prep", steps: "Steps" };

/** REC-27: the text is saved and edited as typed; the recipe shows it with symbols. */
const SYMBOLS_HINT = "On the recipe, 1/2 shows as ½ and 350 deg as 350°.";

/** REC-28: under the Ingredients box only; prep entries and steps have no groups. */
const GROUPS_HINT = "A line ending in a colon, like Filling:, starts a group.";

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
 * (X-13). Fractions and degrees stay as typed here; the hint says how the recipe shows them (REC-27). Under the Ingredients
 * box, a second hint says how to start a group, and the groups read so far are listed while there is a heading (REC-28).
 */
export function EntriesField({ field, value, onChange, errors }: EntriesFieldProps) {
  const id = useId();
  const lines = entryLines(value);
  const rows = Math.max(MIN_ROWS, lines.length + 1);
  const hints = field === "ingredients" ? `${id}-${field}-hint ${id}-${field}-groups-hint` : `${id}-${field}-hint`;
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
        aria-describedby={errors !== undefined ? `${id}-${field}-error ${hints}` : hints}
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
      {field === "ingredients" && (
        <>
          <p id={`${id}-${field}-groups-hint`} className="field-hint">
            {GROUPS_HINT}
          </p>
          {hasGroupHeadings(lines) && <GroupsRead lines={lines} />}
        </>
      )}
    </div>
  );
}

/**
 * The groups the Ingredients box reads as the editor types (REC-28), each with its number of ingredients: "Dough · 8", the
 * unnamed group first as "No heading · 2" when it has ingredients. A heading with none shows 0, which saving will refuse.
 */
function GroupsRead({ lines }: { lines: readonly string[] }) {
  return (
    <ul className="entry-groups" aria-label="Ingredient groups">
      {ingredientGroups(lines).map((group, position) => (
        <li key={position}>
          {group.name ?? "No heading"} · {group.ingredients.length}
        </li>
      ))}
    </ul>
  );
}
