import { describe, expect, it } from "vitest";
import { withSymbols as domainWithSymbols } from "@recipebox/domain";
import { withSymbols as sharedWithSymbols } from "@recipebox/shared";

// REC-27: the client shows text with the copy of the rule in packages/shared, while the domain sorts the shopping list by its own
// (PLAN-8). If they drifted, the shopping list would be sorted by text other than what it shows.
describe("REC-27 PLAN-8 the client's copy of the symbols rule agrees with the domain's", () => {
  const pieces = ["", " ", "-", "/", "1", "2", "11", "1/2", "3/4", "3/16", "deg", "Deg", "degree", "degrees", "DEGREES", "F", "C", "f", "c", "x", "lazed"];

  it("on the REC-27 examples and edge cases", () => {
    const texts = [
      "1/2 tsp salt",
      "2 1/2 cups flour",
      "2-1/2 cups flour",
      "3/16 tsp cayenne",
      "11/2 cups milk",
      "Bake at 350 deg F for 1/2 hour",
      "Heat to 180 degrees C",
      "Deglaze the pan",
      "Bake at 400 deg f",
      "Cool to 1 degree",
      "1/2/3",
      "350deg",
      "350 deg Fahrenheit",
    ];
    for (const text of texts) expect(sharedWithSymbols(text), text).toBe(domainWithSymbols(text));
  });

  it("on every text of up to three pieces built from numbers, fractions, degrees and separators", () => {
    let checked = 0;
    for (const a of pieces) {
      for (const b of pieces) {
        for (const c of pieces) {
          const text = a + b + c;
          expect(sharedWithSymbols(text), text).toBe(domainWithSymbols(text));
          checked += 1;
        }
      }
    }
    expect(checked).toBe(pieces.length ** 3);
  });
});
