import { expect, test } from "@playwright/test";

const family = (locator) => locator.evaluate((node) => getComputedStyle(node).fontFamily.split(",")[0].replace(/"/g, ""));

test("a notebook is written in IBM Plex Mono italic; emphasis is upright, and a chosen font stays", async ({ page }) => {
  await page.goto("/?editor=1");
  await page.getByRole("button", { name: "Create new tab" }).click({ timeout: 20_000 });
  await page.locator(".canvas-tabs-create-option--markdown").click();
  const source = { click: async () => { await page.locator(".mdt-bar").waitFor(); await page.keyboard.press("Control+/"); } };
  await source.click();
  await page.locator("textarea.mdt-source").fill('# Title\n\nplain and *leaning* words\n\n<span data-ff="kalam">by hand and *leaning*</span>\n\n<span data-ff="plex-mono">typed and *upright*</span>\n\n<span data-ff="inter">plain letters</span>\n\nswitch');
  await source.click();
  const line = (text) => page.locator(".mdt-paper .mdb-edit", { hasText: text });
  expect(await family(line("Title"))).toBe("IBM Plex Mono");
  expect(await family(line("plain and"))).toBe("IBM Plex Mono");
  expect(await family(line("plain and").locator("em"))).toBe("IBM Plex Mono Roman");
  expect(await family(line("plain letters").locator("[data-ff]"))).toBe("Inter Variable");
  expect(await family(line("typed and").locator("[data-ff]"))).toBe("IBM Plex Mono");
  expect(await family(line("typed and").locator("em"))).toBe("IBM Plex Mono Roman");
  expect(await family(line("by hand").locator("em"))).toBe("Kalam");
  await expect.poll(() => page.evaluate(() => [...document.fonts].filter((face) => face.status === "loaded" && face.family.includes("Plex")).map((face) => `${face.family.replace(/"/g, "")} ${face.weight}`).sort().filter((name, i, all) => all.indexOf(name) === i)))
    .toEqual(expect.arrayContaining(["IBM Plex Mono 400", "IBM Plex Mono 700", "IBM Plex Mono Roman 400"]));

  // Ctrl+I sets emphasis and takes it off again.
  await line("switch").dblclick({ position: { x: 20, y: 14 } });
  await page.keyboard.press("Control+i");
  await expect(line("switch").locator("em, i")).toHaveCount(1);
  await page.keyboard.press("Control+i");
  await expect(line("switch").locator("em, i")).toHaveCount(0);

  // The font menu names the default, and brings a line back to it.
  await page.keyboard.press("ArrowRight"); // closes the bar over the selected word
  await expect(page.locator(".mdt-float")).toHaveCount(0);
  await line("by hand").click({ clickCount: 3, position: { x: 20, y: 14 } });
  await page.locator(".mdt-float").getByRole("button", { name: "Font" }).click();
  await page.getByRole("menuitem", { name: "IBM Plex Mono Default" }).click();
  await expect(line("by hand").locator("[data-ff]")).toHaveCount(0);
});
