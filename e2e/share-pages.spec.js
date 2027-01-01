import { test, expect } from "@playwright/test";
import { createRooms } from "./room-server.js";

const shoot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const ready = async (page) => { await page.locator(".sketchizi-tool-sidebar").waitFor(); await page.waitForTimeout(400); };

/** Ana has a tab of this kind open and shares it; Ben opens the link and is allowed to edit. */
async function share(browser, kind, prepare, { allow = true } = {}) {
  const server = createRooms();
  const [host, guest] = [await browser.newContext(), await browser.newContext()];
  await server.connect(host, "Ana");
  await server.connect(guest);
  const ana = await host.newPage(), ben = await guest.newPage(), problems = [];
  for (const page of [ana, ben]) page.on("pageerror", (error) => problems.push(String(error)));
  await ana.goto("/?editor=1");
  await ready(ana);
  await ana.getByRole("button", { name: "Create new tab" }).click();
  await ana.locator(`.canvas-tabs-create-option--${kind}`).click();
  await prepare(ana);
  await ana.getByRole("button", { name: "Share", exact: true }).click();
  await ana.getByRole("button", { name: "Collab", exact: true }).click();
  await expect(ana.getByLabel("Session name")).not.toHaveValue(""); // the name of the tab, ready to be typed over
  await ana.getByLabel("Session name").fill("Our plan");
  await shoot(ana, `share-start-${kind}`);
  await ana.getByRole("button", { name: "Start session" }).click();
  await expect.poll(() => server.only()?.clients.size).toBe(1);
  const link = `/collab/${server.only().id}`;
  await ben.goto(link);
  await ben.getByLabel("Your name").fill("Ben");
  await shoot(ben, "share-join");
  await ben.getByRole("button", { name: "Join session" }).click();
  await expect.poll(() => server.only().clients.size).toBe(2);
  const letBenEdit = async () => {
    await ben.locator(".session-ask").click();
    const allowBen = ana.getByRole("button", { name: "Allow Ben to edit" });
    if (!await allowBen.isVisible().catch(() => false)) await ana.locator(".session-group button, .session-people-button").first().click().catch(() => {});
    await allowBen.click();
    await expect(ben.locator(".session-ask")).toHaveCount(0);
    await ana.keyboard.press("Escape");
  };
  if (allow) await letBenEdit();
  return { server, ana, ben, problems, letBenEdit };
}

const lines = (page) => page.locator(".mdb-edit");
const text = (page) => lines(page).evaluateAll((all) => all.map((line) => line.textContent.replace(/[\u200b]/g, "").replace(/\u00a0/g, " ")).filter((line) => line.trim()));

