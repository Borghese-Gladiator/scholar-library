import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("manifest, service worker, and offline reload", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const res = await page.request.get("/manifest.webmanifest");
  const m = await res.json();
  expect(m.name).toBeTruthy();
  expect(m.display).toBe("standalone");
  expect(m.icons.some((i: any) => i.sizes === "512x512")).toBe(true);

  await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await ctx.setOffline(true);
  await page.reload();
  await expect(page.getByRole("button", { name: "New note" }).first()).toBeVisible();
  await ctx.close();
});

test("works at phone width with a single column", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await ctx.newPage();
  await signIn(page);
  await expect(page.getByLabel("Note list")).toBeVisible();
  await page.getByRole("button", { name: "New note" }).first().click();
  await expect(page.getByTestId("note-pane")).toBeVisible();
  await expect(page.getByLabel("Note list")).toBeHidden();
  await page.getByRole("button", { name: "Back to list" }).click();
  await expect(page.getByLabel("Note list")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await ctx.close();
});
