// REC-27: ingredients, prep entries and steps are saved as typed and shown with fraction and degree symbols. The text itself is
// never changed; this only works out how it is shown. A copy of this rule is in packages/shared/src/symbols.ts for the client,
// which can't import the domain; packages/server/test/symbols-agree.test.ts checks the two agree.

const FRACTIONS: Readonly<Record<string, string>> = {
  "1/2": "½",
  "1/3": "⅓",
  "2/3": "⅔",
  "1/4": "¼",
  "3/4": "¾",
  "1/8": "⅛",
  "3/8": "⅜",
  "5/8": "⅝",
  "7/8": "⅞",
};

// A fraction not directly after or before a digit or a slash, so `11/2` and `1/2/3` stay as typed, optionally with a whole
// number before it and one space or hyphen between (`2 1/2`, `2-1/2`). The whole number is matched first, so it joins.
const FRACTION = /(?<![\d/])(?:(\d+)[ -])?(\d+)\/(\d+)(?![\d/])/g;

// "deg", "degree" or "degrees" in any case, as a whole word, right after a number with or without one space; then an F or C in
// any case as a whole word after one space, shown as a capital. "deglaze" is not a whole word, so it stays.
const DEGREES = /(?<=\d) ?(?:degrees?|deg)(?: ([fc]))?(?![\p{L}\p{N}_])/giu;

/** The text as shown on the recipe view and the shopping lists (REC-27, PLAN-8, PLAN-9). */
export function withSymbols(text: string): string {
  return text
    .replace(DEGREES, (_match, scale: string | undefined) => `°${scale?.toUpperCase() ?? ""}`)
    .replace(FRACTION, (match, whole: string | undefined, numerator: string, denominator: string) => {
      const symbol = FRACTIONS[`${numerator}/${denominator}`];
      return symbol === undefined ? match : `${whole ?? ""}${symbol}`;
    });
}
