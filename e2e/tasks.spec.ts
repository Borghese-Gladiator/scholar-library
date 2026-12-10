import { expect, test } from "@playwright/test";
import { freshUser, newNote } from "./helpers";

const p = (n: number) => String(n).padStart(2, "0");
const localDay = (d = new Date()) => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;

test("a task with a date shows in Today and in Calendar", async ({ browser }) => {
  const { ctx, page } = await freshUser(browser);
  const task = `Pay rent ${Date.now()}`;
  const day = localDay();
  await newNote(page, "Bills", `- [ ] ${task} @${day}`);
  const nav = page.getByRole("navigation", { name: "Tasks" });

  await nav.getByRole("button", { name: /^Today/ }).click();
  await expect(page.getByRole("main").getByRole("button", { name: task })).toBeVisible();

  await nav.getByRole("button", { name: /^Calendar/ }).click();
  const cell = page.locator(`[data-date="${day}"]`);
  await cell.getByRole("button", { name: task }).click();
  await expect(page.getByLabel("Note title")).toHaveValue("Bills");
  await ctx.close();
});
