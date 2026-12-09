import { expect, type Browser, type Page } from "@playwright/test";

export async function signIn(page: Page, email = "me@scholar-library.local") {
  await page.goto("/");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("scholar-library-dev");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "New note" }).first()).toBeVisible();
}

export async function freshUser(browser: Browser, email = "me@scholar-library.local") {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signIn(page, email);
  return { ctx, page };
}

export async function newNote(page: Page, title: string, body = "") {
  await page.getByRole("button", { name: "New note" }).first().click();
  const t = page.getByLabel("Note title");
  await t.fill(title);
  if (body) {
    await t.press("Enter");
    await page.locator(".cm-content").click();
    await page.keyboard.type(body);
  }
}

export const synced = (page: Page) => expect(page.getByRole("status")).toContainText("Synced", { timeout: 15_000 });
