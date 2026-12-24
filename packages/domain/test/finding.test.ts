import { describe, expect, it } from "vitest";
import {
  findRecipes,
  Instant,
  Recipe,
  RecipeId,
  shoppingList,
  suggestTags,
  tagsInUse,
  toMakeList,
  trashContents,
  type RecipeContentInput,
} from "../src/index.js";
import { valueOf } from "./helpers.js";

let nextId = 0;
const at = (iso: string) => valueOf(Instant.fromIso(iso));
const CREATED = at("2026-09-01T12:00:00Z");
function recipe(name: string, tags: string[] = [], content: Partial<RecipeContentInput> = {}): Recipe {
  nextId += 1;
  const id = valueOf(RecipeId.create(`00000000-0000-4000-8000-${String(nextId).padStart(12, "0")}`));
  return valueOf(Recipe.create(id, { name, ingredients: ["Something"], steps: ["Cook it."], tags, ...content }, CREATED));
}
function deleted(r: Recipe, iso = "2026-10-01T12:00:00Z"): Recipe {
  r.delete(at(iso));
  return r;
}
const names = (recipes: readonly Recipe[]) => recipes.map((r) => r.content.name.value);
const tagCounts = (entries: { tag: { value: string }; count: number }[]) =>
  entries.map((e) => [e.tag.value, e.count] as const);
const values = (tags: readonly { value: string }[]) => tags.map((t) => t.value);

/** The recipes A [dinner, quick], B [dinner], C [quick] from the REC-13 examples. */
function abc() {
  return { a: recipe("A", ["dinner", "quick"]), b: recipe("B", ["dinner"]), c: recipe("C", ["quick"]) };
}

describe("REC-8 list", () => {
  it("returns every recipe sorted by name, ignoring case and accents, when nothing is picked", () => {
    const recipes = [recipe("Zucchini Bread"), recipe("Éclair"), recipe("apple pie")];
    expect(names(findRecipes(recipes, {}))).toEqual(["apple pie", "Éclair", "Zucchini Bread"]);
  });

  it("treats an empty name and an empty tag list as nothing picked", () => {
    const recipes = [recipe("Zucchini Bread"), recipe("Éclair"), recipe("apple pie")];
    expect(names(findRecipes(recipes, { name: "", tags: [] }))).toEqual(["apple pie", "Éclair", "Zucchini Bread"]);
  });
});

describe("REC-9 search by name", () => {
  const recipes = () => [recipe("Chicken Tikka"), recipe("Chickpea Curry"), recipe("Beef Stew"), recipe("Crème Brûlée")];

  it('finds "chick" anywhere in the name', () => {
    expect(names(findRecipes(recipes(), { name: "chick" }))).toEqual(["Chicken Tikka", "Chickpea Curry"]);
  });

  it('ignores case and surrounding whitespace: "TIKKA " finds Chicken Tikka', () => {
    expect(names(findRecipes(recipes(), { name: "TIKKA " }))).toEqual(["Chicken Tikka"]);
  });

  it('ignores accents: "creme" finds Crème Brûlée', () => {
    expect(names(findRecipes(recipes(), { name: "creme" }))).toEqual(["Crème Brûlée"]);
  });

  it("finds the term in the middle of the name", () => {
    expect(names(findRecipes(recipes(), { name: "stew" }))).toEqual(["Beef Stew"]);
  });

  it("shows all recipes for a blank term", () => {
    expect(names(findRecipes(recipes(), { name: "   " }))).toEqual([
      "Beef Stew",
      "Chicken Tikka",
      "Chickpea Curry",
      "Crème Brûlée",
    ]);
  });

  it("keeps the REC-8 sort order", () => {
    const list = [recipe("chickpea Curry"), recipe("Chicken Tikka"), recipe("Éclair chick")];
    expect(names(findRecipes(list, { name: "chick" }))).toEqual(["Chicken Tikka", "chickpea Curry", "Éclair chick"]);
  });

  it("returns nothing when nothing matches", () => {
    expect(findRecipes(recipes(), { name: "pizza" })).toEqual([]);
  });
});

