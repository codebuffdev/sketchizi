import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { test, expect } from "@playwright/test";

/** AI Lab: predictions, training in a worker, the closed box for typed code, saving and files. */
const open = async (page) => {
  await page.goto("/?editor=1");
  await page.waitForSelector(".excalidraw");
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("sketchizi:workspace-canvas-choice", { detail: { mode: "ai-lab" } })));
  await expect(page.locator(".ai-stage .ai-plot")).toBeVisible();
};
const go = (page, name) => page.locator(".ai-bar").getByRole("button", { name, exact: true }).click();
const steps = async (page) => Number((await page.locator(".ai-steps").innerText()).replace(/\D/g, ""));
const run = async (page, code) => { await page.locator("#ai-code").fill(code); await page.getByRole("button", { name: "Run and check" }).click(); await expect(page.locator(".ai-stage p.ai-verdict")).toBeVisible({ timeout: 12_000 }); return page.locator(".ai-stage p.ai-verdict").innerText(); };

test("a neuron is changed with the keyboard, the line challenge checks itself, and everything is there after a reload", async ({ page }) => {
  await open(page);
  await page.getByRole("slider", { name: "Weight w₁, slider" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByLabel("Weight w₁", { exact: true })).toHaveValue("1.05");
  await page.getByLabel("Weight w₂", { exact: true }).fill("1");
  await page.getByLabel("Bias b", { exact: true }).fill("0");
  await page.keyboard.press("Enter");
  await expect(page.locator(".ai-count")).toContainText("60 of 60");
  await expect(page.locator(".ai-solved")).toContainText("Solved.");
  await page.getByRole("button", { name: "It turns" }).click();
  await expect(page.locator(".ai-why")).toContainText("Not quite.");
  await page.getByLabel("My notes").fill("the bias slides the line");
  await page.reload();
  await expect(page.getByLabel("My notes")).toHaveValue("the bias slides the line");
  await expect(page.locator(".ai-count")).toContainText("60 of 60");
  await page.getByRole("button", { name: "Try again" }).click();
  await page.getByRole("button", { name: "It slides, without turning" }).click();
  await expect(page.locator(".ai-why")).toContainText("Right.");
});

test("training is repeatable, stops when the page is hidden, and comes back in another section", async ({ page }) => {
  await open(page);
  await go(page, "Network");
  await page.locator(".ai-options button", { hasText: "No, never" }).click();
  await page.getByRole("button", { name: "Show me" }).click();
  await expect.poll(() => steps(page)).toBeGreaterThan(100);
  await page.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); });
  await expect(page.locator(".ai-keys").getByRole("button", { name: "Play" })).toBeVisible();
  await page.waitForTimeout(300);
  const at = await steps(page);
  await page.waitForTimeout(500);
  expect(await steps(page)).toBe(at);
  await go(page, "Training");
  expect(await steps(page)).toBe(at);
  await page.getByRole("button", { name: "Reset" }).click();
  expect(await steps(page)).toBe(0);
  const loss = async () => { for (let index = 0; index < 10; index += 1) { await page.getByRole("button", { name: "One step" }).click(); await expect.poll(() => steps(page)).toBe(index + 1); } return page.locator(".ai-chart figcaption").innerText(); };
  const first = await loss();
  await page.getByRole("button", { name: "Reset" }).click();
  expect(await loss()).toBe(first);
});

test("typed code can calculate and nothing else", async ({ page }) => {
  // A server of our own counts what really arrives.
  const outside = [], server = createServer((request, response) => { outside.push(request.url); response.setHeader("access-control-allow-origin", "*"); response.setHeader("content-type", "text/javascript"); response.end("export default 1"); }).listen(0);
  const address = `http://127.0.0.1:${server.address().port}/stolen`;
  await open(page);
  await go(page, "Write it yourself");
  expect(await run(page, "function neuron(x, w, b) { return w[0] * x[0] + w[1] * x[1] + b; }")).toContain("All 5 tests are right");
  expect(await run(page, "function neuron() { while (true) {} }")).toContain("did not finish within 1 second");
  await run(page, `function neuron() { fetch("${address}").catch(() => {}); import("${address}.js").catch(() => {}); return 0; }`);
  expect(await run(page, "function neuron() { return self.document || self.localStorage ? 1 : self.origin; }")).toContain("returned string"); // "null": an address of its own
  expect(await run(page, `function neuron() { const request = new XMLHttpRequest(); request.open("GET", "${address}", false); request.send(); return 0; }`)).toMatch(/Error/);
  expect(await run(page, `function neuron() { importScripts("${address}.js"); return 0; }`)).toMatch(/Error/);
  expect(await run(page, "function neuron() { indexedDB.open('x'); return 0; }")).toMatch(/Error/);
  await page.waitForTimeout(300);
  expect(outside).toEqual([]);
  expect(await page.evaluate((url) => fetch(url).then((reply) => reply.status), address)).toBe(200); // the page itself can reach it
  server.close();
  expect(await page.locator("iframe[title='Code runner']").count()).toBe(0);
});

