// REC-28 for the client, which can't import the domain: a copy of packages/domain/src/ingredient-groups.ts, the domain's rule,
// which the server validates recipes and groups the shopping list by (PLAN-8). Change both together;
// packages/server/test/ingredient-groups-agree.test.ts checks they agree, so the recipe view and the form read the same groups
// the domain does.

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

/** An ingredient in its group: the entry, and its position among all the entries, headings and blank lines included. */
export interface GroupedIngredient {
  text: string;
  index: number;
}

/** One group of ingredients (REC-28): its name, or none for the ingredients before the first heading. */
export interface IngredientGroup {
  name: string | undefined;
  /** In the order entered (REC-3); headings are never among them. */
  ingredients: GroupedIngredient[];
}

/**
 * Ingredient entries in their groups, in order (REC-28). Ingredients before the first heading form a group with no name, left
 * out when there are none. Every heading starts a group, even one with no ingredients after it (the form lists it with 0).
 * Blank entries are skipped (REC-2); entries are kept as given.
 */
export function ingredientGroups(entries: readonly string[]): IngredientGroup[] {
  const groups: IngredientGroup[] = [];
  let current: IngredientGroup | undefined;
  entries.forEach((text, index) => {
    if (text.trim().length === 0) return;
    const name = groupHeading(text);
    if (name !== undefined) {
      current = { name, ingredients: [] };
      groups.push(current);
    } else {
      if (current === undefined) {
        current = { name: undefined, ingredients: [] };
        groups.push(current);
      }
      current.ingredients.push({ text, index });
    }
  });
  return groups;
}

/** Whether any entry is a group heading: then the recipe view shows a card per group (REC-28). */
export function hasGroupHeadings(entries: readonly string[]): boolean {
  return entries.some((text) => groupHeading(text) !== undefined);
}