test("a notebook: both write in one line at the same time, and Undo takes back one's own words only", async ({ browser }) => {
  test.setTimeout(60000);
  const { ana, ben, server, problems } = await share(browser, "markdown", async (page) => {
    await lines(page).last().click();
    await page.keyboard.press("Control+End");
    for (const line of ["Shopping", "Buy milk today", "The end"]) { await page.keyboard.press("Enter"); await page.keyboard.type(line); }
  });
  await expect.poll(() => text(ben).then((all) => all.slice(-3))).toEqual(["Shopping", "Buy milk today", "The end"]);
  await expect(ben.getByRole("tab", { name: /Our plan/ })).toBeVisible();
  await shoot(ben, "share-notebook-guest");

  const at = (page, words) => lines(page).filter({ hasText: words });
  await at(ana, "Buy milk").click(); await ana.keyboard.press("End");
  await at(ben, "Buy milk").click(); await ben.keyboard.press("Home");
  await Promise.all([ana.keyboard.type(" and bread for all", { delay: 35 }), ben.keyboard.type("Please, dear: ", { delay: 45 })]);
  const both = "Please, dear: Buy milk today and bread for all";
  for (const page of [ana, ben]) await expect.poll(() => text(page).then((all) => all.at(-2))).toBe(both);
  // The caret stayed with the letters around it.
  await ana.keyboard.type("!"); await ben.keyboard.type("+");
  for (const page of [ana, ben]) await expect.poll(() => text(page).then((all) => all.at(-2))).toBe("Please, dear: +Buy milk today and bread for all!");

  await at(ben, "The end").click(); await ben.keyboard.press("End"); await ben.keyboard.press("Enter"); await ben.keyboard.type("Ben was here");
  await expect.poll(() => text(ana).then((all) => all.at(-1))).toBe("Ben was here");
  await ana.keyboard.press("Control+z");
  await expect.poll(() => text(ana).then((all) => all.at(-2 - 1))).not.toContain("all!");
  for (const page of [ana, ben]) await expect.poll(() => text(page).then((all) => [all.at(-1), all.at(-3).startsWith("Please, dear: +Buy milk")])).toEqual(["Ben was here", true]);

  await ana.waitForTimeout(500);
  const quiet = server.only().updates;
  await ana.waitForTimeout(1000);
  expect(server.only().updates, "nothing goes round when nobody types").toBe(quiet);
  expect(await text(ana)).toEqual(await text(ben));

  // A refresh goes back in, for both, and nothing is doubled.
  const before = await text(ana);
  await ben.reload(); await expect.poll(() => server.only().clients.size).toBe(2);
  await expect.poll(() => text(ben)).toEqual(before);
  await ana.reload(); await expect.poll(() => server.only().clients.size).toBe(2);
  await expect.poll(() => text(ana)).toEqual(before);
  await at(ana, "The end").click(); await ana.keyboard.press("End"); await ana.keyboard.type(" again");
  await expect.poll(() => text(ben).then((all) => all.at(-2))).toBe("The end again");
  expect(problems).toEqual([]);
});

test("a notebook: someone who may only look cannot change it", async ({ browser }) => {
  const { ana, ben, server, letBenEdit } = await share(browser, "markdown", async (page) => { await lines(page).last().click(); await page.keyboard.press("Control+End"); await page.keyboard.press("Enter"); await page.keyboard.type("Only Ana writes"); }, { allow: false });
  await expect.poll(() => text(ben).then((all) => all.at(-1))).toBe("Only Ana writes");
  await lines(ben).last().click();
  await ben.keyboard.type("no"); await ben.keyboard.press("Backspace"); await ben.keyboard.press("Enter");
  await ben.waitForTimeout(600);
  expect((await text(ben)).at(-1)).toBe("Only Ana writes");
  expect(server.only().refused || 0).toBe(0);
  await shoot(ben, "share-notebook-viewer");
  await letBenEdit();
  await lines(ben).last().click(); await ben.keyboard.press("End"); await ben.keyboard.type(", and Ben");
  await expect.poll(() => text(ana).then((all) => all.at(-1))).toBe("Only Ana writes, and Ben");
});

test("a board: cards, moves and writing go both ways, and Undo takes back one's own only", async ({ browser }) => {
  test.setTimeout(60000);
  const { ana, ben, server, problems } = await share(browser, "thinking", async (page) => {
    await page.getByRole("button", { name: "Brain dump", exact: true }).click();
    const box = page.getByRole("textbox", { name: "Capture a thought" });
    for (const idea of ["First idea", "Second idea"]) { await box.fill(idea); await box.press("Enter"); }
    await page.getByRole("button", { name: "Place all" }).click();
    await expect(page.locator(".tb-card")).toHaveCount(2);
  });
  const titles = (page) => page.locator("textarea.tb-card-title").evaluateAll((all) => all.map((item) => item.value).sort());
  const card = (page, title) => page.locator(".tb-card").filter({ has: page.locator(`.tb-card-title-box[data-text="${title}"]`) });
  await expect.poll(() => titles(ben)).toEqual(["First idea", "Second idea"]);
  await shoot(ben, "share-board-guest");

  const place = (page, title) => card(page, title).evaluate((node) => node.style.left);
  const before = await place(ana, "First idea"), box = await card(ben, "First idea").boundingBox();
  await ben.mouse.move(box.x + box.width - 6, box.y + box.height - 6); await ben.mouse.down(); await ben.mouse.move(box.x + box.width + 120, box.y + box.height + 160, { steps: 6 }); await ben.mouse.up();
  await expect.poll(() => place(ana, "First idea")).not.toBe(before);
  await card(ana, "Second idea").dblclick();
  await ana.keyboard.press("End"); await ana.keyboard.type(" by Ana"); await ana.keyboard.press("Escape");
  await expect.poll(() => titles(ben)).toEqual(["First idea", "Second idea by Ana"]);
  await ben.keyboard.press("Escape"); await ben.keyboard.press("Control+z");
  await expect.poll(() => place(ana, "First idea")).toBe(before);
  expect(await titles(ben)).toEqual(["First idea", "Second idea by Ana"]);
  await ana.waitForTimeout(500);
  const quiet = server.only().updates;
  await ana.waitForTimeout(1000);
  expect(server.only().updates).toBe(quiet);
  expect(problems).toEqual([]);
});

