import { expect, test } from "@playwright/test";

async function openNetwork(page) {
  await page.goto("/?editor=1");
  await page.locator(".sketchizi-tool-sidebar").waitFor();
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.getByText("Network", { exact: true }).first().click();
  const tab = page.locator(".nl-root");
  await expect(tab.getByRole("heading", { name: "What are you building?" })).toBeVisible();
  return tab;
}
const machine = (tab, name) => tab.locator(".nl-device", { hasText: name });
const more = (tab) => tab.getByRole("toolbar", { name: "Drawing tools" }).getByRole("button", { name: "More" }).click();
const chosen = (tab) => tab.getByRole("toolbar", { name: "Selected" });

test("the broken example names one fault at a time, and four clicks repair it", async ({ page }) => {
  const tab = await openNetwork(page);
  await tab.getByRole("button", { name: /^Find the four faults/ }).click();
  const advice = tab.locator(".nl-advice");
  await expect(advice).toContainText("1 of 4");
  await expect(machine(tab, "Dev-PC")).toContainText("wrong gateway");
  for (let click = 0; click < 4; click += 1) {
    const before = await advice.locator("p").innerText();
    await advice.locator(".nl-btn.is-main").click();
    await expect(advice.filter({ hasText: before })).toHaveCount(0);
  }
  await expect(machine(tab, "Dev-PC")).toContainText("192.168.20.10");
  await page.keyboard.press("Control+z");
  await expect(advice).toBeVisible();
});

test("test connection: click two machines, and the way between them lights up", async ({ page }) => {
  const tab = await openNetwork(page);
  await tab.getByRole("button", { name: /^Home/ }).click();
  await tab.getByRole("button", { name: "Test connection" }).click();
  await machine(tab, "Laptop").click();
  await machine(tab, "Internet").click();
  await expect(tab.getByText("It works, 3 steps on the way.")).toBeVisible();
  await expect(tab.locator(".nl-cable.is-lit")).toHaveCount(3);
  await tab.getByRole("button", { name: "Step by step" }).click();
  await expect(tab.getByRole("complementary", { name: "Packets" })).toBeVisible();
  await page.keyboard.press("Escape");
});

test("a test that fails says why, repairs it, and can be sent again", async ({ page }) => {
  const tab = await openNetwork(page);
  await tab.getByRole("button", { name: /^Find the four faults/ }).click();
  await tab.getByRole("button", { name: "Test connection" }).click();
  await machine(tab, "Sales-PC").click();
  await machine(tab, "Branch-PC").click();
  const answer = tab.locator(".nl-result");
  await expect(answer).toContainText("R2 Gi0/1 is off");
  await answer.getByRole("button", { name: "Turn on R2 Gi0/1" }).click();
  await tab.getByRole("button", { name: "Send" }).click();
  await expect(tab.locator(".nl-works")).toContainText("It works");
});

test("a selected machine gets a small bar; its settings open only when asked for", async ({ page }) => {
  const tab = await openNetwork(page);
  await tab.getByRole("button", { name: /^Home/ }).click();
  const words = tab.locator(".nl-cable text");
  await expect(words.filter({ hasText: "203.0.113" }).first()).toBeVisible(); // addresses stand on the cables, names of ports do not
  await expect(words.filter({ hasText: "Gi0/" })).toHaveCount(0);
  await machine(tab, "Home-Router").click();
  await expect(chosen(tab)).toContainText("Home-Router");
  await expect(words.filter({ hasText: "Gi0/" }).first()).toBeVisible();
  await expect(tab.getByRole("complementary")).toHaveCount(0);
  const settings = chosen(tab).getByRole("button", { name: "Settings" }), before = await settings.boundingBox();
  await settings.click();
  await expect(tab.getByRole("complementary", { name: "Home-Router" })).toBeVisible();
  expect((await settings.boundingBox()).x).toBe(before.x); // nothing slides under the pointer
  await chosen(tab).getByRole("button", { name: "Terminal" }).click();
  await expect(tab.getByRole("log", { name: "Terminal of Home-Router" })).toBeVisible();
  await chosen(tab).getByRole("button", { name: "Terminal" }).click();
  await expect(tab.getByRole("complementary")).toHaveCount(0);
});

