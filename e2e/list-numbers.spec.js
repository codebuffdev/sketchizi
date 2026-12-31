import { test, expect } from "@playwright/test";

test("the words of a typed list begin at one place, and other numbers keep their own width", async ({ page }) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible();
  await page.keyboard.press("t");
  await page.mouse.click(400, 200);
  await page.keyboard.type("1. a");
  for (let line = 2; line <= 12; line += 1) { await page.keyboard.press("Enter"); await page.keyboard.type("a"); }
  await page.keyboard.press("Escape");
  const { markers, plain, svg } = await page.evaluate(async () => {
    const element = document.querySelector(".excalidraw");
    let fiber = element[Object.keys(element).find((key) => key.startsWith("__reactFiber"))];
    while (!(fiber.stateNode?.scene && fiber.stateNode.state?.zoom)) fiber = fiber.return;
    const [text] = fiber.stateNode.scene.getNonDeletedElements();
    await document.fonts.load('20px "Kalam"', "1\u2024");
    const pen = document.createElement("canvas").getContext("2d");
    pen.font = '20px "Kalam"';
    const width = (word) => Math.round(pen.measureText(word).width * 100) / 100;
    const markers = text.text.split("\n").map((line) => line.split(" ")[0]);
    // The same in a picture: SVG text, as an export writes it.
    document.body.insertAdjacentHTML("beforeend", `<svg id="probe">${markers.map((word) => `<text font-family="Kalam" font-size="20px">${word}</text>`).join("")}</svg>`);
    const svg = [...document.querySelectorAll("#probe text")].map((node) => Math.round(node.getComputedTextLength() * 10) / 10);
    const widths = markers.map(width);
    pen.font = '2000px "Kalam"'; // large, because some machines round every letter to whole pixels
    const plain = ["1.", "2.", "10.0.0.1"].map((word) => pen.measureText(word).width / 100);
    return { markers: widths, plain, svg };
  });
  for (const widths of [markers, svg]) {
    expect(new Set(widths.slice(0, 9)).size).toBe(1);
    expect(new Set(widths.slice(9)).size).toBe(1);
  }
  [11.02, 16.36, 56.78].forEach((own, n) => expect(plain[n]).toBeCloseTo(own, 1)); // as in Kalam itself
});
