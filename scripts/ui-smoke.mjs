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
const ready = async () => { await page.locator('.wall-card:not(.skeleton), .empty').first().waitFor(); };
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
  // 0.4: query understanding, Ask, curation, timeline, collections, tidy, theme, palette.
  await nav('Search'); await page.getByRole('combobox',{name:'Search shelf'}).selectOption({label:'All shelves'});
  await page.locator('.filters button').filter({hasText:'All'}).first().click();
  await input.fill('solar -draft kind:pdf'); await page.locator('.qchip').nth(1).waitFor();
  assert.deepEqual(await page.locator('.qchip').allInnerTexts().then(t=>t.map(s=>s.trim())), ['PDFs','without draft'], 'filters become chips');
  await page.getByRole('button',{name:'Remove without draft'}).click();
  assert.equal(await input.inputValue(),'solar kind:pdf','removing a chip edits the typed query');
  await input.fill('reciept'); await page.locator('.did-you-mean button').click();
  assert.equal(await input.inputValue(),'receipt','did-you-mean applies the respelling');
  await page.keyboard.press('Control+j');
  const ask = page.getByRole('textbox',{name:'Question'}); await ask.fill('what does battery storage change'); await ask.press('Enter');
  await page.locator('.ask-quotes li').first().waitFor();
  assert.match(await page.locator('.ask-quotes blockquote').first().innerText(),/battery storage/i,'answers quote the file');
  await page.locator('.ask-source').first().click(); await page.locator('.inspector .curation').waitFor();
  const tag = page.getByRole('textbox',{name:'Add a tag'}); await tag.fill('Energy Notes'); await tag.press('Enter');
  await page.locator('.tag').filter({hasText:'#energy-notes'}).waitFor();
  await page.locator('.margin-note').fill('Ask Rui about the battery model'); await page.locator('.inspector-meta').filter({hasText:'Saved'}).waitFor();
  await page.keyboard.press('Escape');
  await nav('Timeline'); await page.locator('.river-bar:not(.empty)').first().waitFor(); await page.locator('.contact, .month-list li').first().waitFor();
  await page.getByRole('tab',{name:'Places'}).click(); await page.locator('.pin').first().waitFor();
  await nav('Collections'); await page.locator('.col-card').nth(1).waitFor(); await page.locator('.col-card').first().click();
  await page.locator('.col-member').first().waitFor();
  await nav('Duplicates'); await page.locator('.tidy-group').first().waitFor();
  assert.equal(await page.locator('.tidy-group').count(),1,'one look-alike set in the sample');
  const before = await page.evaluate(()=>document.documentElement.dataset.theme);
  await page.locator('.tb-icon').click(); assert.notEqual(await page.evaluate(()=>document.documentElement.dataset.theme), before, 'theme toggles');
  await page.keyboard.press('Control+k'); await page.keyboard.type('when was the outage study written');
  assert.match(await page.locator('.palette-item').first().innerText(),/^Ask/,'questions lead with Ask');
  await page.keyboard.press('Escape');
  for(const width of [980,390]) {
    await page.setViewportSize({width,height:800}); await nav('Library'); await ready();
    assert(await page.locator('.main').evaluate(el=>el.clientWidth>0));
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no document-level horizontal overflow');
    await nav('Workflows'); await page.locator('.wf-editor').waitFor();
    assert(await page.locator('.wf-editor').evaluate(el=>el.getBoundingClientRect().right <= innerWidth+1),'workflow is usable at '+width);
    for (const [view, sel] of [['Ask','.ask-field'],['Timeline','.river-wrap'],['Collections','.col-grid'],['Duplicates','.tidy-ledger']]) {
      await nav(view); await page.locator(sel).waitFor();
      assert(await page.locator(sel).evaluate(el=>el.getBoundingClientRect().right <= innerWidth+1), `${view} fits at ${width}`);
    }
  }
  assert.deepEqual(errors, [],'no unhandled UI errors'); console.log('PASS: saved scoped search, visual provenance/EXIF, workflow prerequisites, cancel, find, photo backfill/no-op, navigation during scan, persisted history, query chips, did-you-mean, Ask with sources, tags and notes, timeline and places, collections, tidy, theme, palette routing, 980px and 390px layouts.');
} finally { await browser.close(); }
