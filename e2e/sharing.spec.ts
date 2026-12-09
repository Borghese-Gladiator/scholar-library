import { expect, test } from "@playwright/test";
import { freshUser, newNote, synced } from "./helpers";

test("a shared note is read only for the other user, and sharing can stop", async ({ browser }) => {
  const me = await freshUser(browser, "me@scholar-library.local");
  const other = await freshUser(browser, "other@scholar-library.local");

  await newNote(me.page, "Private one", "mine only");
  await newNote(me.page, "Visible one", "look at this");
  await synced(me.page);

  await other.page.getByRole("button", { name: /^Shared with me/ }).click();
  await expect(other.page.getByText("Nothing is shared with you.")).toBeVisible();

  await me.page.getByRole("button", { name: "Share note" }).click();
  await synced(me.page);

  await other.page.reload();
  await other.page.getByRole("button", { name: /^Shared with me/ }).click();
  await expect(other.page.getByRole("button", { name: /Visible one/ })).toBeVisible();
  await expect(other.page.getByRole("button", { name: /Private one/ })).toHaveCount(0);
  await expect(other.page.getByText(/read only/)).toBeVisible();
  await expect(other.page.getByLabel("Note title")).toHaveJSProperty("readOnly", true);
  await expect(other.page.getByRole("button", { name: "Pin note" })).toHaveCount(0);

  await other.page.getByRole("button", { name: "More actions" }).click();
  await other.page.getByRole("menuitem", { name: "Duplicate to my notes" }).click();
  await other.page.getByRole("button", { name: /^Notes/ }).click();
  await expect(other.page.getByRole("button", { name: /Visible one/ })).toBeVisible();

  await me.page.getByRole("button", { name: /Visible one/ }).click();
  await me.page.getByRole("button", { name: "Stop sharing" }).click();
  await synced(me.page);
  await other.page.reload();
  await other.page.getByRole("button", { name: /^Shared with me/ }).click();
  await expect(other.page.getByText("Nothing is shared with you.")).toBeVisible();

  await me.ctx.close();
  await other.ctx.close();
});
