// Captures review screenshots of the browser preview at desktop size.
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:4173/?v=6";
const OUT = "/home/ubuntu/shots";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--force-device-scale-factor=2"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
await page.goto(BASE, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/01-library.png` });

// search
await page.getByRole("button", { name: "Search", exact: true }).click();
await page.waitForTimeout(500);
await page.locator(".search-field input").fill("battery");
await page.waitForTimeout(700);
await page.screenshot({ path: `${OUT}/02-search.png` });

// inspector
await page.locator(".result").first().click();
await page.waitForTimeout(900);
await page.screenshot({ path: `${OUT}/03-inspector.png` });

// image inspector
await page.keyboard.press("Escape");
await page.locator(".search-field input").fill("whiteboard");
await page.waitForTimeout(700);
await page.locator(".result").first().click();
await page.waitForTimeout(900);
await page.screenshot({ path: `${OUT}/04-image.png` });

// palette
await page.keyboard.press("Escape");
await page.keyboard.press("Control+k");
await page.waitForTimeout(500);
await page.keyboard.type("white");
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/05-palette.png` });
await page.keyboard.press("Escape");

// library + indexing
await page.getByRole("button", { name: "Library", exact: true }).click();
await page.waitForTimeout(600);
await page.locator(".shelf-card").first().hover();
await page.locator(".shelf-index").first().click();
await page.waitForTimeout(700);
await page.screenshot({ path: `${OUT}/06-indexing.png` });
await page.waitForTimeout(2400);

// settings
await page.getByRole("button", { name: "Settings", exact: true }).click();
await page.waitForTimeout(700);
await page.screenshot({ path: `${OUT}/07-settings.png` });

await browser.close();
console.log("shots done");
