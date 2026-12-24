// REC-28: a recipe's ingredients can be split into named groups by heading lines typed among them, such as "Filling:". A heading
// is stored as typed, as one of the ingredient entries; this works out which entries are headings and which group each
// ingredient is in. A copy of this rule is in packages/shared/src/ingredient-groups.ts for the client, which can't import the
// domain; packages/server/test/ingredient-groups-agree.test.ts checks the two agree.

/**
 * The group name if `text` is a group heading, otherwise undefined (REC-28): a line ending in a colon with text before it,
 * named by that text, trimmed. `"  Filling :  "` is a heading named "Filling"; `":"` and `"Serve with: rice"` are ingredients.
 */
export function groupHeading(text: string): string | undefined {
  const line = text.trim();
  if (!line.endsWith(":")) return undefined;
  const name = line.slice(0, -1).trim();
  return name.length > 0 ? name : undefined;
}

/** One group of a recipe's ingredients (REC-28): its name, or none for the ingredients before the first heading. */
export interface Grouped<T> {
  name: string | undefined;
  /** The heading that starts the group; undefined for the unnamed group. */
  heading: T | undefined;
  /** In the order entered (REC-3); headings are never among them. */
  ingredients: T[];
}

/**
 * Splits ingredient entries into groups, in order (REC-28). Ingredients before the first heading form a group with no name,
 * left out when there are none. Every heading starts a group, even one with no ingredients after it: whether that is allowed is
 * for the caller to decide. Blank entries are skipped (REC-2).
 */
export function groupByHeadings<T>(items: readonly T[], textOf: (item: T) => string): Grouped<T>[] {
  const groups: Grouped<T>[] = [];
  let current: Grouped<T> | undefined;
  for (const item of items) {
    const text = textOf(item);
    if (text.trim().length === 0) continue;
    const name = groupHeading(text);
    if (name !== undefined) {
      current = { name, heading: item, ingredients: [] };
      groups.push(current);
    } else {
      if (current === undefined) {
        current = { name: undefined, heading: undefined, ingredients: [] };
        groups.push(current);
      }
      current.ingredients.push(item);
    }
  }
  return groups;
}
