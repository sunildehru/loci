// Record actual browser-mock interactions (not a native-engine benchmark).
// Run: node scripts/demo.mjs. BASE, OUT, CHROMIUM and KEEP_FRAMES are optional.
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync, rmSync, mkdtempSync, renameSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";

const BASE = process.env.BASE ?? "http://localhost:4173/";
const OUT = resolve(process.env.OUT ?? "docs/demo.mp4");
const DIR = mkdtempSync(`${tmpdir()}/loci-demo-`);
mkdirSync(dirname(OUT), { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
// The recording shows the app in use, not the first-run welcome.
await page.addInitScript(() => localStorage.setItem("mnemoteca.welcome.v1", "done"));
const client = await page.context().newCDPSession(page);
const times = [];
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
client.on("Page.screencastFrame", async (frame) => {
  const name = `${DIR}/f${String(times.length).padStart(5, "0")}.jpg`;
  writeFileSync(name, Buffer.from(frame.data, "base64"));
  times.push({ name, t: frame.metadata.timestamp });
  await client.send("Page.screencastFrameAck", { sessionId: frame.sessionId }).catch(() => {});
});
const wait = (ms) => page.waitForTimeout(ms);
const visible = (selector) => page.locator(selector).first().waitFor({ state: "visible" });
let ended;
try {
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await visible(".wall-card:not(.skeleton)");
  await wait(1000);
  await client.send("Page.startScreencast", {
    format: "jpeg", quality: 85, maxWidth: 1440, maxHeight: 900, everyNthFrame: 1,
  });
  console.log("Recording browser mock: wall → Quick Look → visual search → EXIF → keyboard → indexing");
  await wait(1600);

  // Space on a file gives a Quick Look over the wall; Escape puts it away.
  await page.locator(".wall-card.kind-pdf").first().focus();
  await wait(500);
  await page.keyboard.press("Space");
  await visible(".ql .pdf-first img");
  await wait(2200);
  await page.keyboard.press("Escape");
  await page.locator(".ql").waitFor({ state: "hidden" });
  await wait(600);

  // Ctrl+F switches to Search. Keep the real typing and returned visual badge.
  await page.keyboard.press("Control+f");
  await visible(".search-field input");
  await page.locator(".search-field input").focus();
  await wait(500);
  await page.keyboard.type("skyline", { delay: 140 });
  await visible(".result-tag.visual");
  await wait(1800);
  await page.keyboard.press("Enter");
  await visible(".inspector .exif-card");
  const exif = await page.locator(".exif-card").innerText();
  for (const label of ["Camera", "Exposure", "Location", "Dimensions"]) {
    if (!exif.includes(label)) throw new Error(`Missing EXIF field: ${label}`);
  }
  await wait(2800);
  await page.keyboard.press("Escape");
  await page.locator(".inspector").waitFor({ state: "hidden" });
  await wait(500);

  // Search-result arrow navigation and Enter, without clicking a result.
  await page.locator(".search-field input").fill("");
  await page.keyboard.type("solar", { delay: 130 });
  await page.waitForFunction(() => document.querySelectorAll(".result").length >= 2);
  await wait(1000);
  const before = await page.locator(".result.selected .result-title").innerText();
  await page.keyboard.press("ArrowDown");
  await wait(600);
  const after = await page.locator(".result.selected .result-title").innerText();
  if (before === after) throw new Error("ArrowDown did not change the selected result");
  await page.keyboard.press("Enter");
  await visible(".inspector-title");
  if ((await page.locator(".inspector-title").innerText()) !== after) {
    throw new Error("Enter did not open the keyboard-selected result");
  }
  await wait(1800);
  await page.keyboard.press("Escape");
  await wait(500);

  // Keyboard command palette → matching whiteboard fixture.
  await page.keyboard.press("Control+k");
  await visible(".palette input");
  await wait(700);
  await page.locator(".palette input").focus();
  await page.keyboard.type("white", { delay: 150 });
  await page.locator(".palette-item").filter({ hasText: /whiteboard/i }).waitFor({ state: "visible" });
  await wait(1400);
  // A phrase is offered to Search and Ask first; the file is chosen from the list below them.
  await page.locator(".palette-item").filter({ hasText: /whiteboard/i }).click();
  await visible(".inspector-title");
  if (!(await page.locator(".inspector-title").innerText()).toLowerCase().includes("whiteboard")) {
    throw new Error("Palette did not open the whiteboard");
  }
  await wait(1800);
  await page.keyboard.press("Escape");

  // A scan started from Settings, which lists each shelf with its Index button.
  await page.locator("aside.sidebar").getByRole("button", { name: "Settings", exact: true }).click();
  await wait(1200);
  await page.locator(".settings-shelf").first().getByRole("button", { name: "Index", exact: true }).click();
  await visible(".run-banner");
  await page.locator(".run-banner").waitFor({ state: "hidden" });
  await wait(1500);

  // Explicit on-demand sample workflow: no scheduling or desktop-file claims.
  await page.locator("aside.sidebar").getByRole("button", { name: "Workflows", exact: true }).click();
  await visible("#wf-shelf");
  await wait(1500);
  await page.locator("#wf-shelf").selectOption("1");
  await wait(1000);
  await page.locator(".workflows-view").getByRole("button", { name: "Run workflow", exact: true }).click();
  await visible(".wf-status.completed");
  await page.locator(".wf-outcome").scrollIntoViewIfNeeded();
  await wait(2500);
  ended = Date.now() / 1000;
  await client.send("Page.stopScreencast");
  await wait(250);
  if (errors.length) throw new Error(`Browser errors: ${errors.join("; ")}`);
} finally {
  await browser.close();
}
if (times.length < 2) throw new Error("No usable screencast frames captured");
// Preserve the actual pauses: CDP only emits frames when the page changes.
let concat = "ffconcat version 1.0\n";
for (let i = 0; i < times.length; i++) {
  const next = times[i + 1]?.t ?? ended;
  concat += `file '${times[i].name}'\nduration ${Math.max(0.008, next - times[i].t).toFixed(6)}\n`;
}
concat += `file '${times.at(-1).name}'\n`;
writeFileSync(`${DIR}/list.ffconcat`, concat);
const temporary = `${OUT}.tmp.mp4`;
const encoded = spawnSync("ffmpeg", [
  "-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0",
  "-i", `${DIR}/list.ffconcat`, "-fps_mode", "cfr", "-r", "30", "-c:v", "libx264",
  "-preset", "fast", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart", temporary,
], { stdio: "inherit" });
if (encoded.status !== 0) throw new Error(`FFmpeg failed; source frames retained at ${DIR}`);
renameSync(temporary, OUT);
console.log(`Verified interactions; ${times.length} frames; silent browser-mock recording: ${OUT}`);
if (process.env.KEEP_FRAMES) console.log(`Frames: ${DIR}`);
else rmSync(DIR, { recursive: true, force: true });
