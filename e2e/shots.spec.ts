import { test } from "@playwright/test";
import { freshUser, newNote, synced } from "./helpers";

test("screenshots", async ({ browser }) => {
  test.skip(!process.env.SHOTS, "screenshots only on request");
  const { ctx, page } = await freshUser(browser);
  await newNote(page, "1 - IN PROGRESS", "- cook: dinner\n- [ ] Plaid integration\n- [ ] UI revamp");
  await page.getByRole("button", { name: "Pin note" }).click();
  await newNote(page, "2026 Goals", "# 2026 Goals\nbecome my ideal self");
  await synced(page);
  await page.screenshot({ path: process.env.SHOTS + "/desktop.png" });
  await page.getByRole("button", { name: "Preview" }).click();
  await page.screenshot({ path: process.env.SHOTS + "/preview.png" });
  await ctx.close();
  const m = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const p = await m.newPage();
  await p.goto("/");
  await p.getByLabel("Email").fill("me@scholar-library.local");
  await p.getByLabel("Password").fill("scholar-library-dev");
  await p.getByRole("button", { name: "Sign in" }).click();
  await p.getByLabel("Note list").waitFor();
  await p.screenshot({ path: process.env.SHOTS + "/mobile.png" });
  await m.close();
});
