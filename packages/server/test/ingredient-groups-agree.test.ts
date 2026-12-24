import { describe, expect, it } from "vitest";
import { groupHeading as domainGroupHeading, RecipeContent } from "@recipebox/domain";
import { groupHeading as sharedGroupHeading, hasGroupHeadings, ingredientGroups } from "@recipebox/shared";

// REC-28: the client reads groups with the copy of the rule in packages/shared, while the domain validates recipes and groups the
// shopping list by its own (PLAN-8). If they drifted, the recipe view's cards or the form's list of groups would differ from what
// the server accepts and the shopping list shows.
describe("REC-28 the client's copy of the grouping rule agrees with the domain's", () => {
  const pieces = ["", " ", ":", "a", "Dough", " :", ": ", "x:y", "\t", "é"];

  it("on what is a heading and its name, for every text of up to three pieces", () => {
    let checked = 0;
    for (const a of pieces) {
      for (const b of pieces) {
        for (const c of pieces) {
          const text = a + b + c;
          expect(sharedGroupHeading(text), JSON.stringify(text)).toBe(domainGroupHeading(text));
          checked += 1;
        }
      }
    }
    expect(checked).toBe(pieces.length ** 3);
  });

  it.each([
    [["Dough:", "3 cups flour", "Icing:", "1 cup sugar"]],
    [["2 eggs", "Sauce:", "1 can tomatoes"]],
    [["  Filling :  ", "1 cup jam"]],
    [[":"]],
    [["Serve with: rice"]],
    [["2 eggs", "1 can tomatoes"]],
    [["", "Dough:", "  ", "flour", "Dough:", "water", ""]],
  ])("on the groups of %j", (ingredients) => {
    const domain = RecipeContent.create({ name: "R", ingredients, steps: ["Cook."] });
    if (!domain.ok) throw new Error(JSON.stringify(domain.errors));
    const fromDomain = domain.value.ingredientGroups.map((g) => [g.name, g.ingredients.map((e) => e.value)]);
    const fromShared = ingredientGroups(ingredients).map((g) => [g.name, g.ingredients.map((e) => e.text.trim())]);
    expect(fromShared).toEqual(fromDomain);
    expect(hasGroupHeadings(ingredients)).toBe(fromDomain.some(([name]) => name !== undefined));
  });

  it("on which headings have no ingredients after them", () => {
    for (const ingredients of [["salt", "Dough:", "Icing:", "sugar", "Garnish:"], ["Dough:", "flour", "Icing:"]]) {
      const domain = RecipeContent.create({ name: "R", ingredients, steps: ["Cook."] });
      const domainEmpty = domain.ok ? [] : domain.errors.filter((e) => e.code === "ingredients.emptyGroup").map((e) => e.message);
      const sharedEmpty = ingredientGroups(ingredients).filter((g) => g.name !== undefined && g.ingredients.length === 0);
      expect(sharedEmpty.map((g) => g.name)).toHaveLength(domainEmpty.length);
      sharedEmpty.forEach((g, i) => expect(domainEmpty[i]).toContain(`"${g.name}"`));
    }
  });
});