test("a downloaded lab opens again; code in it waits for Run; a damaged one does no harm", async ({ page }, info) => {
  // Without the system's file window the app falls back to a file field, as in Firefox.
  await page.addInitScript(() => { delete window.showOpenFilePicker; delete window.showSaveFilePicker; });
  await open(page);
  await go(page, "Write it yourself");
  await page.locator("#ai-code").fill("throw new Error('ran');");
  await page.waitForTimeout(800);
  await page.locator(".canvas-tab-menu-trigger").last().click({ force: true });
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /^Download/ }).first().click()]);
  const path = info.outputPath("lab.sketchizi"), saved = JSON.parse(readFileSync(await download.path(), "utf8"));
  expect(saved.extensions.sketchiziWorkspace.aiLab.chapters["neural-networks"].code[0].text).toContain("ran");
  const load = async (content) => { writeFileSync(path, JSON.stringify(content)); await page.keyboard.press("Escape"); const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.keyboard.press("Control+o")]); await chooser.setFiles(path); await page.waitForTimeout(1500); };
  await load(saved);
  await expect(page.locator("#ai-code")).toHaveValue(/ran/);
  await expect(page.locator(".ai-stage p.ai-verdict")).toHaveCount(0);
  saved.extensions.sketchiziWorkspace.aiLab = { schemaVersion: 1, chapter: 7, chapters: { "neural-networks": { settings: { network: { hidden: "x", count: -1 } }, answers: 4, notes: { a: 1 } } } };
  await load(saved);
  await expect(page.locator(".ai-stage .ai-plot")).toBeVisible();
  saved.extensions.sketchiziWorkspace.aiLab = { schemaVersion: 9 };
  await load(saved);
  await expect(page.locator(".ai-newer")).toContainText("newer Sketchizi");
});

test("the comparison line waits for the prediction, and one hidden neuron is not judged", async ({ page }) => {
  await open(page);
  await expect(page.locator(".ai-plot-box .ai-border.is-before")).toHaveCount(0);
  await page.getByRole("button", { name: "It slides, without turning" }).click();
  await page.getByRole("button", { name: "Show me" }).click();
  await expect(page.locator(".ai-plot-box .ai-border.is-before")).toHaveCount(1);
  await expect(page.locator(".ai-plot figcaption")).toContainText("the line with bias 0");
  await go(page, "Network");
  await expect(page.locator(".ai-plot figcaption")).toContainText("on the wrong side");
  await page.locator(".ai-node.is-button").first().click();
  await expect(page.locator(".ai-plot figcaption")).not.toContainText("on the wrong side");
  await expect(page.locator(".ai-plot-box .ai-dot-wrong")).toHaveCount(0);
});

/** Chapter 2: tokens and word vectors. */
const chapter = async (page, number, name) => { await page.locator(".is-chapter").click(); await page.getByRole("menuitemradio", { name }).click(); await expect(page.locator(".is-chapter")).toContainText(`Ch. ${number}`); };

test("the chapter menu works with the keyboard, and each chapter keeps its own work after a reload", async ({ page }) => {
  await open(page);
  await page.getByLabel("My notes").fill("about neurons");
  await page.locator(".is-chapter").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitemradio", { name: /Neural networks/ })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".is-chapter")).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("My notes")).toHaveValue("");
  await page.getByLabel("My notes").fill("about tokens");
  await page.getByLabel("Your text").fill("Zoë 👩‍🚀");
  await page.getByRole("button", { name: "Pieces", exact: true }).click();
  await expect(page.locator(".ai-tokens li").last()).toContainText("80");
  await page.reload();
  await expect(page.getByLabel("My notes")).toHaveValue("about tokens");
  await expect(page.getByLabel("Your text")).toHaveValue("Zoë 👩‍🚀");
  await chapter(page, 1, /Neural networks/);
  await expect(page.getByLabel("My notes")).toHaveValue("about neurons");
});

