import { describe, expect, it } from "vitest";
import { withSymbols } from "../src/index.js";

describe("REC-27 fractions and degrees", () => {
  describe("examples table", () => {
    it.each([
      ["1/2 tsp salt", "½ tsp salt"],
      ["2 1/2 cups flour", "2½ cups flour"],
      ["2-1/2 cups flour", "2½ cups flour"],
      ["3/16 tsp cayenne", "3/16 tsp cayenne"],
      ["11/2 cups milk", "11/2 cups milk"],
      ["Bake at 350 deg F for 1/2 hour", "Bake at 350°F for ½ hour"],
      ["Heat to 180 degrees C", "Heat to 180°C"],
      ["Deglaze the pan", "Deglaze the pan"],
      ["Bake at 400 deg f", "Bake at 400°F"],
      ["Cool to 1 degree", "Cool to 1°"],
    ])("%s is shown as %s", (typed, shown) => {
      expect(withSymbols(typed)).toBe(shown);
    });
  });

  describe("fractions", () => {
    it.each([
      ["1/2", "½"],
      ["1/3", "⅓"],
      ["2/3", "⅔"],
      ["1/4", "¼"],
      ["3/4", "¾"],
      ["1/8", "⅛"],
      ["3/8", "⅜"],
      ["5/8", "⅝"],
      ["7/8", "⅞"],
    ])("%s is shown as %s", (typed, shown) => {
      expect(withSymbols(`${typed} cup`)).toBe(`${shown} cup`);
    });

    it.each(["3/16", "1/16", "2/4", "1/5", "1/22", "21/2"])("other fractions such as %s stay as typed", (typed) => {
      expect(withSymbols(`${typed} tsp`)).toBe(`${typed} tsp`);
    });

    it("leaves a fraction directly after or before a digit or a slash: 11/2, 1/2/3, 1/23", () => {
      expect(withSymbols("11/2")).toBe("11/2");
      expect(withSymbols("1/2/3")).toBe("1/2/3");
      expect(withSymbols("1/23")).toBe("1/23");
      expect(withSymbols("/1/2")).toBe("/1/2");
      expect(withSymbols("1/2/")).toBe("1/2/");
    });

    it("joins a whole number before it, with a space or a hyphen between", () => {
      expect(withSymbols("2 1/2")).toBe("2½");
      expect(withSymbols("2-1/2")).toBe("2½");
      expect(withSymbols("12 3/4 oz")).toBe("12¾ oz");
      expect(withSymbols("1-1/3 cups")).toBe("1⅓ cups");
    });

    it("doesn't join a whole number to a fraction that stays as typed", () => {
      expect(withSymbols("2 3/16 tsp")).toBe("2 3/16 tsp");
      expect(withSymbols("2-11/2")).toBe("2-11/2");
    });

    it("doesn't take the end of another fraction as a whole number", () => {
      expect(withSymbols("1/2 3/4")).toBe("½ ¾");
      expect(withSymbols("1/2-3/4 cup")).toBe("½-¾ cup");
    });

    it("converts every fraction in the text, beside other characters", () => {
      expect(withSymbols("Add 1/4 cup, then 1/4 cup more (1/2 cup in all).")).toBe("Add ¼ cup, then ¼ cup more (½ cup in all).");
    });
  });

  describe("degrees", () => {
    it("shows deg, degree and degrees after a number as °, with or without a space", () => {
      expect(withSymbols("1 degree")).toBe("1°");
      expect(withSymbols("1degree")).toBe("1°");
      expect(withSymbols("1 Degree C")).toBe("1°C");
      expect(withSymbols("350 deg")).toBe("350°");
      expect(withSymbols("350deg")).toBe("350°");
      expect(withSymbols("350 degrees")).toBe("350°");
      expect(withSymbols("350degrees")).toBe("350°");
    });

    it("accepts deg and degrees in any case", () => {
      expect(withSymbols("350 DEG")).toBe("350°");
      expect(withSymbols("350 Deg")).toBe("350°");
      expect(withSymbols("180 Degrees C")).toBe("180°C");
      expect(withSymbols("180 DEGREES")).toBe("180°");
    });

    it("joins an F or C in any case as a capital", () => {
      expect(withSymbols("350 deg f")).toBe("350°F");
      expect(withSymbols("180 degrees c.")).toBe("180°C.");
      expect(withSymbols("180 DEG c")).toBe("180°C");
      expect(withSymbols("1 degree f")).toBe("1°F");
    });

    it("joins an F or C as a whole word right after it", () => {
      expect(withSymbols("350 deg F")).toBe("350°F");
      expect(withSymbols("180 deg C.")).toBe("180°C.");
      expect(withSymbols("350deg F, then")).toBe("350°F, then");
      expect(withSymbols("350 degrees F")).toBe("350°F");
    });

    it("leaves an F or C that isn't a whole word", () => {
      expect(withSymbols("350 deg Fahrenheit")).toBe("350° Fahrenheit");
      expect(withSymbols("180 deg Celsius")).toBe("180° Celsius");
      expect(withSymbols("350 deg for 1 hour")).toBe("350° for 1 hour");
      expect(withSymbols("180 deg cooling")).toBe("180° cooling");
    });

    it("leaves deg that isn't a whole word after a number: deglaze, degF, 350 degreesF", () => {
      expect(withSymbols("Deglaze the pan")).toBe("Deglaze the pan");
      expect(withSymbols("deglaze with 1 cup wine")).toBe("deglaze with 1 cup wine");
      expect(withSymbols("2 deglazes")).toBe("2 deglazes");
      expect(withSymbols("350degF")).toBe("350degF");
      expect(withSymbols("350 degreesF")).toBe("350 degreesF");
      expect(withSymbols("2 degreed")).toBe("2 degreed");
    });

    it("leaves deg and degrees not after a number", () => {
      expect(withSymbols("a few deg")).toBe("a few deg");
      expect(withSymbols("degrees F")).toBe("degrees F");
    });
  });

  it("leaves text with nothing to convert unchanged", () => {
    expect(withSymbols("6 eggs")).toBe("6 eggs");
    expect(withSymbols("")).toBe("");
  });
});
