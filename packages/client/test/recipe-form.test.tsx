import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RouterProvider, createMemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type EditorRecipe, RecipeContentInput } from "@recipebox/shared";
import { planKeys, recipeKeys, rediscoverKeys, tagKeys } from "../src/api/query-keys.js";
import { ME_QUERY_KEY } from "../src/auth/sign-in.js";
import { routes } from "../src/routes.js";
import { API, EDITOR, type FetchMock, VISITOR, jsonResponse, mockApi, renderAt } from "./helpers.js";

const ID = "0b6a3c2e-0000-4000-8000-000000000002";
const NEW_ID = "0b6a3c2e-0000-4000-8000-000000000009";

const PAD_THAI: EditorRecipe = {
  id: ID,
  name: "Pad Thai",
  ingredients: ["200 g flat rice noodles", "3 tbsp tamarind paste", "2 eggs"],
  steps: ["Soak the noodles.", "Fry everything."],
  totalTimeMinutes: 90,
  tags: ["dinner", "noodles"],
  hasPhoto: false,
  cookedAt: [],
  timesCooked: 0,
};

type Answer = Response | Promise<Response> | unknown;

interface FakeApi {
  /** GET /recipes/{id}, by id. */
  recipes?: Record<string, () => Answer>;
  /** Any change (POST, PUT, DELETE), by method and path, with its JSON body parsed, or the FormData of an upload. */
  change?: (method: string, path: string, body: unknown) => Answer;
  suggestions?: (url: URL) => Answer;
}

function respond(answer: Answer): Response | Promise<Response> {
  return answer instanceof Response || answer instanceof Promise ? answer : jsonResponse(200, answer);
}

function mockRecipeApi({ recipes = {}, change, suggestions = () => [] }: FakeApi): FetchMock {
  return mockApi(EDITOR, (url, init) => {
    const method = init.method ?? "GET";
    if (method !== "GET") {
      if (change === undefined) return undefined;
      const body = init.body instanceof FormData ? init.body : JSON.parse(String(init.body));
      return respond(change(method, url.pathname, body));
    }
    if (url.pathname === "/recipes" || url.pathname === "/tags") return jsonResponse(200, []);
    if (url.pathname === "/tag-suggestions") return respond(suggestions(url));
    const match = /^\/recipes\/([^/]+)$/.exec(url.pathname);
    if (match !== null) {
      const recipe = recipes[decodeURIComponent(match[1] ?? "")];
      return recipe === undefined ? jsonResponse(404, { errors: [{ code: "notFound", message: "Not found." }] }) : respond(recipe());
    }
    return undefined;
  });
}

interface SentChange {
  method: string;
  path: string;
  /** The JSON body parsed, or the FormData of an upload. */
  body: unknown;
  contentType: string | undefined;
  credentials: RequestCredentials | undefined;
}

function changes(fetchMock: FetchMock): SentChange[] {
  return fetchMock.mock.calls
    .filter(([, init]) => (init?.method ?? "GET") !== "GET")
    .map(([input, init]) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      return {
        method: init?.method ?? "GET",
        path: new URL(String(input)).pathname,
        body: init?.body instanceof FormData ? init.body : JSON.parse(String(init?.body)),
        contentType: headers["content-type"],
        credentials: init?.credentials,
      };
    });
}

function suggestionRequests(fetchMock: FetchMock): string[] {
  return fetchMock.mock.calls
    .map(([input]) => new URL(String(input)))
    .filter((url) => url.pathname === "/tag-suggestions")
    .map((url) => url.search);
}

async function openForm(fake: FakeApi, path: string) {
  const fetchMock = mockRecipeApi(fake);
  const rendered = renderAt(path);
  await screen.findByRole("textbox", { name: "Name" });
  return { fetchMock, ...rendered };
}

const openNew = (fake: FakeApi = {}) => openForm(fake, "/recipes/new");
const openEdit = (fake: FakeApi = {}, recipe: EditorRecipe = PAD_THAI) =>
  openForm({ recipes: { [recipe.id]: () => recipe }, ...fake }, `/recipes/${recipe.id}/edit`);

const TIME_HINT = "Optional. Examples: 1:30, :45.";
/** REC-27: under the Ingredients, Prep and Steps boxes. */
const SYMBOLS_HINT = "On the recipe, 1/2 shows as ½ and 350 deg as 350°.";
/** REC-28: under the Ingredients box only, after the REC-27 hint. */
const GROUPS_HINT = "A line ending in a colon, like Filling:, starts a group.";

const field = (name: string) => screen.getByRole("textbox", { name });
const button = (name: string) => screen.getByRole("button", { name });
const save = () => userEvent.click(button("Save"));
const suggested = () =>
  within(screen.getByRole("group", { name: "Suggested tags" }))
    .getAllByRole("button")
    .map((b) => b.textContent);

function jpeg(name = "photo.jpg"): File {
  return new File(["jpeg bytes"], name, { type: "image/jpeg" });
}

function refused(status: number, code: string, message: string, fieldName?: string): Response {
  return jsonResponse(status, { errors: [fieldName === undefined ? { code, message } : { code, field: fieldName, message }] });
}

beforeEach(() => {
  // jsdom has no object URLs; the preview only needs an address.
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:preview") });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
});