describe("REC-13 filter by a tag", () => {
  it("spec example: pick dinner, then quick: with only quick picked, A [dinner, quick], B [dinner], C [quick] gives A, C", () => {
    const { a, b, c } = abc();
    expect(names(findRecipes([c, b, a], { tags: ["dinner"] }))).toEqual(["A", "B"]);
    expect(names(findRecipes([c, b, a], { tags: ["quick"] }))).toEqual(["A", "C"]);
  });

  it("spec example: pick quick, then quick again: with nothing picked, every recipe A, B, C", () => {
    const { a, b, c } = abc();
    expect(names(findRecipes([c, b, a], { tags: [] }))).toEqual(["A", "B", "C"]);
    expect(names(findRecipes([c, b, a], {}))).toEqual(["A", "B", "C"]);
  });

  it("with several tags, as GET /recipes still accepts them (docs/api.md), keeps recipes with all of them", () => {
    const { a, b, c } = abc();
    expect(names(findRecipes([c, b, a], { tags: ["dinner", "quick"] }))).toEqual(["A"]);
  });

  it('filter "dinner" and search "b" gives B: a recipe must match both', () => {
    const { a, b, c } = abc();
    expect(names(findRecipes([a, b, c], { name: "b", tags: ["dinner"] }))).toEqual(["B"]);
  });

  it("reads picked tags like tag input: trimmed, lowercased and NFC", () => {
    const { a, b, c } = abc();
    expect(names(findRecipes([a, b, c], { tags: [" Dinner "] }))).toEqual(["A", "B"]);
    const cafe = recipe("Coffee", ["café"]); // precomposed é
    expect(names(findRecipes([cafe], { tags: ["café"] }))).toEqual(["Coffee"]); // e + combining accent
  });

  it("does not ignore accents in tags: épicé and epice are different tags (domain-model.md)", () => {
    const spicy = recipe("Curry", ["épicé"]);
    expect(findRecipes([spicy], { tags: ["epice"] })).toEqual([]);
  });

  it("treats the same tag picked twice as one", () => {
    const { a, b, c } = abc();
    expect(names(findRecipes([a, b, c], { tags: ["dinner", "Dinner"] }))).toEqual(["A", "B"]);
  });

  it("gives no recipes for a tag no recipe has", () => {
    const { a, b, c } = abc();
    expect(findRecipes([a, b, c], { tags: ["dessert"] })).toEqual([]);
  });

  it("gives no recipes for a picked text that isn't a valid tag (blank or too long), since no recipe can have it", () => {
    const { a, b, c } = abc();
    expect(findRecipes([a, b, c], { tags: ["  "] })).toEqual([]);
    expect(findRecipes([a, b, c], { tags: ["dinner", "x".repeat(31)] })).toEqual([]);
  });

  it("lists every tag in use, alphabetically, with its recipe count", () => {
    const { a, b, c } = abc();
    const spicy = recipe("Curry", ["zucchini", "épicé", "apple"]);
    expect(tagCounts(tagsInUse([a, b, c, spicy]))).toEqual([
      ["apple", 1],
      ["dinner", 2],
      ["épicé", 1],
      ["quick", 2],
      ["zucchini", 1],
    ]);
  });

  it('remove "quick" from A and C: "quick" is no longer in use', () => {
    const { a, b, c } = abc();
    valueOf(a.removeTag("quick"));
    valueOf(c.removeTag("quick"));
    expect(tagCounts(tagsInUse([a, b, c]))).toEqual([["dinner", 2]]);
  });

  it("lists no tags when no recipe has any", () => {
    expect(tagsInUse([recipe("Plain")])).toEqual([]);
    expect(tagsInUse([])).toEqual([]);
  });
});

