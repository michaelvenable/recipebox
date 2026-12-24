import { Instant } from "./instant.js";
import { RecipeName } from "./recipe-name.js";
import type { Recipe } from "./recipe.js";
import { withSymbols } from "./symbols.js";
import { Tag } from "./tag.js";
import type { TextEntry } from "./text-entry.js";
import { collateText, compareText, containsText } from "./text.js";

/**
 * The recipe list, filtered (REC-8, REC-9, REC-13): recipes whose name matches `name` and that have every picked tag,
 * sorted by name. No name and no tags returns every recipe. Deleted recipes are skipped (REC-6).
 *
 * Picked tags are read like tag input (trimmed, lowercased, NFC), so "Dinner " picks "dinner". A picked text that isn't a
 * valid tag (blank or too long) can't be on any recipe, so no recipe has all picked tags and the result is empty.
 */
export function findRecipes(recipes: readonly Recipe[], by: { name?: string; tags?: readonly string[] }): Recipe[] {
  const hasPickedTags = hasAllTags(by.tags ?? []);
  const term = by.name ?? "";
  return sortByName(recipes.filter((r) => !r.isDeleted && r.content.name.matches(term) && hasPickedTags(r)));
}

/**
 * Whether a recipe has every picked tag: the tag filter of the recipe list (REC-13) and of "haven't made in a while" (COOK-9).
 * Picked tags are read like tag input (trimmed, lowercased, NFC). A picked text that isn't a valid tag can't be on any recipe,
 * so then no recipe matches. No picked tags matches every recipe.
 *
 * The app lets a user pick at most one tag (REC-13, COOK-9); that is how the chips behave, so the client keeps it. A list is
 * still taken because the API's `tags` is comma-separated (docs/api.md), and with one tag "every picked tag" is that tag.
 */
export function hasAllTags(picked: readonly string[]): (recipe: Recipe) => boolean {
  const parsed = picked.map((t) => Tag.create(t));
  if (parsed.some((p) => !p.ok)) return () => false;
  const tags = parsed.flatMap((p) => (p.ok ? [p.value] : []));
  return (recipe) => tags.every((wanted) => recipe.tags.some((t) => t.equals(wanted)));
}

/**
 * Every tag on at least one recipe, with how many recipes have it, alphabetically (REC-13, X-13). Deleted recipes don't
 * count (REC-6), so a tag whose last recipe is deleted or loses it simply disappears; there is no tag list to keep in sync.
 */
export function tagsInUse(recipes: readonly Recipe[]): { tag: Tag; count: number }[] {
  const counts = new Map<string, { tag: Tag; count: number }>();
  for (const r of recipes) {
    if (r.isDeleted) continue;
    for (const tag of r.tags) {
      const entry = counts.get(tag.value);
      if (entry === undefined) counts.set(tag.value, { tag, count: 1 });
      else entry.count += 1;
    }
  }
  return [...counts.values()].sort((a, b) => Tag.compare(a.tag, b.tag));
}

/**
 * Tags in use on other recipes that contain the typed text, ignoring case and accents (REC-12, X-13), alphabetically.
 * Tags `forRecipe` already has are left out. With `forRecipe` undefined (a recipe not yet created), every recipe counts as
 * another recipe and only the typed text matters. Deleted recipes are skipped (REC-6).
 */
export function suggestTags(recipes: readonly Recipe[], forRecipe: Recipe | undefined, typed: string): Tag[] {
  const term = typed.normalize("NFC").trim();
  const others = forRecipe === undefined ? recipes : recipes.filter((r) => !r.id.equals(forRecipe.id));
  const own = forRecipe?.tags ?? [];
  return tagsInUse(others)
    .map((entry) => entry.tag)
    .filter((tag) => containsText(tag.value, term) && !own.some((t) => t.equals(tag)));
}

/** Deleted recipes only, most recently deleted first (REC-14). */
export function trashContents(recipes: readonly Recipe[]): Recipe[] {
  return recipes
    .flatMap((r) => (r.deletedAt === undefined ? [] : [{ recipe: r, deletedAt: r.deletedAt }]))
    .sort((a, b) => Instant.compare(b.deletedAt, a.deletedAt))
    .map((entry) => entry.recipe);
}

/**
 * The "to make" list (PLAN-3): recipes on the list, oldest added first; recipes added at the same moment by name (REC-8,
 * X-13). Deleted recipes are skipped (REC-6, PLAN-6).
 */
export function toMakeList(recipes: readonly Recipe[]): Recipe[] {
  return sortByName(recipes.filter((r) => !r.isDeleted))
    .flatMap((r) => (r.addedToMakeListAt === undefined ? [] : [{ recipe: r, addedAt: r.addedToMakeListAt }]))
    .sort((a, b) => Instant.compare(a.addedAt, b.addedAt))
    .map((entry) => entry.recipe);
}

/**
 * One line of the shopping list (PLAN-8): an ingredient as entered, the recipe it comes from, and the name of its group in that
 * recipe when it is in a named one (REC-28); none for the unnamed group or a recipe without headings.
 */
export interface ShoppingItem {
  ingredient: TextEntry;
  recipe: Recipe;
  group?: string;
}

/**
 * The shopping list (PLAN-8): every ingredient of every recipe on the to-make list, in one list sorted alphabetically (X-13).
 * The order is by the text as shown, with fraction and degree symbols (REC-27), so "2 1/2 cups" sorts as "2½ cups"; the
 * ingredient itself stays as entered. Ingredients are free text, so they are never combined: the same text in two recipes
 * appears twice, ordered by recipe name. "The same" is as X-13 sorts, on the shown text: texts differing only in case or
 * accents, such as "Eggs" and "eggs", count as equal here, and so do "2 1/2 cups" and "2-1/2 cups".
 * Prep entries and steps are not included. Deleted recipes are skipped, as on the list (REC-6, PLAN-6). Recipes with the same
 * name fall back to their id, so the order is the same on every request.
 *
 * Group headings are not items (REC-28, PLAN-8); an ingredient in a named group carries the group's name. The same text twice
 * in one recipe, as in two groups, keeps the recipe's order: the sort is stable and nothing after the recipe tells them apart.
 */
export function shoppingList(recipes: readonly Recipe[]): ShoppingItem[] {
  return toMakeList(recipes)
    .flatMap((recipe) =>
      recipe.content.ingredientGroups.flatMap(({ name, ingredients }) =>
        ingredients.map((ingredient): ShoppingItem =>
          name === undefined ? { ingredient, recipe } : { ingredient, recipe, group: name },
        ),
      ),
    )
    .sort(
      (a, b) =>
        collateText(withSymbols(a.ingredient.value), withSymbols(b.ingredient.value)) ||
        RecipeName.compare(a.recipe.content.name, b.recipe.content.name) ||
        compareText(a.recipe.id.value, b.recipe.id.value),
    );
}

/** By name, ignoring case and accents (REC-8, X-13). Returns a new array. */
export function sortByName(recipes: readonly Recipe[]): Recipe[] {
  return [...recipes].sort((a, b) => RecipeName.compare(a.content.name, b.content.name));
}