describe("REC-1 create", () => {
  it("sends the content as typed, exactly a RecipeContentInput with no time (X-12), then opens the new recipe", async () => {
    const { fetchMock, router } = await openNew({
      change: () => jsonResponse(201, { ...PAD_THAI, id: NEW_ID }),
      recipes: { [NEW_ID]: () => ({ ...PAD_THAI, id: NEW_ID }) },
    });
    expect(screen.getByRole("heading", { level: 1, name: "New recipe" })).toBeInTheDocument();
    await userEvent.type(field("Name"), "  Pad Thai ");
    await userEvent.type(field("Ingredients"), "2 eggs{Enter}  ");
    await userEvent.type(field("Steps"), "Fry.");
    await save();

    await waitFor(() => expect(router.state.location.pathname).toBe(`/recipes/${NEW_ID}`));
    const sent = changes(fetchMock);
    expect(sent).toEqual([
      {
        method: "POST",
        path: "/recipes",
        // REC-2: trimming and dropping blank entries are the server's.
        body: { name: "  Pad Thai ", ingredients: ["2 eggs", "  "], prep: [], steps: ["Fry."], tags: [] },
        contentType: "application/json",
        credentials: "include",
      },
    ]);
    expect(RecipeContentInput.parse(sent[0]?.body)).toEqual(sent[0]?.body);
    expect(await screen.findByRole("heading", { level: 1, name: "Pad Thai" })).toBeInTheDocument();
    // The form's top row is gone with the form.
    expect(screen.getByRole("navigation", { name: "Main" })).toBeInTheDocument();
  });

  it("shows the server's errors next to their fields, and focuses a summary at the top", async () => {
    const { fetchMock, router } = await openNew({
      change: () =>
        jsonResponse(400, {
          errors: [
            { code: "name.tooLong", field: "name", message: "Name must be at most 200 characters." },
            { code: "entry.tooLong", field: "ingredients[1]", message: "An entry must be at most 1000 characters." },
            { code: "totalTime.outOfRange", field: "totalTimeMinutes", message: "Total time must be from 1 to 1440 minutes." },
            { code: "tag.tooLong", field: "tags[1]", message: "A tag must be at most 30 characters." },
          ],
        }),
    });
    await userEvent.type(field("Name"), "A long name");
    await userEvent.type(field("Ingredients"), "eggs{Enter}far too long");
    await userEvent.type(field("Steps"), "Cook.");
    await userEvent.type(field("Total time"), "25:00");
    await userEvent.type(field("Tags"), "dinner, a very long tag indeed");
    await save();

    const summary = await screen.findByText("Not saved. Fix the 4 fields marked below.");
    expect(summary.closest("[role=alert]")).toHaveFocus();
    expect(field("Name")).toHaveAttribute("aria-invalid", "true");
    expect(field("Name")).toHaveAccessibleDescription("Name must be at most 200 characters.");
    // REC-21: the error names the line of the entry it is about.
    expect(field("Ingredients")).toHaveAttribute("aria-invalid", "true");
    expect(field("Ingredients")).toHaveAccessibleDescription(`Line 2: An entry must be at most 1000 characters. ${SYMBOLS_HINT} ${GROUPS_HINT}`);
    expect(field("Steps")).not.toHaveAttribute("aria-invalid");
    expect(field("Total time")).toHaveAttribute("aria-invalid", "true");
    expect(field("Total time")).toHaveAccessibleDescription(`Total time must be from 1 to 1440 minutes. ${TIME_HINT}`);
    expect(field("Tags")).toHaveAttribute("aria-invalid", "true");
    expect(field("Tags")).toHaveAccessibleDescription("“a very long tag indeed”: A tag must be at most 30 characters.");
    expect(router.state.location.pathname).toBe("/recipes/new");
    expect(changes(fetchMock)).toHaveLength(1);
  });

  it("says what is obviously missing without sending anything: a name, an ingredient and a step", async () => {
    const { fetchMock } = await openNew();
    await userEvent.type(field("Ingredients"), "   {Enter}{Enter}");
    await save();

    const summary = await screen.findByText("Not saved. Fix the 3 fields marked below.");
    expect(summary.closest("[role=alert]")).toHaveFocus();
    expect(field("Name")).toHaveAccessibleDescription("Enter a name (up to 200 characters).");
    expect(field("Ingredients")).toHaveAccessibleDescription(
      `Add at least one ingredient. Blank lines are ignored. ${SYMBOLS_HINT} ${GROUPS_HINT}`,
    );
    expect(field("Steps")).toHaveAccessibleDescription(`Add at least one step. Blank lines are ignored. ${SYMBOLS_HINT}`);
    // Prep is optional (REC-20).
    expect(field("Prep")).not.toHaveAttribute("aria-invalid");
    expect(changes(fetchMock)).toEqual([]);
  });

  it("says when the server can't be reached, keeping what was typed", async () => {
    await openNew({ change: () => Promise.reject(new TypeError("Failed to fetch")) });
    await userEvent.type(field("Name"), "Toast");
    await userEvent.type(field("Ingredients"), "Bread");
    await userEvent.type(field("Steps"), "Toast it.");
    await save();
    const summary = await screen.findByRole("alert");
    expect(summary).toHaveTextContent("Not saved.Couldn't reach the server. Check the connection and try again.");
    expect(summary).toHaveFocus();
    expect(field("Name")).toHaveValue("Toast");
    expect(button("Save")).toBeEnabled();
  });
});

describe("REC-5 edit", () => {
  it("fills the form with the recipe", async () => {
    await openEdit();
    expect(screen.getByRole("heading", { level: 1, name: "Edit recipe" })).toBeInTheDocument();
    expect(field("Name")).toHaveValue("Pad Thai");
    // REC-21: one entry per line; REC-10: tags separated by commas.
    expect(field("Ingredients")).toHaveValue("200 g flat rice noodles\n3 tbsp tamarind paste\n2 eggs");
    expect(field("Prep")).toHaveValue("");
    expect(field("Steps")).toHaveValue("Soak the noodles.\nFry everything.");
    expect(field("Total time")).toHaveValue("1:30");
    expect(field("Tags")).toHaveValue("dinner, noodles");
  });

  it("saves the whole content with PUT, tags included, then shows the saved recipe and marks what shows it stale", async () => {
    const savedRecipe = { ...PAD_THAI, name: "Pad Thai Jay" };
    let stored = PAD_THAI;
    const { fetchMock, router, queryClient } = await openEdit({
      recipes: { [ID]: () => stored },
      change: () => (stored = savedRecipe),
    });
    queryClient.setQueryData(recipeKeys.list({ name: "", tags: [] }), []);
    queryClient.setQueryData(planKeys.all, []);
    queryClient.setQueryData(rediscoverKeys.all, []);
    queryClient.setQueryData(tagKeys.all, []);
    await userEvent.type(field("Name"), " Jay");
    await save();

    await waitFor(() => expect(router.state.location.pathname).toBe(`/recipes/${ID}`));
    expect(changes(fetchMock)).toEqual([
      {
        method: "PUT",
        path: `/recipes/${ID}/content`,
        body: {
          name: "Pad Thai Jay",
          ingredients: PAD_THAI.ingredients,
          prep: [],
          steps: PAD_THAI.steps,
          totalTimeMinutes: 90,
          tags: ["dinner", "noodles"],
        },
        contentType: "application/json",
        credentials: "include",
      },
    ]);
    expect(RecipeContentInput.parse(changes(fetchMock)[0]?.body)).toBeDefined();
    expect(queryClient.getQueryData(recipeKeys.detail(ID))).toEqual(savedRecipe);
    for (const key of [recipeKeys.list({ name: "", tags: [] }), planKeys.all, rediscoverKeys.all, tagKeys.all]) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    }
    expect(await screen.findByRole("heading", { level: 1, name: "Pad Thai Jay" })).toBeInTheDocument();
  });

  it("sends no total time once it is cleared", async () => {
    const { fetchMock } = await openEdit({ change: () => PAD_THAI });
    await userEvent.clear(field("Total time"));
    await save();
    await waitFor(() => expect(changes(fetchMock)).toHaveLength(1));
    expect(changes(fetchMock)[0]?.body).not.toHaveProperty("totalTimeMinutes");
  });

  it("uses the recipe's change key, so its view waits for the save and the save for the view (COOK-1)", async () => {
    let answer: (response: Response) => void = () => {};
    const { queryClient } = await openEdit({ change: () => new Promise<Response>((resolve) => (answer = resolve)) });
    await userEvent.type(field("Name"), "!");
    await save();
    expect(queryClient.isMutating({ mutationKey: recipeKeys.change(ID) })).toBe(1);
    expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
    answer(jsonResponse(200, PAD_THAI));
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
  });

  it("goes straight back to the recipe when nothing changed", async () => {
    const { fetchMock, router } = await openEdit();
    await save();
    await waitFor(() => expect(router.state.location.pathname).toBe(`/recipes/${ID}`));
    expect(changes(fetchMock)).toEqual([]);
  });
});

