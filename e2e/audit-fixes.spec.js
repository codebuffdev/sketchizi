import { expect, test } from "@playwright/test";

const add = async (page, mode) => {
  await page.goto("/?editor=1");
  await page.getByRole("button", { name: "Create new tab" }).click({ timeout: 20_000 });
  await page.locator(`.canvas-tabs-create-option--${mode}`).click();
};

test.describe("a notebook from somebody else cannot run anything", () => {
  test.use({ serviceWorkers: "block" });
  const picture = (inside) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 90 90" width="90" height="90"><rect class="kept" width="90" height="90"/>${inside}</svg>`;
  for (const [name, inside] of Object.entries({
    "an error handler": '<image href="nothing"\nonerror="window.hit = 1"/>',
    "a handler glued to the value before it": '<image href="nothing"/onerror="window.hit = 1"/>',
    "a script address in disguise": '<a href="java&#115;cript:window.hit = 1"><rect class="press" width="90" height="90"/></a>',
    "an address that is animated": '<a><animate attributeName="href" values="javascript:window.hit = 1"/><rect class="press" width="90" height="90"/></a>',
    "a page inside the picture": '<foreignObject width="90" height="90"><iframe xmlns="http://www.w3.org/1999/xhtml" srcdoc="&lt;script&gt;parent.hit = 1&lt;/script&gt;"/></foreignObject>',
  })) {
    test(name, async ({ page }) => {
      await page.addInitScript(([key, svg]) => { localStorage.setItem(key, JSON.stringify({ gone: { svg, name: "Theirs", at: 1 } })); }, ["sketchizi-diagram-embed-cache-v1", picture(inside)]);
      await add(page, "markdown");
      await page.locator(".mdt-bar").waitFor();
      await page.keyboard.press("Control+/");
      await page.locator("textarea.mdt-source").fill("```sketchizi-diagram\nsketchizi://tab/gone\n```\n\n[tab](java\tscript:window.hit=1) [front](\u0001javascript:window.hit=1) [fine](https://example.com)");
      await page.keyboard.press("Control+/");
      await expect(page.locator(".mdb-diagram-embed rect.kept")).toHaveCount(1); // the picture itself is still there
      const press = page.locator(".mdb-diagram-embed rect.press");
      if (await press.count()) await press.dispatchEvent("click");
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => window.hit)).toBeUndefined();
      await expect(page.locator(".mdb-diagram-embed").locator("script, iframe, [onerror], animate, a[href*='script' i]")).toHaveCount(0);
      expect(await page.locator(".mdt-paper .mdb-edit a").evaluateAll((all) => all.map((a) => a.protocol))).toEqual(["https:"]);
    });
  }
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const free = (locator) => locator.evaluate((el) => { const b = el.getBoundingClientRect(); const top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return el.contains(top); });

  for (const mode of ["infinity", "thinking", "network", "system-design"]) {
    test(`a message can be read and closed: ${mode}`, async ({ page }) => {
      await add(page, mode);
      await page.waitForTimeout(700);
      await page.evaluate(() => window.dispatchEvent(new CustomEvent("sketchizi:pwa", { detail: { type: "offline-ready" } })));
      const toast = page.locator(".sk-offline-toast");
      await expect(toast).toBeVisible();
      expect(await free(toast.locator("span"))).toBe(true);
      const box = await toast.boundingBox();
      for (const el of await page.locator(".sk-hud-dock button:visible, .tb-toolbar:visible, .App-bottom-bar button:visible").all()) {
        const b = await el.boundingBox();
        const apart = !b || b.y >= box.y + box.height || b.y + b.height <= box.y || b.x >= box.x + box.width || b.x + b.width <= box.x;
        expect(apart, await el.getAttribute("aria-label")).toBe(true);
      }
      await toast.getByRole("button", { name: "Dismiss" }).click();
      await expect(toast).toHaveCount(0);
    });
  }

  test("nothing lies over the to-do list", async ({ page }) => {
    await page.goto("/?editor=1");
    await page.locator(".canvas-tab-item").first().waitFor({ timeout: 20_000 });
    await page.getByRole("button", { name: /to-?do|tasks/i }).first().click();
    const rail = page.locator(".tm-rail");
    await expect(rail).toBeVisible();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/audit-todo.png` });
    const bar = await rail.boundingBox();
    expect(bar.y).toBeGreaterThan(780);
    expect(bar.x + bar.width).toBeLessThan((await page.locator(".tm-float-pill").boundingBox()).x);
    await expect(page.locator(".sketchizi-todo-dock-trigger")).toBeHidden();
    await rail.getByRole("button").nth(1).click();
    await expect(rail.getByRole("button").nth(1)).toHaveAttribute("aria-pressed", "true");
  });
});