test("a network: machines go both ways, and a viewer cannot move one", async ({ browser }) => {
  test.setTimeout(60000);
  const { ana, ben, server, problems, letBenEdit } = await share(browser, "network", async (page) => { await page.locator(".nl-root").getByRole("button", { name: /^Home/ }).click(); await expect(page.locator(".nl-device").first()).toBeVisible(); }, { allow: false });
  const count = await ana.locator(".nl-device").count();
  await expect(ben.locator(".nl-device")).toHaveCount(count);
  await expect(ben.locator(".nl-cable")).toHaveCount(await ana.locator(".nl-cable").count());
  const laptop = (page) => page.locator(".nl-device", { hasText: "Laptop" }), place = (page) => laptop(page).evaluate((node) => node.getAttribute("style"));
  const drag = async (page) => { const box = await laptop(page).boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2; await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 60, y + 80, { steps: 6 }); await page.mouse.up(); };
  const before = await place(ana);
  await drag(ben); await ben.waitForTimeout(500);
  expect(await place(ana)).toBe(before);
  await expect.poll(() => place(ben)).toBe(before);
  await shoot(ben, "share-network-viewer");
  await letBenEdit();
  await drag(ben);
  await expect.poll(() => place(ana)).not.toBe(before);
  expect(await place(ana)).toBe(await place(ben));
  await laptop(ana).click(); await ana.keyboard.press("Delete");
  await expect(ben.locator(".nl-device")).toHaveCount(count - 1);
  expect(server.only().refused || 0).toBe(0);
  expect(problems).toEqual([]);
});

test("a system design opens as one at the guest, also an empty one", async ({ browser }) => {
  const { ana, ben, problems } = await share(browser, "system-design", async () => {});
  await expect(ben.getByTestId("system-design-studio")).toBeVisible();
  await ana.getByTestId("system-design-studio").getByRole("button", { name: /^Order pipeline/ }).click();
  await expect(ben.locator(".sd-node", { hasText: "API gateway" })).toHaveCount(1);
  expect(problems).toEqual([]);
});

test("a page goes on being shared while another tab is open, and stays when the session ends", async ({ browser }) => {
  test.setTimeout(60000);
  const { ana, ben } = await share(browser, "markdown", async (page) => { await lines(page).last().click(); await page.keyboard.press("Control+End"); await page.keyboard.press("Enter"); await page.keyboard.type("Start"); });
  await expect.poll(() => text(ben).then((all) => all.at(-1))).toBe("Start");
  await ana.getByRole("tab").first().click();
  await expect(ana.locator(".mdb-edit")).toHaveCount(0);
  await lines(ben).last().click(); await ben.keyboard.press("End"); await ben.keyboard.type(" while away");
  await ben.waitForTimeout(700);
  await ana.getByRole("tab").last().click();
  await expect.poll(() => text(ana).then((all) => all.at(-1))).toBe("Start while away");
  await lines(ana).last().click(); await ana.keyboard.press("End"); await ana.keyboard.type(" and back");
  await expect.poll(() => text(ben).then((all) => all.at(-1))).toBe("Start while away and back");
  await ana.evaluate(() => { window.confirm = () => true; });
  await ana.close({ runBeforeUnload: false });
  await lines(ben).last().click(); await ben.keyboard.press("End"); await ben.keyboard.type("!");
  expect((await text(ben)).at(-1)).toBe("Start while away and back!");
});