describe("REC-12 tag suggestions", () => {
  it("offers tags used on other recipes that contain the typed text, alphabetically", () => {
    const editing = recipe("New");
    const others = [recipe("Cake", ["desserts", "baking"]), recipe("Pie", ["dessert"]), recipe("Soup", ["dinner"])];
    expect(values(suggestTags([...others, editing], editing, "des"))).toEqual(["dessert", "desserts"]);
  });

  it("matches anywhere in the tag, ignoring case, accents and surrounding whitespace (X-13)", () => {
    const editing = recipe("New");
    const others = [recipe("Curry", ["épicé"]), recipe("Cake", ["gâteau"]), recipe("Soup", ["dinner"])];
    expect(values(suggestTags(others, editing, " PICE "))).toEqual(["épicé"]);
    expect(values(suggestTags(others, editing, "ATE"))).toEqual(["gâteau"]);
  });

  it("does not offer tags the recipe already has", () => {
    const editing = recipe("New", ["dessert"]);
    const others = [recipe("Cake", ["desserts", "dessert"])];
    expect(values(suggestTags([...others, editing], editing, "dess"))).toEqual(["desserts"]);
  });

  it("offers each tag once, however many recipes have it", () => {
    const editing = recipe("New");
    const others = [recipe("Cake", ["quick"]), recipe("Pie", ["quick"])];
    expect(values(suggestTags(others, editing, "qu"))).toEqual(["quick"]);
  });

  it("only offers tags from other recipes", () => {
    const editing = recipe("New", ["quick"]);
    valueOf(editing.removeTag("quick"));
    const other = recipe("Cake", ["baking"]);
    // A stale copy of the recipe being edited (same id) still carrying a tag doesn't count as another recipe.
    const staleCopy = Recipe.fromSnapshot({ ...editing.toSnapshot(), tags: ["quick"] });
    expect(values(suggestTags([staleCopy, other], editing, "q"))).toEqual([]);
  });

  it("offers nothing when no tag contains the typed text", () => {
    const editing = recipe("New");
    expect(suggestTags([recipe("Cake", ["baking"])], editing, "zz")).toEqual([]);
  });

  it("offers every tag in use on other recipes before anything is typed", () => {
    const editing = recipe("New", ["dessert"]);
    const others = [recipe("Cake", ["baking"]), recipe("Pie", ["dessert"])];
    expect(values(suggestTags([...others, editing], editing, ""))).toEqual(["baking"]);
  });

  it("treats whitespace-only input as nothing typed", () => {
    const editing = recipe("New", ["dessert"]);
    const others = [recipe("Cake", ["baking"]), recipe("Pie", ["dessert"])];
    expect(values(suggestTags([...others, editing], editing, "   "))).toEqual(["baking"]);
  });

  it("with nothing typed, still leaves out the recipe's own tags and tags only on deleted recipes (REC-6)", () => {
    const editing = recipe("New", ["dessert", "quick"]);
    const others = [
      recipe("Cake", ["baking", "dessert"]),
      deleted(recipe("Tikka", ["spicy"])),
      deleted(recipe("Stew", ["baking"])),
    ];
    expect(values(suggestTags([...others, editing], editing, ""))).toEqual(["baking"]);
  });
});

describe("REC-12 tag suggestions for a recipe not yet created", () => {
  it("offers every tag in use that contains the typed text, alphabetically", () => {
    const all = [recipe("Cake", ["desserts", "baking"]), recipe("Pie", ["dessert"]), recipe("Soup", ["dinner"])];
    expect(values(suggestTags(all, undefined, "des"))).toEqual(["dessert", "desserts"]);
  });

  it("leaves nothing out before anything is typed, except tags only on deleted recipes (REC-6)", () => {
    const all = [recipe("Cake", ["baking", "dessert"]), recipe("Pie", ["quick"]), deleted(recipe("Tikka", ["spicy"]))];
    expect(values(suggestTags(all, undefined, ""))).toEqual(["baking", "dessert", "quick"]);
    expect(values(suggestTags(all, undefined, "  "))).toEqual(["baking", "dessert", "quick"]);
  });

  it("offers each tag once and ignores case and accents in the typed text (X-13)", () => {
    const all = [recipe("Curry", ["épicé"]), recipe("Chili", ["épicé"])];
    expect(values(suggestTags(all, undefined, "PICE"))).toEqual(["épicé"]);
  });
});

