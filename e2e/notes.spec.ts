import { expect, test } from "@playwright/test";
import { freshUser, newNote, synced } from "./helpers";

test("create, reload, pin, archive, trash, restore", async ({ browser }) => {
  const { ctx, page } = await freshUser(browser);
  await newNote(page, "Test", "hello");
  await synced(page);
  await page.reload();
  await expect(page.getByRole("button", { name: /Test/ })).toBeVisible();
  await expect(page.locator(".cm-content")).toContainText("hello");

  await page.getByRole("button", { name: "Pin note" }).click();
  await expect(page.getByLabel("Pinned")).toBeVisible();

  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByRole("button", { name: /^Test/ })).toHaveCount(0);
  await page.getByRole("button", { name: /^Archived/ }).click();
  await expect(page.getByRole("button", { name: /Test/ })).toBeVisible();

  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Move to Trash" }).click();
  await page.getByRole("button", { name: /^Trash/ }).click();
  await expect(page.getByRole("button", { name: /Test/ })).toBeVisible();

  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Restore" }).click();
  await page.getByRole("button", { name: /^Archived/ }).click();
  await expect(page.getByRole("button", { name: /Test/ })).toBeVisible();

  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Unarchive" }).click();
  await page.getByRole("button", { name: /^Notes/ }).click();
  await expect(page.getByRole("button", { name: /Test/ })).toBeVisible();
  await ctx.close();
});

test("title rules: empty title uses first body line", async ({ browser }) => {
  const { ctx, page } = await freshUser(browser);
  await page.getByRole("button", { name: "New note" }).first().click();
  await page.getByLabel("Note title").press("Enter");
  await page.locator(".cm-content").click();
  await page.keyboard.type("## Heading line");
  await expect(page.getByTestId("note-pane")).toBeVisible();
  await expect(page.locator("[data-note-id]").first()).toContainText("Heading line");
  await ctx.close();
});

test("preview: task click edits text, script does not run", async ({ browser }) => {
  const { ctx, page } = await freshUser(browser);
  let dialogs = 0;
  page.on("dialog", (d) => {
    dialogs++;
    void d.dismiss();
  });
  await newNote(page, "Md", "- [ ] task");
  await page.keyboard.press("Enter");
  await page.keyboard.type("<script>alert(1)</script> https://example.com");
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByTestId("preview").getByRole("link", { name: "https://example.com" })).toBeVisible();
  await page.getByTestId("preview").getByRole("checkbox").first().click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.locator(".cm-content")).toContainText("- [x] task");
  expect(dialogs).toBe(0);
  await ctx.close();
});

test("paste inserts plain text and a link over a selection", async ({ browser }) => {
  const { ctx, page } = await freshUser(browser);
  await newNote(page, "Paste", "docs");
  await page.keyboard.press("ControlOrMeta+a");
  await page.evaluate(() => {
    const el = document.querySelector(".cm-content")!;
    const dt = new DataTransfer();
    dt.setData("text/plain", "https://example.com/a");
    dt.setData("text/html", "<b>bold</b>");
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(page.locator(".cm-content")).toContainText("[docs](https://example.com/a)");
  await ctx.close();
});

test("an image pastes offline and shows in preview", async ({ browser }) => {
  const { ctx, page } = await freshUser(browser);
  await newNote(page, "Img", "");
  await page.getByLabel("Note title").press("Enter");
  await page.locator(".cm-content").click();
  await ctx.setOffline(true);
  await page.evaluate(async () => {
    const b64 =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], "a.png", { type: "image/png" }));
    document.querySelector(".cm-content")!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(page.locator(".cm-content")).toContainText("folio://sha256-");
  await expect(page.getByRole("status")).toContainText("Saved on this device");
  await ctx.setOffline(false);
  await synced(page);
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByTestId("preview").locator("img")).toHaveAttribute("src", /^blob:/);
  await ctx.close();
});