test("a plain canvas is shared as before", async ({ browser }) => {
  const { ana, ben, server, problems } = await share(browser, "infinity", async (page) => {
    await page.locator(".excalidraw canvas.interactive").waitFor();
    await page.keyboard.press("r");
    await page.mouse.move(600, 350); await page.mouse.down(); await page.mouse.move(800, 480, { steps: 5 }); await page.mouse.up();
  });
  const shapes = () => [...server.only().elements.values()].filter((element) => !element.isDeleted);
  await expect.poll(() => shapes().length).toBe(1);
  expect(shapes()[0].type).toBe("rectangle");
  await ben.keyboard.press("r");
  await ben.mouse.move(500, 600); await ben.mouse.down(); await ben.mouse.move(620, 700, { steps: 5 }); await ben.mouse.up();
  await expect.poll(() => shapes().length).toBe(2);
  expect(problems).toEqual([]);
  await ana.close();
});

test("the host can remove someone, who keeps the page and cannot come back in", async ({ browser }) => {
  const { ana, ben, server, problems } = await share(browser, "markdown", async (page) => { await lines(page).last().click(); await page.keyboard.press("Control+End"); await page.keyboard.press("Enter"); await page.keyboard.type("Ours"); });
  await expect.poll(() => text(ben).then((all) => all.at(-1))).toBe("Ours");
  await ben.locator(".session-faces").click();
  await expect(ben.locator(".session-people")).toBeVisible();
  await expect(ben.getByRole("button", { name: /^Remove/ })).toHaveCount(0);
  await ben.keyboard.press("Escape");
  if (!await ana.locator(".session-people").isVisible()) await ana.locator(".session-faces").click();
  const row = ana.locator(".session-person", { hasText: "Ben" });
  await row.hover();
  await shoot(ana, "share-people");
  await ana.getByRole("button", { name: "Remove Ben from the session" }).click();
  await shoot(ana, "share-remove");
  await row.getByRole("button", { name: "Cancel" }).click();
  await row.hover();
  await ana.getByRole("button", { name: "Remove Ben from the session" }).click();
  await row.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(row).toHaveCount(0);
  await expect(ben.getByText("The host removed you from this session. You keep the page.")).toBeVisible();
  await expect(ben.locator(".session-group")).toHaveCount(0);
  expect((await text(ben)).at(-1)).toBe("Ours");
  await lines(ana).last().click(); await ana.keyboard.press("End"); await ana.keyboard.type(" alone");
  await ben.goto(`/collab/${server.only().id}`);
  await ben.getByLabel("Your name").fill("Ben");
  await ben.getByRole("button", { name: "Join session" }).click();
  await expect(ben.getByText("The host removed you from this session.").first()).toBeVisible();
  expect(server.only().clients.size).toBe(1);
  expect(problems).toEqual([]);
});

test("the host is told when someone leaves or loses the connection, not when they only refresh", async ({ browser }) => {
  test.setTimeout(60000);
  const { ana, ben, server } = await share(browser, "markdown", async () => {}, { allow: false });
  await ben.reload();
  await expect.poll(() => server.only().clients.size).toBe(2);
  await ana.waitForTimeout(6500);
  await expect(ana.getByText("Ben lost connection")).toHaveCount(0);
  await ben.locator(".session-faces").click();
  await ben.getByRole("button", { name: "Leave", exact: true }).click();
  await ben.locator(".collaboration-lifecycle-confirm-backdrop").getByRole("button", { name: "Leave" }).click();
  await expect(ana.getByText("Ben left the session.")).toBeVisible();
  await shoot(ana, "share-left");
  await ben.goto(`/collab/${server.only().id}`);
  await ben.getByLabel("Your name").fill("Ben");
  await ben.getByRole("button", { name: "Join session" }).click();
  await expect.poll(() => server.only().clients.size).toBe(2);
  await ben.close();
  await expect(ana.getByText("Ben lost connection. They can come back with the same link.")).toBeVisible({ timeout: 9000 });
});
