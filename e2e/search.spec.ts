import { expect, test } from "@playwright/test";
import { freshUser, newNote } from "./helpers";

test("search with Notes and Archived finds and opens an archived note", async ({ browser }) => {
  const { ctx, page } = await freshUser(browser);
  const title = `Old receipt ${Date.now()}`;
  await newNote(page, title, "paid");
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();

  await page.getByRole("searchbox", { name: "Search notes" }).fill(title);
  const row = page.locator("[data-note-id]", { hasText: title });
  await expect(row).toHaveCount(0);

  await page.getByRole("button", { name: "Search scope" }).click();
  await page.getByRole("menuitemradio", { name: "Notes and Archived" }).click();
  await expect(row).toContainText("Archived");
  await row.click();
  await expect(page.getByLabel("Note title")).toHaveValue(title);
  await expect(page.getByTestId("note-pane")).toContainText("Archived");
  await ctx.close();
});
