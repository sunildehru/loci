// Records a short screencast of real interactions via CDP, then encodes it
// with accurate per-frame timing.
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:4173/?v=8";
const DIR = "/home/ubuntu/demo-frames";
rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR, { recursive: true });

const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const client = await page.context().newCDPSession(page);

let count = 0;
const times = [];
client.on("Page.screencastFrame", async (f) => {
  const name = `${DIR}/f${String(count).padStart(4, "0")}.jpg`;
  writeFileSync(name, Buffer.from(f.data, "base64"));
  times.push({ name, t: f.metadata.timestamp });
  count += 1;
  await client.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
});

await page.goto(BASE, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await client.send("Page.startScreencast", {
  format: "jpeg",
  quality: 82,
  maxWidth: 1440,
  maxHeight: 900,
  everyNthFrame: 1,
});

const wait = (ms) => page.waitForTimeout(ms);

await wait(1100);
await page.mouse.move(700, 500);
await wait(400);

// Search
await page.getByRole("button", { name: "Search", exact: true }).click();
await wait(500);
await page.locator(".search-field input").click();
await page.keyboard.type("solar", { delay: 90 });
await wait(800);
await page.mouse.move(700, 430);
await wait(500);

// Open a card
await page.locator(".result").first().click();
await wait(1100);
await page.keyboard.press("Escape");
await wait(400);

// Filters
await page.getByRole("tab", { name: /Images/ }).click();
await wait(900);
await page.getByRole("tab", { name: /^All/ }).click();
await wait(400);

// Command palette
await page.keyboard.press("Control+k");
await wait(500);
await page.keyboard.type("white", { delay: 70 });
await wait(700);
await page.keyboard.press("Enter");
await wait(1000);
await page.keyboard.press("Escape");
await wait(400);

// Library + indexing
await page.getByRole("button", { name: "Library", exact: true }).click();
await wait(700);
const card = page.locator(".shelf-card").first();
await card.hover();
await wait(400);
await page.locator(".shelf-index").first().click();
await wait(1600);
await page.mouse.move(900, 760);
await wait(900);

await client.send("Page.stopScreencast");
await wait(300);
await browser.close();

// Build a concat file with per-frame durations from screencast timestamps.
let concat = "ffconcat version 1.0\n";
const end = times[times.length - 1].t + 0.05;
for (let i = 0; i < times.length; i++) {
  const next = i + 1 < times.length ? times[i + 1].t : end;
  const dur = Math.max(0.008, next - times[i].t);
  concat += `file '${times[i].name}'\nduration ${dur.toFixed(4)}\n`;
}
concat += `file '${times[times.length - 1].name}'\n`;
writeFileSync(`${DIR}/list.ffconcat`, concat);
console.log(`frames: ${times.length}`);
