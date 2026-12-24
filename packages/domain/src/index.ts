// Public exports of the domain package. See docs/domain-model.md for the design.
export type { DomainError } from "./errors.js";
export { fail, ok, type Result } from "./result.js";
export { Instant } from "./instant.js";
export { Minutes, MAX_MINUTES, MIN_MINUTES } from "./minutes.js";
export { PhotoRef } from "./photo-ref.js";
export { RecipeContent, MAX_TAGS, type IngredientGroup, type RecipeContentInput } from "./recipe-content.js";
export { groupHeading } from "./ingredient-groups.js";
export { Recipe, TRASH_RETENTION_DAYS, type RecipeNoteSnapshot, type RecipeSnapshot } from "./recipe.js";
export { MAX_NOTE_LENGTH, MAX_NOTES, Note, NoteId, NoteText } from "./note.js";
export { RecipeId } from "./recipe-id.js";
export { RecipeName, MAX_NAME_LENGTH } from "./recipe-name.js";
export { Servings, MAX_SERVINGS, MIN_SERVINGS } from "./servings.js";
export { Tag, MAX_TAG_LENGTH } from "./tag.js";
export { TextEntry, MAX_ENTRY_LENGTH } from "./text-entry.js";
export { withSymbols } from "./symbols.js";
export {
  findRecipes,
  shoppingList,
  suggestTags,
  tagsInUse,
  toMakeList,
  trashContents,
  type ShoppingItem,
} from "./finding.js";
export { orderForRediscovery } from "./rediscovery.js";
export {
  ShoppingListLink,
  ShareToken,
  LINK_DAYS,
  type ShoppingListLinkSnapshot,
} from "./shopping-list-link.js";
export {
  ImportId,
  importedRecipe,
  IMPORT_MINUTES,
  RecipeImport,
  type ImportStatus,
  type ReadRecipe,
  type RecipeImportSnapshot,
} from "./recipe-import.js";
