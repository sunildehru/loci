// Browser-only contract test for the sample library. Never opens user files.
// Start `pnpm preview` after building, then run `pnpm test:ui`.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1320, height: 860 }, reducedMotion: 'reduce' });
const errors = []; page.on('pageerror', e => errors.push(e.message));
page.setDefaultTimeout(10000);
const url = process.env.BASE || 'http://localhost:4173/';
const nav = async name => { await page.locator('.sidebar').getByRole('button', {name,exact:true}).first().click(); };
const run = () => page.locator('.wf-editor button[type=submit]');
const outcome = () => page.locator('.wf-outcome');
const ready = async () => { await page.locator('.lead, .empty').first().waitFor(); };
try {
  await page.goto(url); await ready();
  assert(await page.getByText('Sample library', {exact:true}).first().isVisible(), 'browser must disclose mock data');
  await page.keyboard.press('Control+f');
  const input = page.getByRole('textbox', {name:'Search your library'}); await input.waitFor();
  assert(await input.evaluate(el => el === document.activeElement), 'shortcut focuses search');
  await input.fill('skyline'); await page.locator('.result-tag.visual').waitFor();
  await page.getByRole('combobox',{name:'Search shelf'}).selectOption({label:'Photos'});
  await page.locator('.filters button').filter({hasText:'Images'}).click();
  await page.getByRole('button', {name:'Save search',exact:true}).click(); await page.reload(); await ready();
  await page.keyboard.press('Control+f');
  await page.locator('.recall-query').filter({hasText:'skyline'}).click();
  assert.equal(await input.inputValue(),'skyline');
  assert.equal(await page.getByRole('combobox',{name:'Search shelf'}).inputValue(),'4');
  assert.equal(await page.locator('.filters button[aria-pressed=true]').innerText().then(s=>s.includes('Images')),true);
  await page.locator('.result-tag.visual').waitFor(); await input.press('Enter'); await page.locator('.exif-card').waitFor();
  await page.keyboard.press('Escape'); await page.locator('.inspector').waitFor({state:'hidden'});
  await nav('Workflows'); await page.locator('.wf-editor').waitFor(); assert(await run().isDisabled(),'running without a shelf must be blocked');
  await page.locator('#wf-shelf').selectOption('1'); await run().click();
  await page.getByRole('button',{name:'Cancel scan',exact:true}).click();
  await page.locator('.wf-outcome').filter({hasText:'cancelled'}).waitFor();
  await page.locator('.wf-recipe').filter({hasText:'Find within a shelf'}).click();
  await page.locator('#wf-shelf').selectOption('4'); await page.locator('#wf-query').fill('skyline'); await page.locator('#wf-kind').selectOption('image');
  await run().click(); await page.locator('.wf-results li button').first().waitFor();
  assert.equal(await page.locator('.wf-results li').count(),1,'query returns just the scoped photo');
  await page.locator('.wf-results li button').first().click(); await page.locator('.exif-card').waitFor(); await page.keyboard.press('Escape');
  await page.locator('.wf-recipe').filter({hasText:'Build a photo index'}).click(); await page.locator('#wf-shelf').selectOption('4');
  await page.waitForFunction(()=>!document.querySelector('.wf-editor button[type=submit]')?.disabled);
  await run().click(); await outcome().waitFor(); assert.match(await outcome().innerText(),/2 photo/i);
  await run().click(); await page.waitForFunction(()=>document.querySelector('.wf-outcome')?.textContent?.includes('0 photo'));
  await page.locator('.wf-recipe').filter({hasText:'Refresh a shelf'}).click(); await run().click(); await nav('Library');
  await page.waitForFunction(()=>!document.querySelector('.run-banner'));
  await nav('Workflows'); await page.locator('.wf-outcome').filter({hasText:'Run result'}).waitFor();
  await page.reload(); await ready(); await nav('Workflows'); assert.equal(await page.locator('.wf-run-list li').count(),5,'runs persist, without auto-restarting');
  for(const width of [980,390]) {
    await page.setViewportSize({width,height:800}); await nav('Library'); await ready();
    assert(await page.locator('.main').evaluate(el=>el.clientWidth>0));
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no document-level horizontal overflow');
    await nav('Workflows'); await page.locator('.wf-editor').waitFor();
    assert(await page.locator('.wf-editor').evaluate(el=>el.getBoundingClientRect().right <= innerWidth+1),'workflow is usable at '+width);
  }
  assert.deepEqual(errors, [],'no unhandled UI errors'); console.log('PASS: saved scoped search, visual provenance/EXIF, workflow prerequisites, cancel, find, photo backfill/no-op, navigation during scan, persisted history, 980px and 390px layouts.');
} finally { await browser.close(); }