test("a blank board: machines, a cable and the offer to set it up, which survive a reload", async ({ page }) => {
  const tab = await openNetwork(page);
  await tab.getByRole("button", { name: /^Blank/ }).click();
  await expect(tab.getByText("Click a machine below")).toBeVisible();
  const parts = tab.getByRole("toolbar", { name: "Machines" });
  await parts.getByRole("button", { name: "PC" }).click();
  await parts.getByRole("button", { name: "Router" }).click();
  await parts.getByRole("button", { name: "Cable" }).click();
  await tab.locator(".nl-device.is-pc").click();
  await tab.locator(".nl-device.is-router").click();
  await expect(tab.locator(".nl-cable")).toHaveCount(1);
  await tab.getByRole("button", { name: "Done" }).click();
  await page.keyboard.press("Escape");
  await tab.getByRole("button", { name: "Set it up for me" }).click();
  await expect(tab.locator(".nl-device.is-pc")).toContainText(/\d+\.\d+\.\d+\.\d+/);
  await page.waitForTimeout(1500); // the tab saves a moment later
  await page.reload();
  await expect(page.locator(".nl-root .nl-device")).toHaveCount(2);
});

test("tools: every tool has a name, and the problems can be hidden and brought back", async ({ page }) => {
  const tab = await openNetwork(page);
  await tab.getByRole("button", { name: /^Find the four faults/ }).click();
  await tab.getByRole("button", { name: "Hide this" }).click();
  await expect(tab.locator(".nl-advice")).toHaveCount(0);
  await more(tab);
  for (const name of ["Plan addresses", "Packets sent", "Walk me through it", "Save as a picture or text"]) await expect(tab.getByRole("menuitem", { name })).toBeVisible();
  await tab.getByRole("menuitem", { name: /All problems/ }).click();
  const panel = tab.getByRole("complementary", { name: "Problems" });
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(tab.locator(".nl-advice")).toBeVisible();
  await more(tab);
  await tab.getByRole("menuitem", { name: /^Home/ }).click();
  await expect(tab.locator(".nl-result")).toContainText("Undo brings your network back");
});

test("on a phone everything stays inside the screen", async ({ page }) => {
  const tab = await openNetwork(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await tab.getByRole("button", { name: /^Home/ }).click();
  await machine(tab, "Home-Router").click();
  for (const selector of [".nl-bar", ".nl-chosen", ".nl-palette", ".nl-corner"]) {
    const box = await tab.locator(selector).boundingBox();
    expect(box.x, selector).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, selector).toBeLessThanOrEqual(390);
  }
});

test("a panel moves the network aside instead of covering it, and closing it brings the view back", async ({ page }) => {
  const tab = await openNetwork(page), world = () => tab.locator(".nl-world").evaluate((element) => element.style.transform);
  await tab.getByRole("button", { name: /^Office and branch/ }).click();
  const before = await world();
  await tab.getByRole("button", { name: "Router R1" }).click();
  await chosen(tab).getByRole("button", { name: "Settings" }).click();
  const panel = tab.getByRole("complementary", { name: "R1" }), covered = async () => {
    const { x } = await panel.boundingBox(), cards = await tab.locator(".nl-device").evaluateAll((items) => items.map((item) => item.getBoundingClientRect().right));
    return cards.filter((right) => right > x).length;
  };
  await expect.poll(covered).toBe(0);
  await expect(panel.getByRole("button", { name: /Duplicate|Delete|Terminal/ })).toHaveCount(0); // they are on the bar
  await panel.getByRole("button", { name: "Close" }).click();
  await expect.poll(world).toBe(before);
});

test("the settings of a router show what is in use; the rest is one click away", async ({ page }) => {
  const tab = await openNetwork(page);
  await tab.getByRole("button", { name: /^Office and branch/ }).click();
  await tab.getByRole("button", { name: "Router R1" }).click();
  await chosen(tab).getByRole("button", { name: "Settings" }).click();
  const panel = tab.getByRole("complementary", { name: "R1" }), part = (name) => panel.locator(".nl-fold > summary", { hasText: name });
  await expect(part("Share one Internet address (NAT)")).toBeVisible();
  await expect(part("Names (DNS)")).toHaveCount(0);
  await panel.getByText("Add to this router").click();
  await panel.getByRole("button", { name: /^Names \(DNS\)/ }).click();
  await expect(panel.locator(".nl-fold[open] > summary", { hasText: "Names (DNS)" })).toBeVisible();
  await panel.getByRole("button", { name: "Show or paste it as commands" }).click();
  await expect(panel.getByText("hostname R1").first()).toBeVisible();
  await panel.getByRole("button", { name: "Settings" }).click();
  await expect(part("Share one Internet address (NAT)")).toBeVisible();
});

