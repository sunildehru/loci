// Capture the actual browser mock at desktop size (1440 × 900 PNG).
// Run: node scripts/shots.mjs. BASE, OUT and CHROMIUM are optional.
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:4173/";
const OUT = resolve(process.env.OUT ?? "docs/screenshots");
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
// Screenshots show the app in use, not the first-run welcome.
await page.addInitScript(() => localStorage.setItem("mnemoteca.welcome.v1", "done"));
const wait = (ms) => page.waitForTimeout(ms);
const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png`, scale: "css" });
try {
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.locator(".wall-card:not(.skeleton)").first().waitFor({ state: "visible" });
  await wait(1400);
  await shot("01-library");

  // Quick Look on a PDF from the wall.
  await page.locator(".wall-card.kind-pdf").first().focus();
  await page.keyboard.press("Space");
  await page.locator(".ql .pdf-first img").waitFor({ state: "visible" });
  await wait(700);
  await shot("16-quick-look");
  await page.keyboard.press("Escape");
  await page.locator(".ql").waitFor({ state: "hidden" });

  // A phrase matching a photograph by appearance rather than filename text.
  await page.keyboard.press("Control+f");
  await page.locator(".search-field input").fill("solar -draft kind:pdf");
  await page.locator(".qchip").nth(1).waitFor({ state: "visible" });
  await wait(800);
  await shot("02-search");
  await page.locator(".search-field input").fill("skyline");
  await page.locator(".result-tag.visual").waitFor({ state: "visible" });
  await wait(600);
  await page.keyboard.press("Enter");
  await page.locator(".exif-card").waitFor({ state: "visible" });
  await wait(1000);
  await shot("03-inspector");

  // Document opened from the keyboard.
  await page.keyboard.press("Escape");
  await page.locator(".search-field input").fill("battery");
  await page.locator(".result-title").first().filter({ hasText: /battery/i }).waitFor({ state: "visible" });
  await wait(700);
  await page.keyboard.press("Enter");
  await page.locator(".inspector-title").filter({ hasText: /battery/i }).waitFor({ state: "visible" });
  await wait(1000);
  await shot("04-document");

  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  await page.locator(".palette input").waitFor({ state: "visible" });
  await page.locator(".palette input").fill("white");
  await page.locator(".palette-item").filter({ hasText: /whiteboard/i }).waitFor({ state: "visible" });
  await wait(700);
  await shot("05-palette");
  await page.keyboard.press("Escape");
  await page.locator(".palette").waitFor({ state: "hidden" });

  // A scan started from Settings, which lists each shelf with its Index button.
  await page.locator("aside.sidebar").getByRole("button", { name: "Settings", exact: true }).click();
  await wait(800);
  await page.locator(".settings-shelf").first().getByRole("button", { name: "Index", exact: true }).click();
  await page.locator(".run-banner").waitFor({ state: "visible" });
  await shot("06-indexing");
  await page.locator(".run-banner").waitFor({ state: "hidden" });
  await page.locator(".toast").waitFor({ state: "hidden" });
  await wait(400);
  await shot("07-settings");

  await page.locator("aside.sidebar").getByRole("button", { name: "Workflows", exact: true }).click();
  await page.locator("#wf-shelf").waitFor({ state: "visible" });
  await page.locator("#wf-shelf").selectOption("1");
  await page.locator(".wf-run-bar").scrollIntoViewIfNeeded();
  await wait(800);
  await shot("08-workflows");

  const go = name => page.locator("aside.sidebar").getByRole("button", { name, exact: true }).click();
  await page.keyboard.press("Control+j");
  const ask = page.getByRole("textbox", { name: "Question" });
  await ask.fill("What does battery storage change?");
  await ask.press("Enter");
  await page.locator(".ask-quotes li").first().waitFor({ state: "visible" });
  await wait(900);
  await shot("09-ask");

  await go("Timeline");
  await page.locator(".contact").first().waitFor({ state: "visible" });
  await wait(1200);
  await shot("10-timeline");
  await page.getByRole("tab", { name: "Places" }).click();
  await page.locator(".pin").first().hover();
  await wait(800);
  await shot("11-places");

  await go("Collections");
  await page.locator(".col-card").first().click();
  await page.locator(".col-member").first().waitFor({ state: "visible" });
  await wait(800);
  await shot("12-collections");

  await go("Duplicates");
  await page.locator(".tidy-group").first().waitFor({ state: "visible" });
  await wait(800);
  await shot("13-tidy");

  await page.evaluate(() => localStorage.setItem("mnemoteca.theme", "night"));
  await page.reload({ waitUntil: "networkidle" });
  await page.locator(".wall-card:not(.skeleton)").first().waitFor({ state: "visible" });
  await wait(1400);
  await shot("14-night");

  // The same library in Spanish, by day.
  await page.evaluate(() => { localStorage.setItem("mnemoteca.theme", "light"); localStorage.setItem("mnemoteca.locale", "es"); });
  await page.reload({ waitUntil: "networkidle" });
  await page.locator(".wall-card:not(.skeleton)").first().waitFor({ state: "visible" });
  await wait(1400);
  await shot("15-spanish");
  await page.evaluate(() => { localStorage.removeItem("mnemoteca.locale"); localStorage.removeItem("mnemoteca.theme"); });
} finally {
  await browser.close();
}
console.log(`Sixteen browser-mock screenshots saved to ${OUT}`);