describe("PLAN-3 the to-make list", () => {
  function added(r: Recipe, iso: string): Recipe {
    valueOf(r.addToMakeList(at(iso)));
    return r;
  }

  it("lists recipes on the list, oldest added first", () => {
    const newest = added(recipe("Apple Pie"), "2026-10-20T12:00:00Z");
    const oldest = added(recipe("Zucchini Bread"), "2026-09-01T12:00:00Z");
    const middle = added(recipe("Mango Lassi"), "2026-10-01T12:00:00Z");
    const notOnList = recipe("Beef Stew");
    expect(names(toMakeList([newest, notOnList, oldest, middle]))).toEqual(["Zucchini Bread", "Mango Lassi", "Apple Pie"]);
  });

  it("lists recipes added at the same moment by name, ignoring case and accents (X-13)", () => {
    const same = "2026-10-01T12:00:00Z";
    const list = [added(recipe("Zebra Cake"), same), added(recipe("éclair"), same), added(recipe("Apple Pie"), same)];
    expect(names(toMakeList(list))).toEqual(["Apple Pie", "éclair", "Zebra Cake"]);
  });

  it("keeps the original added time when a recipe is added twice (PLAN-2)", () => {
    const padThai = added(recipe("Pad Thai"), "2026-09-01T12:00:00Z");
    const curry = added(recipe("Curry"), "2026-10-01T12:00:00Z");
    added(padThai, "2026-10-20T12:00:00Z");
    expect(names(toMakeList([curry, padThai]))).toEqual(["Pad Thai", "Curry"]);
  });

  it("leaves out deleted recipes (REC-6, PLAN-6) and cooked ones (PLAN-5)", () => {
    const kept = added(recipe("Kept"), "2026-10-01T12:00:00Z");
    const gone = deleted(added(recipe("Gone"), "2026-09-01T12:00:00Z"));
    const cooked = added(recipe("Cooked"), "2026-09-02T12:00:00Z");
    valueOf(cooked.markCooked(at("2026-10-02T12:00:00Z")));
    expect(names(toMakeList([gone, cooked, kept]))).toEqual(["Kept"]);
  });

  it("is empty when no recipe is on the list", () => {
    expect(toMakeList([recipe("Beef Stew")])).toEqual([]);
    expect(toMakeList([])).toEqual([]);
  });
});

describe("PLAN-8 shopping list", () => {
  const planned = (name: string, content: Partial<RecipeContentInput>, iso = "2026-10-01T12:00:00Z"): Recipe => {
    const r = recipe(name, [], content);
    valueOf(r.addToMakeList(at(iso)));
    return r;
  };
  const rows = (items: ReturnType<typeof shoppingList>) =>
    items.map((i) => [i.ingredient.value, i.recipe.content.name.value] as const);

  it("spec example: one A–Z list, the same ingredient twice ordered by recipe name", () => {
    const shakshuka = planned("Shakshuka", { ingredients: ["6 eggs", "1 can tomatoes"] }, "2026-09-01T12:00:00Z");
    const chili = planned("Chili", { ingredients: ["1 can tomatoes", "500 g beef mince"] }, "2026-10-01T12:00:00Z");
    expect(rows(shoppingList([shakshuka, chili]))).toEqual([
      ["1 can tomatoes", "Chili"],
      ["1 can tomatoes", "Shakshuka"],
      ["500 g beef mince", "Chili"],
      ["6 eggs", "Shakshuka"],
    ]);
  });

  it("sorts ignoring case and accents (X-13)", () => {
    const r = planned("Dessert", { ingredients: ["Zest of 1 lemon", "éclair glaze", "butter", "Apples"] });
    expect(rows(shoppingList([r])).map(([text]) => text)).toEqual(["Apples", "butter", "éclair glaze", "Zest of 1 lemon"]);
  });

  it("orders identical ingredients by recipe name ignoring case and accents, then by recipe id for equal names", () => {
    const second = planned("Pasta", { ingredients: ["salt"] });
    const first = planned("Pasta", { ingredients: ["salt"] });
    const eclair = planned("Éclair", { ingredients: ["salt"] });
    const apple = planned("apple pie", { ingredients: ["salt"] });
    const items = shoppingList([first, eclair, second, apple]);
    expect(items.map((i) => i.recipe)).toEqual([apple, eclair, second, first]);
    expect(second.id.value < first.id.value).toBe(true);
  });

  it('orders lines differing only in case by recipe name: "eggs" (Chili) before "Eggs" (Shakshuka)', () => {
    const shakshuka = planned("Shakshuka", { ingredients: ["Eggs"] });
    const chili = planned("Chili", { ingredients: ["eggs"] });
    expect(rows(shoppingList([shakshuka, chili]))).toEqual([
      ["eggs", "Chili"],
      ["Eggs", "Shakshuka"],
    ]);
  });

  it('orders lines differing only in accents by recipe name: "crème" (Apple pie) before "creme" (Zuppa)', () => {
    const zuppa = planned("Zuppa", { ingredients: ["creme"] });
    const applePie = planned("Apple pie", { ingredients: ["crème"] });
    expect(rows(shoppingList([zuppa, applePie]))).toEqual([
      ["crème", "Apple pie"],
      ["creme", "Zuppa"],
    ]);
  });

  it("keeps ingredients as entered and never combines them", () => {
    const a = planned("A", { ingredients: ["2 eggs"] });
    const b = planned("B", { ingredients: ["3 eggs", "2 eggs"] });
    expect(rows(shoppingList([a, b]))).toEqual([
      ["2 eggs", "A"],
      ["2 eggs", "B"],
      ["3 eggs", "B"],
    ]);
  });

  it("leaves out prep entries and steps", () => {
    const r = planned("Curry", { ingredients: ["1 onion"], prep: ["Chop the onion"], steps: ["Fry it."] });
    expect(rows(shoppingList([r]))).toEqual([["1 onion", "Curry"]]);
  });

  it("only uses recipes on the to-make list, leaving out deleted ones (REC-6, PLAN-6)", () => {
    const kept = planned("Kept", { ingredients: ["rice"] });
    const gone = deleted(planned("Gone", { ingredients: ["beans"] }));
    const notPlanned = recipe("Not planned", [], { ingredients: ["corn"] });
    expect(rows(shoppingList([gone, notPlanned, kept]))).toEqual([["rice", "Kept"]]);
  });

  it("is empty when the to-make list is empty", () => {
    expect(shoppingList([recipe("Beef Stew")])).toEqual([]);
    expect(shoppingList([])).toEqual([]);
  });

  it("doesn't change its input", () => {
    const list = [planned("Zebra", { ingredients: ["z"] }), planned("Apple", { ingredients: ["a"] })];
    const before = [...list];
    shoppingList(list);
    expect(list.every((r, i) => r === before[i])).toBe(true);
  });
});