test("the addresses on the cables can be switched off, also for the next visit", async ({ page }) => {
  const tab = await openNetwork(page), words = page.locator(".nl-root .nl-cable text");
  await tab.getByRole("button", { name: /^Home/ }).click();
  await expect(words.first()).toBeVisible();
  await more(tab);
  await tab.getByRole("menuitemcheckbox", { name: /Addresses on cables/ }).click();
  await expect(words).toHaveCount(0);
  await page.waitForTimeout(1500); // the tab saves a moment later
  await page.reload();
  await expect(page.locator(".nl-root .nl-device").first()).toBeVisible();
  await expect(words).toHaveCount(0);
});

test("areas and notes: drawn, moved with their machines, renamed, removed, and kept after a reload", async ({ page }) => {
  const tab = await openNetwork(page), parts = tab.getByRole("toolbar", { name: "Drawing tools" });
  await tab.getByRole("button", { name: /^Office and branch/ }).click();
  // With machines selected the area goes around them.
  await machine(tab, "R2").click();
  await machine(tab, "SW2").click({ modifiers: ["Shift"] });
  await parts.getByRole("button", { name: "Area" }).click();
  await page.keyboard.type("Branch");
  await page.keyboard.press("Enter");
  const area = tab.getByRole("button", { name: "Area Branch" });
  await expect(area).toBeVisible();
  // Moving it takes them along.
  const before = await machine(tab, "R2").boundingBox(), grip = await area.boundingBox();
  await page.mouse.move(grip.x + 20, grip.y + 10);
  await page.mouse.down();
  await page.mouse.move(grip.x + 60, grip.y + 40, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => Math.round((await machine(tab, "R2").boundingBox()).x - before.x)).toBeGreaterThan(25);
  // Without a selection the next drag draws one.
  await page.keyboard.press("Escape");
  await parts.getByRole("button", { name: "Area" }).click();
  await expect(tab.getByText("Drag a box around the machines.")).toBeVisible();
  const corner = await machine(tab, "Sales-PC").boundingBox();
  await page.mouse.move(corner.x - 20, corner.y - 30);
  await page.mouse.down();
  await page.mouse.move(corner.x + corner.width + 10, corner.y + corner.height + 15, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.type("Sales");
  await page.keyboard.press("Enter");
  await expect(tab.getByRole("button", { name: "Area Sales" })).toBeVisible();
  // A note keeps its lines; one without words is not kept.
  await parts.getByRole("button", { name: "Note" }).click();
  await page.keyboard.type("Call the provider");
  await page.keyboard.press("Enter");
  await page.keyboard.type("before May");
  await page.keyboard.press("Escape");
  await expect(tab.locator(".nl-memo")).toHaveText("Call the provider\nbefore May");
  await parts.getByRole("button", { name: "Note" }).click();
  await page.keyboard.press("Escape");
  await expect(tab.locator(".nl-memo")).toHaveCount(1);
  await tab.getByRole("button", { name: "Area Sales" }).click();
  await page.keyboard.press("Delete");
  await expect(tab.locator(".nl-zone")).toHaveCount(1);
  await expect(tab.locator(".nl-device")).toHaveCount(9);
  await page.waitForTimeout(1500); // the tab saves a moment later
  await page.reload();
  await expect(page.getByRole("button", { name: "Area Branch" })).toBeVisible();
  await expect(page.locator(".nl-memo")).toContainText("before May");
});

test("double-clicking the name of a machine renames it, the rest of the card opens the terminal", async ({ page }) => {
  const tab = await openNetwork(page);
  await tab.getByRole("button", { name: /^Office and branch/ }).click();
  const router = tab.getByRole("button", { name: "Router R1" });
  await router.locator(".nl-name").dblclick();
  await page.keyboard.type("Main office");
  await page.keyboard.press("Enter");
  await expect(tab.getByRole("alert")).toContainText("hyphens");
  await tab.getByRole("textbox", { name: "Name of R1" }).fill("Main-Office");
  await page.keyboard.press("Enter");
  const renamed = tab.getByRole("button", { name: "Router Main-Office" });
  await expect(renamed).toBeVisible();
  await expect(tab.getByRole("complementary")).toHaveCount(0);
  await renamed.locator(".nl-tile").dblclick({ force: true });
  await expect(tab.getByRole("log", { name: "Terminal of Main-Office" })).toBeVisible();
});
