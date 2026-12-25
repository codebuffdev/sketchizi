import { test, expect } from "@playwright/test";

test("the line beside a studio's editor can be dragged, is remembered by every studio and can be reset", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 860 });
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(page.locator(".sketchizi-command-palette")).toBeVisible();
  await page.keyboard.type("docker compose");
  await page.locator(".sketchizi-command-palette").getByText(/Docker Compose Studio/i).first().click();
  const line = page.getByTestId("studio-divider");
  const at = async () => Math.round((await line.boundingBox())?.x ?? -1); // -1 while the next studio loads
  await expect(line).toBeVisible();
  const normal = await at();

  await page.mouse.move(normal + 4, 600);
  await page.mouse.down();
  await page.mouse.move(normal + 204, 600, { steps: 5 });
  await page.mouse.up();
  await expect.poll(at).toBeGreaterThan(normal + 195);
  const wide = await at();

  for (const name of [/^Kubernetes/, /^SQL/, /^Terraform/, /^GitHub Actions/]) {
    await page.locator(".devops-switch").click();
    await page.getByRole("menuitem", { name }).first().click();
    await expect.poll(at, String(name)).toBe(wide);
  }
  await line.dblclick({ position: { x: 0, y: 300 } });
  await expect.poll(at).toBe(normal);
});