test("edits made offline survive reload and sync later", async ({ browser }) => {
  const { ctx, page } = await freshUser(browser);
  await newNote(page, "Offline", "start");
  await synced(page);
  await ctx.setOffline(true);
  await page.locator(".cm-content").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" more");
  await expect(page.getByRole("status")).toContainText("Saved on this device");
  await page.reload();
  await expect(page.locator(".cm-content")).toContainText("start more");
  await ctx.setOffline(false);
  await synced(page);
  await ctx.close();
});

test("two devices edit the same note offline and both edits stay", async ({ browser }) => {
  const a = await freshUser(browser);
  await newNote(a.page, "Shared doc", "base");
  await synced(a.page);

  const b = await freshUser(browser);
  await b.page.getByRole("button", { name: /Shared doc/ }).click();
  await expect(b.page.locator(".cm-content")).toContainText("base");

  await a.ctx.setOffline(true);
  await b.ctx.setOffline(true);
  await a.page.locator(".cm-content").click();
  await a.page.keyboard.press("End");
  await a.page.keyboard.type(" from-A");
  await b.page.locator(".cm-content").click();
  await b.page.keyboard.press("End");
  await b.page.keyboard.type(" from-B");
  await a.ctx.setOffline(false);
  await b.ctx.setOffline(false);
  await synced(a.page);
  await synced(b.page);
  await a.page.reload();
  await b.page.reload();
  for (const p of [a.page, b.page]) {
    await expect(p.locator(".cm-content")).toContainText("from-A");
    await expect(p.locator(".cm-content")).toContainText("from-B");
  }
  await a.ctx.close();
  await b.ctx.close();
});

test("trash on one device loses to a newer edit on another", async ({ browser }) => {
  const a = await freshUser(browser);
  await newNote(a.page, "Race", "x");
  await synced(a.page);
  const b = await freshUser(browser);
  await b.page.getByRole("button", { name: /Race/ }).click();

  await a.ctx.setOffline(true);
  await b.ctx.setOffline(true);
  await a.page.getByRole("button", { name: "More actions" }).click();
  await a.page.getByRole("menuitem", { name: "Move to Trash" }).click();
  await b.page.waitForTimeout(50);
  await b.page.locator(".cm-content").click();
  await b.page.keyboard.type("edited ");
  await a.ctx.setOffline(false);
  await b.ctx.setOffline(false);
  await synced(a.page);
  await synced(b.page);
  await a.page.reload();
  await a.page.getByRole("button", { name: /^Notes/ }).click();
  await expect(a.page.getByRole("button", { name: /Race/ })).toBeVisible();
  await a.ctx.close();
  await b.ctx.close();
});

test("priority tasks: Notes group, Preview chip, and Priority view", async ({ browser }) => {
  const { ctx, page } = await freshUser(browser);
  const list = page.getByRole("region", { name: "Note list" });
  await newNote(page, "Shop", "- [ ] Buy milk !3");
  await newNote(page, "Errands", "- [ ] Call bank !1");
  await newNote(page, "Plain", "- [ ] Walk");

  await expect(list.getByRole("heading", { name: "Priority", exact: true })).toBeVisible();
  await expect(list.locator("[data-note-id]").first()).toContainText("Errands");

  await list.getByRole("button", { name: /^Errands/ }).click();
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByTestId("preview").getByTitle("Priority 1")).toHaveText("P1");
  await expect(page.getByTestId("preview")).not.toContainText("!1");

  await page.getByRole("button", { name: /^Priority/ }).click();
  await expect(list.getByRole("heading", { name: "Priority 1" })).toBeVisible();
  await expect(list.getByRole("heading", { name: "Priority 3" })).toBeVisible();
  await expect(list.getByRole("checkbox", { name: "Complete Buy milk" })).toBeVisible();
  await expect(list.getByText("Walk")).toHaveCount(0);
  await list.getByRole("checkbox", { name: "Complete Call bank" }).click();
  await expect(list.getByRole("checkbox", { name: "Complete Call bank" })).toHaveCount(0);

  await page.getByRole("button", { name: /^Notes/ }).click();
  await expect(list.getByRole("heading", { name: "Priority", exact: true })).toHaveCount(0);
  await list.getByRole("button", { name: /^Errands/ }).click();
  await expect(page.locator(".cm-content")).toContainText("- [x] Call bank !1");
  await ctx.close();
});