describe("REC-27 PLAN-8 the shopping list sorts by the text as shown", () => {
  const planned = (name: string, ingredients: string[]): Recipe => {
    const r = recipe(name, [], { ingredients });
    valueOf(r.addToMakeList(at("2026-10-01T12:00:00Z")));
    return r;
  };
  const rows = (items: ReturnType<typeof shoppingList>) =>
    items.map((i) => [i.ingredient.value, i.recipe.content.name.value] as const);

  it('sorts "2 1/2 cups flour" as "2½ cups flour", after "2 cups sugar", and keeps the text as entered', () => {
    // Typed, "2 1/2 cups flour" sorts first; shown as "2½ cups flour", it sorts after "2 cups sugar".
    const r = planned("Cake", ["2 1/2 cups flour", "2 cups sugar"]);
    expect(rows(shoppingList([r]))).toEqual([
      ["2 cups sugar", "Cake"],
      ["2 1/2 cups flour", "Cake"],
    ]);
  });

  it('treats "2 1/2 cups flour" and "2-1/2 cups flour" as the same text, ordered by recipe name', () => {
    const scones = planned("Scones", ["2 1/2 cups flour"]);
    const bread = planned("Bread", ["2-1/2 cups flour"]);
    expect(rows(shoppingList([scones, bread]))).toEqual([
      ["2-1/2 cups flour", "Bread"],
      ["2 1/2 cups flour", "Scones"],
    ]);
  });
});

describe("REC-6 deleted recipes disappear from everywhere else", () => {
  function collection() {
    const kept = recipe("Beef Stew", ["dinner"]);
    const gone = deleted(recipe("Chicken Tikka", ["dinner", "spicy"]));
    return { kept, gone, all: [gone, kept] };
  }

  it("are not listed, searched or filtered", () => {
    const { all } = collection();
    expect(names(findRecipes(all, {}))).toEqual(["Beef Stew"]);
    expect(findRecipes(all, { name: "tikka" })).toEqual([]);
    expect(names(findRecipes(all, { tags: ["dinner"] }))).toEqual(["Beef Stew"]);
    expect(findRecipes(all, { tags: ["spicy"] })).toEqual([]);
  });

  it("don't count towards tags in use", () => {
    const { all } = collection();
    expect(tagCounts(tagsInUse(all))).toEqual([["dinner", 1]]);
  });

  it("don't supply tag suggestions", () => {
    const { all } = collection();
    expect(suggestTags(all, recipe("New"), "sp")).toEqual([]);
  });

  it("come back everywhere once restored (REC-15)", () => {
    const { gone, all } = collection();
    valueOf(gone.restore(at("2026-10-02T12:00:00Z")));
    expect(names(findRecipes(all, { tags: ["spicy"] }))).toEqual(["Chicken Tikka"]);
    expect(tagCounts(tagsInUse(all))).toEqual([
      ["dinner", 2],
      ["spicy", 1],
    ]);
  });
});

