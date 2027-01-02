import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { base, openBrowser, isStaticFavicon } from './browser-context.mjs';
import { createDraft, markdown } from '../src/core.mjs';

const jpeg = readFileSync('public/demo-camera.jpg');
const png = await sharp(jpeg).resize(300).png().toBuffer();
const file = (name) => ({ name, mimeType: 'image/png', buffer: png });
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

for (const en of [true, false]) {
  const { browser, ctx, page } = await openBrowser(1280, { serviceWorkers: 'block' });
  const url = new URL(en ? '/en/' : '/', base);
  const other = new URL(en ? '/' : '/en/', base);
  const $ = (selector) => page.locator(selector);
  const errors = [];
  let loading = true;
  try {
    page.setDefaultTimeout(6000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await ctx.routeWebSocket('**/*', (ws) => {
      errors.push(ws.url());
      return ws.close();
    });
    await ctx.route('**/*', (route) => {
      const r = route.request(),
        u = new URL(r.url());
      if (u.protocol === 'blob:' || isStaticFavicon(r)) return route.fallback();
      if (
        loading &&
        u.origin === url.origin &&
        !u.search &&
        r.method() === 'GET' &&
        r.postData() === null &&
        ['document', 'script', 'stylesheet', 'image'].includes(r.resourceType())
      )
        return route.fallback();
      errors.push(r.method() + ' ' + r.url());
      return route.abort();
    });
    await page.addInitScript(() => {
      // Capture the actual copy payload without accessing the system clipboard.
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text) => {
            window.copied = text;
          },
        },
      });
      // Hold one real decode at its completion boundary. Other imports and edits run normally.
      const decode = window.createImageBitmap.bind(window);
      window.createImageBitmap = async (...args) => {
        const bitmap = await decode(...args);
        if (window.holdName === args[0].name) {
          window.holdName = null;
          await new Promise((resolve) => {
            window.releaseDecode = resolve;
          });
          window.releaseDecode = null;
        }
        return bitmap;
      };
    });
    const response = await page.goto(url.href);
    assert.match(response.headers()['content-security-policy'], /connect-src 'none'/);
    loading = false;
    const download = async (selector, keyboard = false) => {
      const [item] = await Promise.all([
        page.waitForEvent('download'),
        keyboard ? page.keyboard.press('Enter') : $(selector).click(),
      ]);
      return { name: item.suggestedFilename(), data: readFileSync(await item.path()) };
    };
    const draft = async () => JSON.parse((await download('#save-json')).data);
    const confirm = async (selector, accept) => {
      const prompt = page.waitForEvent('dialog').then(async (d) => {
        const message = d.message();
        await (accept ? d.accept() : d.dismiss());
        assert.equal(d.type(), 'confirm');
        assert.match(message, en ? /lose these facts, photos and edits/ : /照片和调整将丢失/);
      });
      await Promise.all([prompt, $(selector).click()]);
    };
    const waitCount = (n) =>
      page.waitForFunction((n) => document.querySelectorAll('#tray button').length === n, n);
    const prepare = async () => {
      await $('#prepare').click();
      await page.waitForFunction(() => !document.querySelector('#save-photo').disabled);
    };
    const hold = async (name) =>
      page.evaluate((name) => {
        window.holdName = name;
      }, name);
    const held = () => page.waitForFunction(() => !!window.releaseDecode);
    const release = async () =>
      page.evaluate(async () => {
        window.releaseDecode();
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
    assert.equal(await $('#category').inputValue(), '');
    assert.equal(await $('#title').textContent(), '');
    for (const id of ['copy-title', 'copy-description', 'save-md', 'save-json'])
      assert.ok(await $('#' + id).isDisabled());

    // Only Tab, typing, native select keys and activation keys from page entry through export.
    const key = (k) => page.keyboard.press(k);
    // The macOS headless native select popup does not receive arrow navigation.
    // Exercise real trusted keyboard typeahead instead, including Unicode on zh.
    const keyboardTypeahead = async (value) => {
      const cdp = await ctx.newCDPSession(page);
      try {
        for (const letter of value) {
          await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: letter, text: letter, unmodifiedText: letter });
          await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: letter });
        }
      } finally {
        await cdp.detach();
      }
    };
    const tabTo = async (selector) => {
      for (let i = 0; i < 80; i++) {
        if (await page.evaluate((s) => document.activeElement.matches(s), selector)) return;
        await key('Tab');
      }
      assert.fail('Unreachable by keyboard: ' + selector);
    };
    await tabTo('#category');
    await keyboardTypeahead(en ? 'c' : '相');
    assert.equal(await $('#category').inputValue(), 'camera');
    await tabTo('#identity input[type=text]');
    await page.keyboard.type('Keyboard fixture');
    await tabTo('#identity [type=checkbox]');
    await key('Space');
    await tabTo('#functions > summary');
    await key('Enter');
    await tabTo('#functions .add');
    await key('Enter');
    assert.ok(
      await page.evaluate(() => document.activeElement.matches('#functions input[type=text]')),
    );
    await page.keyboard.type('Power');
    await tabTo('#functions select');
    await keyboardTypeahead(en ? 'f' : '测试未');
    assert.equal(await $('#functions select').inputValue(), 'failed');
    await tabTo('#functions [type=checkbox]');
    await key('Space');
    await tabTo('#review > summary');
    await key('Enter');
    await tabTo('#reviewed');
    await key('Space');
    assert.ok(await $('#reviewed').isChecked());
    await tabTo('#copy-description');
    await key('Enter');
    assert.match(
      await page.evaluate(() => window.copied),
      en ? /Power: seller test failed/ : /Power: 卖家测试未通过/,
    );
    await tabTo('#save-json');
    const keyed = JSON.parse((await download('#save-json', true)).data);
    assert.match(keyed.listing.en.title, /Keyboard fixture/);
    assert.match(keyed.listing.zh.description, /Power: 卖家测试未通过/);

    await $('#functions .fact input[type=text]').first().fill(' ');
    assert.ok(await $('#functions [type=checkbox]').isDisabled());
    assert.ok(await $('#save-md').isDisabled());
    assert.match(await $('#input-error').textContent(), en ? /function test/ : /功能测试名称/);
    await confirm('#demo', true);
    await waitCount(1);
    await $('#crop-options > summary').click();
    await $('#crop').check();
    await $('#width').fill('1200');
    await $('#height').fill('690');
    await $('#prepare').click();
    await page.waitForSelector('#photo-status.error');
    if (!en)
      assert.equal(await $('#photo-status').textContent(), '请确认裁切后瑕疵及随附物品仍可见。');
    await $('#crop-confirmed').check();
    await prepare();
    const copy = await download('#save-photo'),
      log = await download('#save-manifest');
    assert.match(copy.name, /SYNTHETIC/);
    assert.match(log.name, /SYNTHETIC/);
    const manifest = JSON.parse(log.data);
    assert.equal(manifest.synthetic, true);
    assert.equal(manifest.originalSha256, hash(jpeg));
    assert.equal(manifest.outputSha256, hash(copy.data));
    assert.match(manifest.disclosure.join(' '), /Synthetic/);
    const strip = await sharp(copy.data)
      .extract({ top: 642, left: 0, width: 1200, height: 48 })
      .greyscale()
      .raw()
      .toBuffer();
    assert.ok(
      strip.filter((x) => x > 220).length > 500 && strip.filter((x) => x < 70).length > 50000,
    );
    assert.match((await draft()).facts.photoNotes.join(' '), /Synthetic/);

    // Edit every kind of fact with both translations populated and then collapsed.
    for (const group of ['specs', 'functions', 'accessories', 'defects', 'note-group'])
      await $('#' + group + ' > summary').click();
    const selectors = [
      '#identity > .fact',
      '#identity > .fact',
      '#specs .fact > .fact',
      '#specs .fact > .fact',
      '#functions .fact > .fact',
      '#accessories .fact > .fact',
      '#defects .fact > .fact',
      '#notes .fact',
    ];
    const updated = [
      'NewBrand',
      'NewModel',
      'Finish',
      'Matte',
      'Screen touch',
      'Adapter',
      'Cracked glass',
      'Replacement housing',
    ];
    for (const [i, selector] of selectors.entries()) {
      const f = $(selector).nth([1, 3].includes(i) ? 1 : 0);
      const source = f.locator('input[type=text]').first(),
        checked = f.locator('[type=checkbox]');
      await f.locator('summary').click();
      const translations = f.locator('details input');
      await translations.nth(0).fill('Obsolete ' + i);
      await translations.nth(1).fill('过时译文 ' + i);
      await checked.check();
      await f.locator('summary').click();
      await source.fill(updated[i]);
      assert.ok(!(await checked.isChecked()));
      assert.deepEqual(await translations.evaluateAll((inputs) => inputs.map((x) => x.value)), [
        '',
        '',
      ]);
      await checked.check();
    }
    for (const selector of ['#reset', '#demo', '.mast a[hreflang]']) {
      await confirm(selector, false);
      assert.equal(page.url(), url.href);
      assert.equal(await $('#height').inputValue(), '690');
      assert.equal(hash((await download('#save-photo')).data), manifest.outputSha256);
      assert.match(await $('#description').textContent(), /Cracked glass/);
    }
    for (const group of ['defects', 'functions', 'accessories', 'specs'])
      await $('#' + group + ' .add').click();
    const exported = await draft();
    for (const group of ['defects', 'functions', 'accessories', 'specs'])
      assert.equal(exported.facts[group].length, group === 'specs' ? 2 : 1);
    assert.deepEqual(createDraft(exported.facts).facts, exported.facts);
    assert.deepEqual(createDraft(exported.facts).listing, exported.listing);
    const md = (await download('#save-md')).data.toString();
    assert.equal(md, markdown(exported));
    assert.doesNotMatch(
      JSON.stringify(exported) + md,
      /Obsolete|过时译文|Illustrated scratch|示意划痕/,
    );
    for (const lang of ['en', 'zh']) {
      await $('#' + lang).click();
      const listing = exported.listing[lang];
      for (const value of updated) assert.ok(listing.description.includes(value), value);
      for (const field of ['title', 'description']) {
        assert.equal(await $('#' + field).textContent(), listing[field]);
        await $('#copy-' + field).click();
        assert.equal(await page.evaluate(() => window.copied), listing[field]);
      }
    }
    await confirm('#reset', true);
    assert.equal(await $('#title').textContent(), '');
    await $('#category').selectOption('phone');
    await $('#defects > summary').click();
    await $('#inspected').check();
    await $('#assessment').selectOption('none_seen');
    await $('#defect-confirmed').check();
    assert.match(
      await $('#description').textContent(),
      en ? /No visible defects observed/ : /未发现可见瑕疵/,
    );
    await $('#defects .add').click();
    await $('#defects .fact summary').click();
    await $('#defects details input').first().fill('Possible damage');
    assert.equal(await $('#assessment').inputValue(), 'unknown');
    assert.ok(await $('#assessment option[value=none_seen]').isDisabled());
    assert.doesNotMatch(
      (await download('#save-md')).data.toString(),
      /No visible defects observed|未发现可见瑕疵/,
    );
    // Real browser invisible-only translations must not erase a confirmed disclosure,
    // and a blank first row must not redirect reviewers to the wrong visible row.
    await confirm('#reset', true);
    await $('#category').selectOption('phone');
    if (!(await $('#defects').getAttribute('open') !== null)) await $('#defects > summary').click();
    await $('#defects .add').click();
    const blankDefect = $('#defects .fact > .fact').first();
    await blankDefect.locator('input[type=text]').first().fill('\u3164');
    assert.ok(await blankDefect.locator('[type=checkbox]').isDisabled());
    await $('#defects .add').click();
    const secondDefect = $('#defects .fact > .fact').nth(1);
    await secondDefect.locator('input[type=text]').first().fill('Shattered screen');
    await secondDefect.locator('summary').click();
    for (const f of await secondDefect.locator('details input').all()) await f.fill('\u200b');
    await secondDefect.locator('[type=checkbox]').check();
    await $('#defects .add').click();
    await $('#defects .fact > .fact').nth(2).locator('input[type=text]').first().fill('Possible crack');
    await $('#inspected').check();
    await $('#assessment').selectOption('known');
    await $('#defect-confirmed').check();
    assert.ok(!await $('#save-md').isDisabled());
    const defectDraft = await draft();
    for (const lang of ['en','zh']) {
      assert.match(defectDraft.listing[lang].description,/Shattered screen/);
      await $('#' + lang).click();
      await $('#copy-description').click();
      assert.match(await page.evaluate(()=>window.copied),/Shattered screen/);
      assert.match(await $('#description').textContent(),/Shattered screen/);
    }
    assert.match((await download('#save-md')).data.toString(),/Shattered screen/);
    assert.match(await $('#review-list').textContent(), en ? /possible defect 3/ : /瑕疵 3/);
    assert.doesNotMatch(await $('#review-list').textContent(), en ? /possible defect 2/ : /可能存在的瑕疵 2/);
    assert.equal(defectDraft.facts.defects.length,2);
    assert.ok(defectDraft.review.todo.some(x=>x.includes('possible defect 2')));
    for (const group of ['specs','functions','accessories']) {
      if (!(await $('#' + group).getAttribute('open') !== null)) await $('#' + group + ' > summary').click();
      await $('#' + group + ' .add').click();
      await $('#' + group + ' .add').click();
      if (group==='specs') await $('#' + group + ' > div > .fact').nth(1).locator('input[type=text]').first().fill('Unconfirmed spec');
      else await $('#' + group + ' .fact > .fact').nth(1).locator('input[type=text]').first().fill('Unconfirmed row');
    }
    const reviewText=await $('#review-list').textContent();
    for (const label of en ? ['spec 2','function test 2','accessory 2'] : ['规格 2','功能测试 2','随附物品 2'])
      assert.ok(reviewText.includes(label),label);
    if (!(await $('#pricing').getAttribute('open') !== null)) await $('#pricing > summary').click();
    await $('#price').fill('0.001');
    assert.ok(await $('#price-confirmed').isDisabled());
    assert.ok(await $('#save-json').isDisabled());
    assert.match(await $('#input-error').textContent(), en ? /two decimal/ : /两位小数/);
    await $('#price').fill('0.29');
    await $('#price-confirmed').check();
    assert.match(await $('#description').textContent(), /0\.29/);
    await $('#currency').selectOption('JPY');
    assert.ok(await $('#price-confirmed').isDisabled());
    assert.match(await $('#input-error').textContent(), en ? /whole number/ : /整数/);
    await $('#price').fill('29');
    await $('[data-add=market]').click();
    await $('#market [type=number]').fill('1.001');
    assert.ok(await $('#market [type=checkbox]').last().isDisabled());
    assert.ok(await $('#save-md').isDisabled());
    await $('#market [type=number]').fill('');
    assert.deepEqual((await draft()).facts.market, []);

    await $('#photo-file').setInputFiles({ ...file('mismatch.png'), buffer: jpeg });
    await page.waitForFunction(() => !!document.querySelector('#file-error').textContent);
    assert.match(await $('#file-error').textContent(), en ? /declared format/ : /格式一致/);
    await waitCount(0);
    await $('#photo-file').setInputFiles(file('first.png'));
    await waitCount(1);
    await hold('second.png');
    await $('#photo-file').setInputFiles(file('second.png'));
    await held();
    assert.match(await $('#import-status').textContent(), en ? /Reading/ : /读取/);
    await $('#brightness').press('ArrowRight');
    await prepare();
    const first = JSON.parse((await download('#save-manifest')).data);
    assert.equal(first.original.format, 'image/png');
    assert.ok(!first.synthetic);
    assert.equal(first.adjustments.brightness, 1.01);
    await release();
    await waitCount(2);
    assert.equal(await $('#photo-name').textContent(), 'first.png');
    await $('#tray button').first().click();
    assert.equal(await $('#brightness').inputValue(), '1.01');
    assert.equal(hash((await download('#save-photo')).data), first.outputSha256);
    await $('#tray button').last().click();
    await hold('second.png');
    await $('#prepare').click();
    await held();
    await $('#rotate').selectOption('90');
    await release();
    assert.ok(await $('#save-photo').isDisabled());
    await prepare();
    assert.equal(JSON.parse((await download('#save-manifest')).data).adjustments.rotate, 90);
    await confirm('#reset', true);
    await hold('pending.png');
    await $('#photo-file').setInputFiles(file('pending.png'));
    await held();
    await confirm('#reset', true);
    await release();
    await waitCount(0);
    assert.match(await $('#import-status').textContent(), en ? /cancelled/ : /已取消/);
    await $('#category').selectOption('tablet');
    loading = true;
    await confirm('.mast a[hreflang]', true);
    await page.waitForURL(other.href);
    assert.equal(await $('#category').inputValue(), '');
    assert.deepEqual(errors, []);
    console.log(
      'PASS bilingual integrity, keyboard, cancellation, isolation and race',
      url.pathname,
    );
  } finally {
    await browser.close();
  }
}
