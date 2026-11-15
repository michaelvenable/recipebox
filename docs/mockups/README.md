# Mockups

Copies of the "RecipeBox Screens" design canvas (https://claude.ai/artifact/Uso3gAdhN7YcuqdDHDAu6T), saved 2026-11-04 so agents
can read them. The canvas is the original; these files are reference only and are not served by the app.

Each `.dc.html` file is one artboard: plain HTML with inline styles, plus sample data in the `<script data-dc-script>` block at
the end. Phone artboards are 390 x 844, tablet 1024 x 768.

Decisions recorded on the canvas:
- Navigation: a top row inline on every page. Editors: Catalog, Plan, Recommendations, Trash, and an Account button at the
  right. Visitors: Catalog and Sign in. On phones the row scrolls sideways; no drawer, no More menu.
- Edit form: Cancel and Save replace the top row, so a stray tap can't lose unsaved changes.
- Screen awake: the screen stays on while a recipe is open. No note says so.
- Ticks: ingredients have checkboxes; tapping a prep or step number marks it done. Leaving the recipe clears them; there is no
  "Clear ticks".
- Delete: no confirmation; the recipe moves to the trash with an Undo message. Delete stays at the bottom of the recipe.
- Many tags: chips scroll sideways on phones. An "All tags" sheet is deferred until there are dozens of tags.
- Dark theme: follows the device setting, with no switch in the app.
- Visitor recipe view: the editor view without editor actions, the plan indicator and cooking history (X-1).

Decisions made while building the client, confirmed by the owner on 2026-11-04 (where they differ from the artboards, these win):
- Total time is one field, typed as hours:minutes (`1:30`) or minutes (`45`), not a minutes-only field.
- Ingredients and steps can't be reordered; there is no drag handle (REC-5).
- The delete message reads "‹name› moved to trash" (REC-6).
- "N months ago" rounds down to whole months, so a recipe cooked Aug 2 reads "2 months ago" on Oct 30.
- A signed-in person who isn't an editor sees Recipes and the Account button, not "Sign in".
- The Account page shows the ID as `provider:accountId`, the form an `EDITORS` entry takes.
- Photo changes in the form wait for Save, so Cancel discards them.
- Fonts are bundled with the app; nothing is loaded from Google.
- The installed app's splash screen is the accent green (#2E6A4F) with the icon, in light and dark mode. No custom startup
  images.
- Offline: the app shell opens without a connection and a "You're offline" banner explains that loading and saving need one.
  Nothing is stored for offline reading or editing (offline use stays out of scope).

Updated 2026-11-07 (owner request): every artboard was saved again from the canvas, redrawn to match the app.
- Names: Catalog, Plan, Recommendations; the visitor heading is "Recipe Box". The search box has no visible label and reads
  "Find a recipe".
- Recipe views: a numbered, tickable Prep section before Steps (REC-20); read-only tags (REC-10); "I cooked this today" is a
  secondary button. The edit form has one box each for ingredients, prep and steps (REC-21) and a comma-separated tags field.
- Known gaps: the tablet artboards still show the app name and an "Account" text button in the top row, and the edit form's
  photo buttons read "Replace" and "Remove" where the app says "Replace photo" and "Remove photo".
- The Plan artboard shows a "Shopping list" button.
- Shopping list: every ingredient of every recipe on the Plan, in one list sorted A–Z (X-13), each with its recipe's name.
  Ingredients are free text, so duplicates stay as typed. Ticks are never saved; leaving the page clears them.
- Send (decided, PLAN-9): the Shopping list has a Send button. It makes a link with a random, unguessable code
  and opens the phone's share sheet with it (the link is copied where there is no share sheet). Anyone with the link sees the
  current shopping list, live, without signing in, for 7 days (`SharedList.dc.html`); after that, and for unknown links, the
  page says the link has expired (`SharedListExpired.dc.html`). The panel after Send also has a Share button.
- Recommendations (COOK-9): the same tag chips as the Catalog above the list. Picking a tag keeps only recipes that have it,
  still least recently cooked first; when none match, "Show all recipes" clears the filter. The filter is separate from the
  Catalog's.
- Tag chips (changed 2026-11-14, owner decision, REC-13 and COOK-9): on the Catalog and Recommendations, at most one tag is
  picked at a time. Picking another tag replaces it, and picking it again clears it.

Added 2026-11-07 (owner request): importing a recipe from a photo (IMP, `docs/specs/import.md`).
- `ImportNewRecipe.dc.html`: the New recipe form with a "Have it on paper?" panel at the top and "Import from a photo".
- `ImportReading.dc.html`: back on the Catalog after the upload, with a message and a "Reading your photo…" card above the
  recipes.
- `ImportReady.dc.html`: the imported recipe in the list, with a "‹name› imported" message and Open. There is no step to check
  the recipe first, and no screen for a failed import: the card just goes away and the failure is logged.
- `ImportPhotos.dc.html` (added later the same day, owner request): photos of one recipe in the panel, such as the front and
  back of a card, with "Add another photo" (up to 4), a Rotate and a remove button on each, and "Import recipe".

Added 2026-11-08 (owner decision): a "Recently added" row on the Catalog (REC-22). Chosen over a sort switch, a "New" label,
a "New" chip and a separate New page.
- `NewestStrip.dc.html` (editor) and `NewestStripVisitor.dc.html` (visitor): below the tag chips, a "Recently added" heading
  and a sideways-scrolling row of cards, each with the photo, the name and "Added ‹date›", then "All recipes" and the usual
  A–Z list. The row holds recipes added in the last 30 days, newest first, at most 8. It is hidden when empty and while
  searching or filtering by tag.

Added 2026-11-14 (owner request; C chosen, REC-27): typing symbols such as fractions and the degree sign in the Ingredients,
Prep and Steps boxes (REC-21). Phone keyboards have no fraction keys, and the degree sign is hidden (hold 0 on an iPhone).
Imported recipes already contain ½ and ° as printed (IMP), so typed and imported recipes look different today.
- `SymbolsRow.dc.html` (recommended): while one of the three boxes has focus, a row of ½ ⅓ ⅔ ¼ ¾ ⅛ ° sits just above the
  keyboard. A tap puts the symbol at the cursor and keeps the keyboard open. The text is still kept as typed. With no
  on-screen keyboard (a tablet with a keyboard, a computer) the row sits under the box that has focus.
- `SymbolsTyped.dc.html`: no new buttons. Typing `3/4` followed by a space changes it to ¾ in the box, `2 1/3` to 2⅓, and
  `350 deg` to 350°, with a "Changed 3/4 to ¾" message and Undo. A hint under the box says so. Changes text as it is typed,
  which REC-21 ("the text is kept as typed") would have to allow.
- `SymbolsShown.dc.html` and `SymbolsShownView.dc.html` (decided 2026-11-14, REC-27): the boxes keep `1/2` and `350 deg` as
  typed, and the recipe view and Shopping list show them as ½ and 350°. A hint under each box says so. `2 1/2` shows as 2½,
  `350 deg F` as 350°F, and `350deg` and `350 degrees` as 350°. Only "deg" as a whole word after a number changes, so
  "deglaze" stays. The Shopping list sorts by the text as shown.