describe("REC-14 trash", () => {
  it("contains only deleted recipes, most recently deleted first", () => {
    const older = deleted(recipe("Older"), "2026-09-01T12:00:00Z");
    const newest = deleted(recipe("Newest"), "2026-10-20T12:00:00Z");
    const middle = deleted(recipe("Middle"), "2026-10-01T12:00:00Z");
    const kept = recipe("Kept");
    expect(names(trashContents([older, kept, newest, middle]))).toEqual(["Newest", "Middle", "Older"]);
  });

  it("is empty when nothing is deleted", () => {
    expect(trashContents([recipe("Kept")])).toEqual([]);
    expect(trashContents([])).toEqual([]);
  });

  it("no longer contains a restored recipe (REC-15)", () => {
    const r = deleted(recipe("Pad Thai"));
    valueOf(r.restore(at("2026-10-02T12:00:00Z")));
    expect(trashContents([r])).toEqual([]);
  });
});

describe("collection functions don't change their input", () => {
  it("leave the input array as it was", () => {
    const list = [recipe("Zebra", ["quick"]), deleted(recipe("Apple", ["quick"])), recipe("Mango", ["dinner"])];
    const before = [...list];
    findRecipes(list, {});
    findRecipes(list, { name: "a", tags: ["quick"] });
    tagsInUse(list);
    suggestTags(list, list[0]!, "d");
    suggestTags(list, undefined, "d");
    toMakeList(list);
    trashContents(list);
    expect(list).toEqual(before);
    expect(list.every((r, i) => r === before[i])).toBe(true);
  });

  it("return a new array even when nothing is filtered out", () => {
    const list = [recipe("Apple"), recipe("Mango")];
    expect(findRecipes(list, {})).not.toBe(list);
  });
});

describe("REC-28 PLAN-8 group headings on the shopping list", () => {
  const planned = (name: string, ingredients: string[]): Recipe => {
    const r = recipe(name, [], { ingredients });
    valueOf(r.addToMakeList(at("2026-10-01T12:00:00Z")));
    return r;
  };
  const rows = (items: ReturnType<typeof shoppingList>) =>
    items.map((i) => [i.ingredient.value, i.recipe.content.name.value, i.group] as const);

  it("spec example: the same ingredient in two groups appears twice, with each group, in the recipe's order", () => {
    // Icing comes first in this recipe, so recipe order and group-name order differ.
    const rolls = planned("Cappuccino Cinnamon Rolls", [
      "Icing:",
      "2 Tbsp. butter, softened",
      "1 cup powdered sugar",
      "Dough:",
      "2 Tbsp. butter, softened",
      "3 cups flour",
    ]);
    expect(rows(shoppingList([rolls]))).toEqual([
      ["1 cup powdered sugar", "Cappuccino Cinnamon Rolls", "Icing"],
      ["2 Tbsp. butter, softened", "Cappuccino Cinnamon Rolls", "Icing"],
      ["2 Tbsp. butter, softened", "Cappuccino Cinnamon Rolls", "Dough"],
      ["3 cups flour", "Cappuccino Cinnamon Rolls", "Dough"],
    ]);
  });

  it("leaves out headings and gives no group to the unnamed group or a recipe without headings", () => {
    const shakshuka = planned("Shakshuka", ["6 eggs", "Sauce:", "1 can tomatoes"]);
    const chili = planned("Chili", ["1 can tomatoes"]);
    const items = shoppingList([shakshuka, chili]);
    expect(rows(items)).toEqual([
      ["1 can tomatoes", "Chili", undefined],
      ["1 can tomatoes", "Shakshuka", "Sauce"],
      ["6 eggs", "Shakshuka", undefined],
    ]);
    expect(items.filter((i) => "group" in i).map((i) => i.group)).toEqual(["Sauce"]);
  });
});