test("pieces are joined one by one, and the short text challenge checks itself", async ({ page }) => {
  await open(page);
  await chapter(page, 2, /Tokens/);
  await go(page, "Learn the pieces");
  await expect(page.locator(".ai-stage")).not.toContainText("Together");
  await expect(page.locator(".ai-count")).toContainText("84 tokens");
  for (let index = 0; index < 7; index += 1) await page.getByRole("button", { name: "Join the most common" }).click();
  await expect(page.locator(".ai-solved")).not.toContainText("Solved.");
  await page.getByRole("button", { name: "Join the most common" }).click();
  await expect(page.locator(".ai-count")).toContainText("41 tokens");
  await expect(page.locator(".ai-solved")).toContainText("Solved.");
  await page.getByRole("button", { name: "Undo a join" }).click();
  await expect(page.locator(".ai-steps")).toHaveText("7 joins");
});

test("words are trained, the training goes with the sections, and changing the chapter stops it", async ({ page }) => {
  await open(page);
  await chapter(page, 2, /Tokens/);
  await go(page, "How meaning appears");
  await expect(page.locator(".ai-map .ai-word-name")).toHaveCount(18);
  await page.getByRole("button", { name: "Fast", exact: true }).click();
  await page.locator(".ai-keys").getByRole("button", { name: "Play" }).click();
  await expect(page.locator(".ai-verdict")).toContainText("All 18 words", { timeout: 20_000 });
  await go(page, "Near and far");
  await expect.poll(() => steps(page), { timeout: 20_000 }).toBeGreaterThan(1500);
  await page.locator(".ai-options button", { hasText: "queen" }).click();
  await expect(page.locator(".ai-puzzle")).toHaveCount(3);
  await chapter(page, 1, /Neural networks/);
  await go(page, "Training");
  expect(await steps(page)).toBe(0);
  await chapter(page, 2, /Tokens/);
  await expect(page.locator(".ai-keys").getByRole("button", { name: "Play" })).toBeVisible();
  await expect.poll(() => steps(page), { timeout: 20_000 }).toBeGreaterThan(1500);
});

test("typed code for tokens is checked", async ({ page }) => {
  await open(page);
  await chapter(page, 2, /Tokens/);
  await go(page, "Write it yourself");
  expect(await run(page, "function count(ids, a, b) { return ids.filter((x, i) => x === a && ids[i + 1] === b).length; }")).toMatch(/^✓/);
  expect(await run(page, "function count(ids, a, b) { return 1; }")).toContain("Wrong: the count");
});

test("attention: mixing, looking back, and two heads that solve two questions", async ({ page }) => {
  await open(page);
  await chapter(page, 3, /Attention/);
  await page.getByRole("button", { name: "Only itself" }).click();
  await expect(page.locator(".ai-count")).toContainText("about both alike");
  await page.getByLabel("river", { exact: true }).fill("5");
  await page.keyboard.press("Enter");
  await expect(page.locator(".ai-count")).toContainText("more about water");
  await go(page, "Ask and match");
  await page.getByRole("button", { name: "Two banks", exact: true }).click();
  for (const name of ["Looks for water", "Looks for money"]) { await page.getByLabel(name, { exact: true }).fill("4"); await page.keyboard.press("Enter"); }
  await expect(page.locator(".ai-solved")).toContainText("Solved.");
  await go(page, "Every word at once");
  await page.getByLabel("Only look back").check();
  await expect(page.locator(".ai-heat tbody tr").first()).toContainText("100%");
  await go(page, "More heads");
  await page.getByRole("button", { name: "Set it up" }).click();
  await page.getByLabel("Heads", { exact: true }).fill("2");
  await page.keyboard.press("Enter");
  await page.getByLabel("Numbers per head", { exact: true }).fill("3");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Fast", exact: true }).click();
  await page.locator(".ai-keys").getByRole("button", { name: "Play" }).click();
  await expect(page.locator(".ai-solved")).toContainText("Your best: 6 numbers in all heads", { timeout: 20_000 });
  await expect(page.locator(".ai-headbar")).toHaveCount(10);
  const at = await steps(page);
  await go(page, "Where to look");
  expect(await steps(page)).toBeGreaterThanOrEqual(at);
  await page.reload();
  await expect(page.locator(".is-chapter")).toContainText("Ch. 3");
  await expect(page.locator(".ai-cards li")).toHaveCount(5);
});