describe("REC-17, REC-4 a recipe in the trash", () => {
  it("says the recipe is in the trash when the save is refused, keeping the form", async () => {
    const { router } = await openEdit({
      change: () => refused(409, "recipe.inTrash", "This recipe is in the trash. Restore it before changing it."),
    });
    await userEvent.type(field("Name"), " Jay");
    await save();
    const summary = await screen.findByRole("alert");
    expect(summary).toHaveTextContent("Not saved.This recipe is in the trash. Restore it before changing it.");
    expect(summary).toHaveFocus();
    expect(field("Name")).toHaveValue("Pad Thai Jay");
    expect(router.state.location.pathname).toBe(`/recipes/${ID}/edit`);
  });

  it("shows not found for a recipe that is in the trash or unknown, which the API answers with 404", async () => {
    mockRecipeApi({});
    renderAt(`/recipes/${ID}/edit`);
    expect(await screen.findByRole("heading", { level: 1, name: "Recipe not found" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Main" })).toBeInTheDocument();
  });
});

describe("REC-21 one entry per line", () => {
  it("has one box each for ingredients, prep and steps, in that order, and no per-entry rows", async () => {
    await openNew();
    const boxes = screen.getAllByRole("textbox").filter((box) => box.tagName === "TEXTAREA");
    expect(boxes).toEqual([field("Ingredients"), field("Prep"), field("Steps")]);
    expect(screen.queryByRole("button", { name: /^\+ Add / })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Remove / })).not.toBeInTheDocument();
  });

  it('sends each line as an entry: "Boil water", two blank lines, "Add pasta" goes as lines for the server to clean up', async () => {
    const { fetchMock } = await openEdit({ change: () => PAD_THAI });
    await userEvent.clear(field("Steps"));
    // Enter starts a new line in the box rather than saving.
    await userEvent.type(field("Steps"), "Boil water{Enter}{Enter}{Enter}Add pasta");
    expect(changes(fetchMock)).toEqual([]);
    await save();
    await waitFor(() => expect(changes(fetchMock)).toHaveLength(1));
    // REC-2: the server discards the blank lines, saving ["Boil water", "Add pasta"].
    expect(changes(fetchMock)[0]?.body).toMatchObject({ steps: ["Boil water", "", "", "Add pasta"] });
  });

  it("keeps the text as typed, numbering included, and sends prep in the order typed (REC-3, REC-20)", async () => {
    const { fetchMock } = await openEdit({ change: () => PAD_THAI });
    await userEvent.type(field("Prep"), "1. Soak the noodles{Enter}2. Chop the shallots");
    await userEvent.type(field("Ingredients"), "{Enter}1 lime");
    await save();
    await waitFor(() => expect(changes(fetchMock)).toHaveLength(1));
    expect(changes(fetchMock)[0]?.body).toMatchObject({
      ingredients: [...PAD_THAI.ingredients, "1 lime"],
      prep: ["1. Soak the noodles", "2. Chop the shallots"],
      steps: PAD_THAI.steps,
    });
  });

  it("shows a recipe's prep one per line when editing it", async () => {
    await openEdit({}, { ...PAD_THAI, prep: ["Soak the noodles.", "Chop the shallots."] });
    expect(field("Prep")).toHaveValue("Soak the noodles.\nChop the shallots.");
  });

  it("loads a stored step with a line break as one line, saves it as one step, and doesn't call that a change", async () => {
    const stored = { ...PAD_THAI, steps: ["Whisk the eggs.\nThen fold in the flour.", "Fry everything."] };
    const { fetchMock, router } = await openEdit({ change: () => stored }, stored);
    expect(field("Steps")).toHaveValue("Whisk the eggs. Then fold in the flour.\nFry everything.");

    // Flattened on load, but nothing was typed: leaving doesn't ask, and Save sends nothing.
    await userEvent.click(button("Cancel"));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/recipes/${ID}`);
    expect(changes(fetchMock)).toEqual([]);
  });

  it("saves a stored step with a line break as one step", async () => {
    const stored = { ...PAD_THAI, steps: ["Whisk the eggs.\nThen fold in the flour."] };
    const { fetchMock } = await openEdit({ change: () => stored }, stored);
    await userEvent.type(field("Name"), "!");
    await save();
    await waitFor(() => expect(changes(fetchMock)).toHaveLength(1));
    expect(changes(fetchMock)[0]?.body).toMatchObject({ steps: ["Whisk the eggs. Then fold in the flour."] });
  });

  it("names the line of a prep entry the server refused", async () => {
    await openNew({ change: () => refused(400, "entry.tooLong", "An entry must be at most 1000 characters.", "prep[2]") });
    await userEvent.type(field("Name"), "Toast");
    await userEvent.type(field("Ingredients"), "Bread");
    await userEvent.type(field("Prep"), "Slice the bread.{Enter}{Enter}far too long");
    await userEvent.type(field("Steps"), "Toast it.");
    await save();
    await screen.findByText("Not saved. Fix the field marked below.");
    expect(field("Prep")).toHaveAccessibleDescription(`Line 3: An entry must be at most 1000 characters. ${SYMBOLS_HINT}`);
  });
});

describe("REC-27 fractions and degrees in the form", () => {
  it("shows the hint under the Ingredients, Prep and Steps boxes, and under no other field", async () => {
    await openNew();
    for (const name of ["Prep", "Steps"]) {
      expect(field(name)).toHaveAccessibleDescription(SYMBOLS_HINT);
    }
    // REC-28: the Ingredients box has the groups hint after it.
    expect(field("Ingredients")).toHaveAccessibleDescription(`${SYMBOLS_HINT} ${GROUPS_HINT}`);
    expect(screen.getAllByText(SYMBOLS_HINT)).toHaveLength(3);
    for (const name of ["Name", "Total time", "Servings", "Tags"]) {
      expect(field(name)).not.toHaveAccessibleDescription(expect.stringContaining(SYMBOLS_HINT));
    }
  });

  it("shows ingredients, prep and steps as typed when editing, without symbols", async () => {
    const typed = {
      ...PAD_THAI,
      ingredients: ["1/2 tsp salt", "2 1/2 cups flour"],
      prep: ["Warm to 100 degrees F"],
      steps: ["Bake at 350 deg F for 1/2 hour"],
    };
    await openEdit({}, typed);
    expect(field("Ingredients")).toHaveValue("1/2 tsp salt\n2 1/2 cups flour");
    expect(field("Prep")).toHaveValue("Warm to 100 degrees F");
    expect(field("Steps")).toHaveValue("Bake at 350 deg F for 1/2 hour");
  });

  it("saves what was typed, not the symbols (REC-21)", async () => {
    const { fetchMock } = await openNew({
      change: () => jsonResponse(201, { ...PAD_THAI, id: NEW_ID }),
      recipes: { [NEW_ID]: () => ({ ...PAD_THAI, id: NEW_ID }) },
    });
    await userEvent.type(field("Name"), "Bread");
    await userEvent.type(field("Ingredients"), "1/2 tsp salt{Enter}2-1/2 cups flour");
    await userEvent.type(field("Steps"), "Bake at 350 deg F for 1/2 hour");
    await save();
    await waitFor(() => expect(changes(fetchMock)).toHaveLength(1));
    expect(changes(fetchMock)[0]?.body).toMatchObject({
      ingredients: ["1/2 tsp salt", "2-1/2 cups flour"],
      steps: ["Bake at 350 deg F for 1/2 hour"],
    });
  });
});

describe("REC-1 total time", () => {
  it("is one text field with a hint showing the format, on a keyboard that has a colon", async () => {
    await openNew();
    expect(field("Total time")).toHaveValue("");
    expect(field("Total time")).toHaveAccessibleDescription(TIME_HINT);
    expect(field("Total time")).not.toHaveAttribute("inputmode");
    expect(field("Total time")).not.toHaveAttribute("aria-invalid");
  });

  it.each([
    ["2:15", 135],
    ["0:45", 45],
    [":45", 45],
    [" 90 ", 90],
  ])("sends %j as %j minutes", async (typed, minutes) => {
    const { fetchMock } = await openEdit({ change: () => PAD_THAI });
    await userEvent.clear(field("Total time"));
    await userEvent.type(field("Total time"), typed);
    await save();
    await waitFor(() => expect(changes(fetchMock)).toHaveLength(1));
    expect(changes(fetchMock)[0]?.body).toMatchObject({ totalTimeMinutes: minutes });
  });

  it.each([["half an hour"], ["-5"], ["1:75"], ["1.5"], ["1:5"]])("refuses %j in the browser, saying how to write it", async (typed) => {
    const { fetchMock } = await openEdit({ change: () => PAD_THAI });
    await userEvent.clear(field("Total time"));
    await userEvent.type(field("Total time"), typed);
    await save();
    expect(await screen.findByText("Not saved. Fix the field marked below.")).toBeInTheDocument();
    expect(field("Total time")).toHaveAttribute("aria-invalid", "true");
    expect(field("Total time")).toHaveAccessibleDescription(
      `Enter the time as hours:minutes, like 1:30 or :45, or as minutes, like 45. ${TIME_HINT}`,
    );
    expect(changes(fetchMock)).toEqual([]);
  });

  it("starts a recipe under an hour as 0:minutes", async () => {
    await openEdit({}, { ...PAD_THAI, totalTimeMinutes: 45 });
    expect(field("Total time")).toHaveValue("0:45");
  });

  it("starts a recipe without a total time blank", async () => {
    const { totalTimeMinutes: _, ...untimed } = PAD_THAI;
    await openEdit({}, untimed);
    expect(field("Total time")).toHaveValue("");
  });
});

describe("REC-10, REC-11, REC-12 tags in the form", () => {
  it('is one text field; "Dinner, quick,, " goes as "Dinner" and "quick", lowercasing being the server\'s', async () => {
    const { fetchMock } = await openEdit({ change: () => PAD_THAI });
    expect(screen.queryByRole("button", { name: "+ Tag" })).not.toBeInTheDocument();
    expect(screen.queryByText("Tags are saved in lowercase. Up to 20 per recipe.")).not.toBeInTheDocument();
    await userEvent.clear(field("Tags"));
    await userEvent.type(field("Tags"), "Dinner, quick,, ");
    await save();
    await waitFor(() => expect(changes(fetchMock)).toHaveLength(1));
    expect(changes(fetchMock)[0]?.body).toMatchObject({ tags: ["Dinner", "quick"] });
  });

  it("removes a tag by deleting it from the text", async () => {
    const { fetchMock } = await openEdit({ change: () => PAD_THAI });
    await userEvent.clear(field("Tags"));
    await userEvent.type(field("Tags"), "noodles");
    await save();
    await waitFor(() => expect(changes(fetchMock)).toHaveLength(1));
    expect(changes(fetchMock)[0]?.body).toMatchObject({ tags: ["noodles"] });
  });

  it("offers suggestions for the text after the last comma; choosing one replaces it and adds a comma", async () => {
    const { fetchMock } = await openNew({
      suggestions: (url) => {
        const typed = url.searchParams.get("typed");
        if (typed === "") return ["curry", "quick", "thai"];
        return ["curry", "quick", "thai"].filter((tag) => tag.includes(typed ?? ""));
      },
      change: () => jsonResponse(201, { ...PAD_THAI, id: NEW_ID }),
      recipes: { [NEW_ID]: () => ({ ...PAD_THAI, id: NEW_ID }) },
    });
    expect(screen.queryByRole("group", { name: "Suggested tags" })).not.toBeInTheDocument();
    await userEvent.click(field("Tags"));
    // Before anything is typed, every tag in use is offered (REC-12).
    await waitFor(() => expect(suggested()).toEqual(["curry", "quick", "thai"]));
    expect(suggestionRequests(fetchMock)).toContain("?typed=");

    await userEvent.type(field("Tags"), "thai, qu");
    await waitFor(() => expect(suggestionRequests(fetchMock)).toContain("?typed=qu"));
    await waitFor(() => expect(suggested()).toEqual(["quick"]));
    await userEvent.click(button("quick"));
    expect(field("Tags")).toHaveValue("thai, quick, ");
    expect(field("Tags")).toHaveFocus();
    // Tags already in the list are not offered again.
    await waitFor(() => expect(suggested()).toEqual(["curry"]));

    await userEvent.type(field("Name"), "Pad Thai");
    await userEvent.type(field("Ingredients"), "Noodles");
    await userEvent.type(field("Steps"), "Cook.");
    await save();
    await waitFor(() => expect(changes(fetchMock)).toHaveLength(1));
    expect(changes(fetchMock)[0]?.body).toMatchObject({ tags: ["thai", "quick"] });
  });

  it("asks for suggestions for an existing recipe with its id", async () => {
    const { fetchMock } = await openEdit({ suggestions: () => ["thai"] });
    await userEvent.clear(field("Tags"));
    await userEvent.type(field("Tags"), "th");
    await waitFor(() => expect(suggestionRequests(fetchMock)).toContain(`?typed=th&recipeId=${ID}`));
  });

  it("hides the suggestions once focus leaves the tags", async () => {
    await openNew({ suggestions: () => ["curry"] });
    await userEvent.click(field("Tags"));
    await waitFor(() => expect(suggested()).toEqual(["curry"]));
    await userEvent.click(field("Name"));
    expect(screen.queryByRole("group", { name: "Suggested tags" })).not.toBeInTheDocument();
  });

  it("ties a refused tag's message to the tags field, naming the tag", async () => {
    await openEdit({ change: () => refused(400, "tag.tooLong", "A tag must be at most 30 characters.", "tags[2]") });
    await userEvent.type(field("Tags"), ", a very long tag indeed");
    await save();
    await screen.findByText("Not saved. Fix the field marked below.");
    expect(field("Tags")).toHaveAccessibleDescription("“a very long tag indeed”: A tag must be at most 30 characters.");
  });
});

describe("REC-7 photo", () => {
  it("offers only JPEG, PNG and WebP, so an iPhone converts HEIC photos", async () => {
    await openNew();
    expect(screen.getByLabelText("Add photo")).toHaveAttribute("accept", "image/jpeg,image/png,image/webp");
  });

  it("uploads a picked photo on Save as multipart PUT with one file part and the session cookie", async () => {
    const withPhoto = { ...PAD_THAI, hasPhoto: true };
    let stored = PAD_THAI;
    const { fetchMock, router, queryClient } = await openEdit({
      recipes: { [ID]: () => stored },
      change: () => (stored = withPhoto),
    });
    queryClient.setQueryData(recipeKeys.list({ name: "", tags: [] }), []);
    const file = jpeg();
    await userEvent.upload(screen.getByLabelText("Add photo"), file);
    expect(screen.getByRole("img", { name: "New photo" })).toHaveAttribute("src", "blob:preview");
    expect(changes(fetchMock)).toEqual([]);
    await save();

    await waitFor(() => expect(router.state.location.pathname).toBe(`/recipes/${ID}`));
    const sent = changes(fetchMock);
    // The content is unchanged, so only the photo is sent.
    expect(sent.map((c) => `${c.method} ${c.path}`)).toEqual([`PUT /recipes/${ID}/photo`]);
    expect(sent[0]?.credentials).toBe("include");
    expect(sent[0]?.contentType).toBeUndefined();
    const parts = [...(sent[0]?.body as FormData).entries()];
    expect(parts).toHaveLength(1);
    expect(parts[0]?.[1]).toBe(file);
    expect(queryClient.getQueryData(recipeKeys.detail(ID))).toEqual(withPhoto);
    expect(queryClient.getQueryState(recipeKeys.list({ name: "", tags: [] }))?.isInvalidated).toBe(true);
  });

  it("for a new recipe, uploads the photo once the recipe is created, then opens it", async () => {
    const created = { ...PAD_THAI, id: NEW_ID };
    const { fetchMock, router } = await openNew({
      change: (method) => (method === "POST" ? jsonResponse(201, created) : { ...created, hasPhoto: true }),
      recipes: { [NEW_ID]: () => ({ ...created, hasPhoto: true }) },
    });
    await userEvent.type(field("Name"), "Pad Thai");
    await userEvent.type(field("Ingredients"), "Noodles");
    await userEvent.type(field("Steps"), "Cook.");
    await userEvent.upload(screen.getByLabelText("Add photo"), jpeg());
    await save();

    await waitFor(() => expect(router.state.location.pathname).toBe(`/recipes/${NEW_ID}`));
    expect(changes(fetchMock).map((c) => `${c.method} ${c.path}`)).toEqual(["POST /recipes", `PUT /recipes/${NEW_ID}/photo`]);
  });

  it.each([
    ["photo.tooLarge", 400, "The photo is larger than 15 MB. Choose a smaller one."],
    ["photo.unsupportedType", 400, "This file isn't a JPEG, PNG or WebP image."],
    ["photo.unreadable", 400, "This image can't be read. It may be damaged or incomplete."],
    ["photo.busy", 503, "Too many photos are being processed. Try again in a moment."],
  ])("keeps the saved content and the picked photo when the upload is refused with %s", async (code, status, message) => {
    const { router } = await openEdit({
      change: (_method, path) => (path.endsWith("/content") ? { ...PAD_THAI, name: "Pad Thai Jay" } : refused(status, code, message)),
    });
    await userEvent.type(field("Name"), " Jay");
    await userEvent.upload(screen.getByLabelText("Add photo"), jpeg());
    await save();

    const summary = await screen.findByRole("alert");
    expect(summary).toHaveTextContent("The recipe is saved, but the photo isn't.");
    expect(summary).toHaveFocus();
    expect(screen.getByRole("group", { name: "Photo" })).toHaveAccessibleDescription(message);
    expect(screen.getByRole("img", { name: "New photo" })).toBeInTheDocument();
    expect(field("Name")).toHaveValue("Pad Thai Jay");
    expect(router.state.location.pathname).toBe(`/recipes/${ID}/edit`);
  });

  it("tries only the photo again on the next Save, after it was busy", async () => {
    let uploads = 0;
    const { fetchMock, router } = await openEdit({
      change: (_method, path) => {
        if (path.endsWith("/content")) return { ...PAD_THAI, name: "Pad Thai Jay" };
        uploads += 1;
        return uploads === 1
          ? refused(503, "photo.busy", "Too many photos are being processed. Try again in a moment.")
          : { ...PAD_THAI, name: "Pad Thai Jay", hasPhoto: true };
      },
    });
    await userEvent.type(field("Name"), " Jay");
    await userEvent.upload(screen.getByLabelText("Add photo"), jpeg());
    await save();
    await screen.findByText("The recipe is saved, but the photo isn't.");
    await save();

    await waitFor(() => expect(router.state.location.pathname).toBe(`/recipes/${ID}`));
    expect(changes(fetchMock).map((c) => `${c.method} ${c.path}`)).toEqual([
      `PUT /recipes/${ID}/content`,
      `PUT /recipes/${ID}/photo`,
      `PUT /recipes/${ID}/photo`,
    ]);
  });

  it("for a new recipe whose photo fails, stays on the form for the created recipe, so Save doesn't create it twice", async () => {
    let uploads = 0;
    const created = { ...PAD_THAI, id: NEW_ID };
    const { fetchMock, router } = await openNew({
      change: (method) => {
        if (method === "POST") return jsonResponse(201, created);
        uploads += 1;
        return uploads === 1 ? refused(503, "photo.busy", "Too many photos are being processed. Try again in a moment.") : created;
      },
      recipes: { [NEW_ID]: () => created },
    });
    await userEvent.type(field("Name"), "Pad Thai");
    await userEvent.type(field("Ingredients"), "Noodles");
    await userEvent.type(field("Steps"), "Cook.");
    await userEvent.upload(screen.getByLabelText("Add photo"), jpeg());
    await save();
    await screen.findByText("The recipe is saved, but the photo isn't.");
    expect(screen.getByRole("heading", { level: 1, name: "Edit recipe" })).toBeInTheDocument();

    await save();
    await waitFor(() => expect(router.state.location.pathname).toBe(`/recipes/${NEW_ID}`));
    expect(changes(fetchMock).map((c) => `${c.method} ${c.path}`)).toEqual([
      "POST /recipes",
      `PUT /recipes/${NEW_ID}/photo`,
      `PUT /recipes/${NEW_ID}/photo`,
    ]);
  });

  it.each([
    ["a file over 15 MB", "big.jpg", "image/jpeg", 15 * 1024 * 1024 + 1, "The photo is larger than 15 MB. Choose a smaller one."],
    ["a HEIC photo", "IMG_0001.HEIC", "image/heic", 1000, "HEIC photos can't be used. Choose a JPEG instead."],
    ["a file that isn't an image", "notes.txt", "text/plain", 1000, "Choose a JPEG, PNG or WebP photo."],
  ])("refuses %s before uploading it", async (_what, name, type, size, message) => {
    const { fetchMock } = await openEdit({ change: () => PAD_THAI });
    const file = new File(["x"], name, { type });
    Object.defineProperty(file, "size", { value: size });
    // As if chosen some way the picker doesn't filter, such as from Files.
    await userEvent.setup({ applyAccept: false }).upload(screen.getByLabelText("Add photo"), file);

    expect(screen.getByRole("group", { name: "Photo" })).toHaveAccessibleDescription(message);
    expect(screen.queryByRole("img", { name: "New photo" })).not.toBeInTheDocument();
    await save();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument());
    expect(changes(fetchMock)).toEqual([]);
  });

  it("removes the photo with DELETE on Save", async () => {
    const withPhoto = { ...PAD_THAI, hasPhoto: true };
    const { fetchMock, router } = await openEdit({ change: () => PAD_THAI }, withPhoto);
    expect(screen.getByRole("img", { name: "Current photo" })).toHaveAttribute("src", `${API}/recipes/${ID}/photo`);
    await userEvent.click(button("Remove photo"));
    expect(screen.queryByRole("img", { name: "Current photo" })).not.toBeInTheDocument();
    expect(screen.getByText(/The photo will be removed when you save\./)).toBeInTheDocument();
    await save();

    await waitFor(() => expect(router.state.location.pathname).toBe(`/recipes/${ID}`));
    expect(changes(fetchMock)).toEqual([
      { method: "DELETE", path: `/recipes/${ID}/photo`, body: {}, contentType: "application/json", credentials: "include" },
    ]);
  });

  it("keeps the photo after all with Keep the photo, sending nothing", async () => {
    const { fetchMock } = await openEdit({}, { ...PAD_THAI, hasPhoto: true });
    await userEvent.click(button("Remove photo"));
    await userEvent.click(button("Keep the photo"));
    expect(screen.getByRole("img", { name: "Current photo" })).toBeInTheDocument();
    await save();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument());
    expect(changes(fetchMock)).toEqual([]);
  });
});

describe("Edit form: Cancel and Save replace the navigation row (docs/mockups/README.md)", () => {
  it("shows Cancel, the title and Save in place of the navigation, which returns after leaving", async () => {
    const { router } = await openEdit();
    expect(screen.queryByRole("navigation", { name: "Main" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Catalog" })).not.toBeInTheDocument();
    const bar = screen.getByRole("banner");
    expect(within(bar).getAllByRole("button").map((b) => b.textContent)).toEqual(["Cancel", "Save"]);
    expect(within(bar).getByRole("heading", { level: 1, name: "Edit recipe" })).toBeInTheDocument();

    await userEvent.click(button("Cancel"));
    expect(router.state.location.pathname).toBe(`/recipes/${ID}`);
    expect(await screen.findByRole("navigation", { name: "Main" })).toBeInTheDocument();
  });

  it("leaves a new recipe without changes for the list", async () => {
    const { router, fetchMock } = await openNew();
    await userEvent.click(button("Cancel"));
    expect(router.state.location.pathname).toBe("/");
    expect(changes(fetchMock)).toEqual([]);
  });

  it("leaves at once on Cancel with unsaved changes, without asking or saving", async () => {
    const { router, fetchMock } = await openEdit();
    await userEvent.type(field("Name"), " Jay");
    await userEvent.upload(screen.getByLabelText("Add photo"), jpeg());
    await userEvent.click(button("Cancel"));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/recipes/${ID}`);
    expect(changes(fetchMock)).toEqual([]);
  });

  it("leaves with unsaved changes some other way, such as the browser's back button, without asking or saving", async () => {
    const { router, fetchMock } = await openEdit();
    await userEvent.type(field("Ingredients"), " (wide)");
    await act(() => router.navigate("/"));
    expect(router.state.location.pathname).toBe("/");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(changes(fetchMock)).toEqual([]);
  });

  it("doesn't have the browser warn on closing or reloading the page, even with unsaved changes", async () => {
    await openEdit();
    await userEvent.type(field("Name"), " Jay");
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it("goes back to the page the editor came from on Cancel, when there is one in the app", async () => {
    mockRecipeApi({ recipes: { [ID]: () => PAD_THAI } });
    const router = createMemoryRouter(routes, { initialEntries: ["/", `/recipes/${ID}/edit`], initialIndex: 1 });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    await screen.findByRole("textbox", { name: "Name" });
    await userEvent.click(button("Cancel"));
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(router.state.historyAction).toBe("POP");
  });
});

describe("REC-5, REC-10 the form starts from the recipe as saved", () => {
  it("waits for a change still being saved from the recipe view, starting from the recipe the server then has", async () => {
    let answer: (response: Response) => void = () => {};
    let stored = PAD_THAI;
    const fetchMock = mockRecipeApi({
      recipes: { [ID]: () => stored },
      change: (_method, path) => (path.endsWith("/cookings") ? new Promise<Response>((resolve) => (answer = resolve)) : stored),
    });
    const { router } = renderAt(`/recipes/${ID}`);
    await userEvent.click(await screen.findByRole("button", { name: "I cooked this today" }));
    await userEvent.click(screen.getByRole("link", { name: "Edit" }));
    expect(screen.getByText("Loading recipe…")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Name" })).not.toBeInTheDocument();

    // Changed on another device meanwhile; the form must start from this, not the copy from before the change.
    stored = { ...PAD_THAI, tags: ["dinner"] };
    answer(jsonResponse(200, stored));
    await screen.findByRole("textbox", { name: "Name" });
    expect(field("Tags")).toHaveValue("dinner");
    await userEvent.type(field("Name"), "!");
    await save();
    await waitFor(() => expect(router.state.location.pathname).toBe(`/recipes/${ID}`));
    expect(changes(fetchMock).at(-1)?.body).toMatchObject({ name: "Pad Thai!", tags: ["dinner"] });
  });

  it("waits for the recipe to be reloaded rather than starting from a cached copy that may be out of date", async () => {
    let stored = PAD_THAI;
    mockRecipeApi({ recipes: { [ID]: () => stored } });
    renderAt(`/recipes/${ID}`);
    await screen.findByRole("heading", { level: 1, name: "Pad Thai" });
    // Changed on another device meanwhile.
    stored = { ...PAD_THAI, name: "Pad See Ew" };
    await userEvent.click(screen.getByRole("link", { name: "Edit" }));
    expect(await screen.findByRole("textbox", { name: "Name" })).toHaveValue("Pad See Ew");
  });

  it("shows not found, not the cached copy, when the recipe was moved to the trash meanwhile (REC-4, REC-17)", async () => {
    let trashed = false;
    mockRecipeApi({
      recipes: { [ID]: () => (trashed ? jsonResponse(404, { errors: [{ code: "notFound", message: "Not found." }] }) : PAD_THAI) },
    });
    renderAt(`/recipes/${ID}`);
    await screen.findByRole("heading", { level: 1, name: "Pad Thai" });
    trashed = true;
    await userEvent.click(screen.getByRole("link", { name: "Edit" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Recipe not found" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Name" })).not.toBeInTheDocument();
  });

  it("shows the load error, not the cached copy, when the reload fails", async () => {
    let failing = false;
    mockRecipeApi({ recipes: { [ID]: () => (failing ? jsonResponse(500, { errors: [] }) : PAD_THAI) } });
    renderAt(`/recipes/${ID}`);
    await screen.findByRole("heading", { level: 1, name: "Pad Thai" });
    failing = true;
    await userEvent.click(screen.getByRole("link", { name: "Edit" }));
    expect(await screen.findByText("Couldn't load the recipe. Check the connection and try again.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Name" })).not.toBeInTheDocument();

    failing = false;
    await userEvent.click(button("Try again"));
    expect(await screen.findByRole("textbox", { name: "Name" })).toHaveValue("Pad Thai");
  });
});

describe("REC-1, REC-5 leaving while a save is in flight", () => {
  it("can't Cancel until the save is done", async () => {
    let answer: (response: Response) => void = () => {};
    const { router } = await openEdit({ change: () => new Promise<Response>((resolve) => (answer = resolve)) });
    await userEvent.type(field("Name"), " Jay");
    await save();
    // aria-disabled rather than disabled, so it keeps focus while the save runs.
    expect(button("Cancel")).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(button("Cancel"));
    expect(router.state.location.pathname).toBe(`/recipes/${ID}/edit`);

    answer(jsonResponse(200, { ...PAD_THAI, name: "Pad Thai Jay" }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/recipes/${ID}`));
  });

  it("never navigates once the form has gone, such as when the session ended during the save", async () => {
    let answer: (response: Response) => void = () => {};
    const { router, queryClient } = await openEdit({ change: () => new Promise<Response>((resolve) => (answer = resolve)) });
    await userEvent.type(field("Name"), " Jay");
    await save();
    act(() => queryClient.setQueryData(ME_QUERY_KEY, VISITOR));
    await screen.findByRole("heading", { level: 1, name: "Sign in to see this" });
    await act(() => router.navigate("/account"));

    answer(jsonResponse(200, { ...PAD_THAI, name: "Pad Thai Jay" }));
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(router.state.location.pathname).toBe("/account");
  });
});

describe("REC-7 a replaced or removed photo is shown afresh", () => {
  it("gives the photo a new address after an upload, so the browser doesn't show the old image", async () => {
    let stored = { ...PAD_THAI, hasPhoto: true };
    const { router } = await openEdit({ recipes: { [ID]: () => stored }, change: () => stored }, stored);
    const before = screen.getByRole("img", { name: "Current photo" }).getAttribute("src");
    expect(before).toBe(`${API}/recipes/${ID}/photo`);
    await userEvent.upload(screen.getByLabelText("Replace photo"), jpeg());
    stored = { ...stored };
    await save();
    await waitFor(() => expect(router.state.location.pathname).toBe(`/recipes/${ID}`));
    const after = (await screen.findByRole("img", { name: "Pad Thai photo" })).getAttribute("src");
    expect(after).not.toBe(before);
    expect(after?.startsWith(`${API}/recipes/${ID}/photo?`)).toBe(true);
  });
});

describe("REC-24 servings in the form", () => {
  const SERVINGS_HINT = "Optional. How many people it serves, 1 to 100.";

  it("is an optional field, empty for a new recipe, on a number keyboard", async () => {
    await openNew();
    expect(field("Servings")).toHaveValue("");
    expect(field("Servings")).toHaveAccessibleDescription(SERVINGS_HINT);
    expect(field("Servings")).toHaveAttribute("inputmode", "numeric");
  });

  it("sends servings 4 on create", async () => {
    const { fetchMock } = await openNew({
      change: () => jsonResponse(201, { ...PAD_THAI, id: NEW_ID, servings: 4 }),
      recipes: { [NEW_ID]: () => ({ ...PAD_THAI, id: NEW_ID, servings: 4 }) },
    });
    await userEvent.type(field("Name"), "Pad Thai");
    await userEvent.type(field("Ingredients"), "2 eggs");
    await userEvent.type(field("Steps"), "Fry.");
    await userEvent.type(field("Servings"), "4");
    await save();
    await waitFor(() => expect(changes(fetchMock)).toHaveLength(1));
    expect(changes(fetchMock)[0]?.body).toMatchObject({ servings: 4 });
  });

  it("spec example: left empty, no servings are sent", async () => {
    const { fetchMock } = await openNew({
      change: () => jsonResponse(201, { ...PAD_THAI, id: NEW_ID }),
      recipes: { [NEW_ID]: () => ({ ...PAD_THAI, id: NEW_ID }) },
    });
    await userEvent.type(field("Name"), "Pad Thai");
    await userEvent.type(field("Ingredients"), "2 eggs");
    await userEvent.type(field("Steps"), "Fry.");
    await save();
    await waitFor(() => expect(changes(fetchMock)).toHaveLength(1));
    expect(changes(fetchMock)[0]?.body).not.toHaveProperty("servings");
  });

  it("starts an edit with the recipe's servings, and sends none once cleared", async () => {
    const { fetchMock } = await openEdit({ change: () => PAD_THAI }, { ...PAD_THAI, servings: 4 });
    expect(field("Servings")).toHaveValue("4");
    await userEvent.clear(field("Servings"));
    await save();
    await waitFor(() => expect(changes(fetchMock)).toHaveLength(1));
    expect(changes(fetchMock)[0]?.body).not.toHaveProperty("servings");
  });

  it.each([
    ["0", 0],
    ["2.5", 2.5],
    ["101", 101],
  ])("spec example: sends %j and shows the server's refusal at the field", async (typed, sent) => {
    const message = "Servings must be between 1 and 100.";
    const { fetchMock } = await openEdit({ change: () => refused(400, "servings.outOfRange", message, "servings") });
    await userEvent.type(field("Servings"), typed);
    await save();
    expect(await screen.findByText("Not saved. Fix the field marked below.")).toBeInTheDocument();
    expect(changes(fetchMock)[0]?.body).toMatchObject({ servings: sent });
    expect(field("Servings")).toHaveAttribute("aria-invalid", "true");
    expect(field("Servings")).toHaveAccessibleDescription(`${message} ${SERVINGS_HINT}`);
  });

  it("refuses text that isn't a number in the browser", async () => {
    const { fetchMock } = await openEdit({ change: () => PAD_THAI });
    await userEvent.type(field("Servings"), "four");
    await save();
    expect(await screen.findByText("Not saved. Fix the field marked below.")).toBeInTheDocument();
    expect(field("Servings")).toHaveAccessibleDescription(`Enter the number of people, like 4. ${SERVINGS_HINT}`);
    expect(changes(fetchMock)).toEqual([]);
  });
});

describe("REC-28 ingredient groups in the form", () => {
  /** The groups listed under the Ingredients box, or undefined when the list isn't shown. */
  function groupsRead(): string[] | undefined {
    const list = screen.queryByRole("list", { name: "Ingredient groups" });
    return list === null ? undefined : within(list).getAllByRole("listitem").map((li) => li.textContent ?? "");
  }

  it("shows the hint under the Ingredients box only", async () => {
    await openNew();
    expect(screen.getAllByText(GROUPS_HINT)).toHaveLength(1);
    expect(field("Ingredients")).toHaveAccessibleDescription(expect.stringContaining(GROUPS_HINT));
    for (const name of ["Prep", "Steps", "Name", "Tags"]) {
      expect(field(name)).not.toHaveAccessibleDescription(expect.stringContaining(GROUPS_HINT));
    }
  });

  it("lists the groups read as the editor types, only while there is a heading", async () => {
    await openNew();
    await userEvent.type(field("Ingredients"), "2 eggs{Enter}1 lime");
    expect(groupsRead()).toBeUndefined();

    await userEvent.type(field("Ingredients"), "{Enter}Dough:");
    expect(groupsRead()).toEqual(["No heading · 2", "Dough · 0"]);

    await userEvent.type(field("Ingredients"), "{Enter}3 cups flour{Enter}{Enter}1 tsp salt{Enter}  Icing :  {Enter}1 cup sugar");
    expect(groupsRead()).toEqual(["No heading · 2", "Dough · 2", "Icing · 1"]);

    await userEvent.clear(field("Ingredients"));
    await userEvent.type(field("Ingredients"), "Serve with: rice{Enter}:");
    expect(groupsRead()).toBeUndefined();
  });

  it('leaves out "No heading" when nothing comes before the first heading', async () => {
    await openEdit({}, { ...PAD_THAI, ingredients: ["Dough:", "3 cups flour", "Icing:", "1 cup sugar"] });
    expect(field("Ingredients")).toHaveValue("Dough:\n3 cups flour\nIcing:\n1 cup sugar");
    expect(groupsRead()).toEqual(["Dough · 1", "Icing · 1"]);
  });

  it("sends headings as typed, as ingredient lines", async () => {
    const { fetchMock } = await openEdit({ change: () => PAD_THAI });
    await userEvent.clear(field("Ingredients"));
    await userEvent.type(field("Ingredients"), "Dough:{Enter}3 cups flour");
    await save();
    await waitFor(() => expect(changes(fetchMock)).toHaveLength(1));
    expect(changes(fetchMock)[0]?.body).toMatchObject({ ingredients: ["Dough:", "3 cups flour"] });
  });

  it("shows the server's refusal of a heading with no ingredients on its line", async () => {
    const message = '"Icing" has no ingredients. Add them under its heading, or remove the heading.';
    await openEdit({ change: () => refused(400, "ingredients.emptyGroup", message, "ingredients[2]") });
    await userEvent.clear(field("Ingredients"));
    await userEvent.type(field("Ingredients"), "Dough:{Enter}3 cups flour{Enter}Icing:");
    await save();
    await screen.findByText("Not saved. Fix the field marked below.");
    expect(field("Ingredients")).toHaveAccessibleDescription(`Line 3: ${message} ${SYMBOLS_HINT} ${GROUPS_HINT}`);
  });
});
