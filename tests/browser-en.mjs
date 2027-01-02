import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { createDraft, markdown } from '../src/core.mjs';
import { base, openBrowser, isStaticFavicon } from './browser-context.mjs';

const out = process.env.SCREENSHOT_DIR || 'playwright-output';
mkdirSync(out, { recursive: true });
const demo = JSON.parse(readFileSync('public/demo-facts.json'));
const jpeg = readFileSync('public/demo-camera.jpg');
const hash = (data) => createHash('sha256').update(data).digest('hex');
const widths = [1440, 768, 390, 320];
const fixture = async (format) => ({
  name: 'synthetic-' + format + '.' + format,
  mimeType: 'image/' + format,
  buffer: await sharp(jpeg)
    .resize(600)
    .withExif({ IFD0: { Artist: 'Synthetic test only' } })
    .toFormat(format)
    .toBuffer(),
});
const png = await fixture('png'),
  webp = await fixture('webp');

function monitor(p) {
  const errors = [],
    requests = [];
  p.setDefaultTimeout(6000);
  p.on('pageerror', (error) => errors.push(error.message));
  p.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  p.on('request', (r) => {
    if (!r.url().startsWith('blob:') && !isStaticFavicon(r)) requests.push([r.resourceType(), r.url()]);
  });
  p.on('websocket', (socket) => errors.push(socket.url()));
  return { errors, requests };
}

async function fits(p) {
  const overflow = await p.evaluate(() => {
    const failures = [];
    for (const element of document.querySelectorAll(
      'body,main,.panel,button,summary,label,fieldset,pre,.steps,footer',
    )) {
      const rect = element.getBoundingClientRect();
      if (
        rect.width &&
        (rect.right > innerWidth + 1 ||
          rect.left < -1 ||
          element.scrollWidth > element.clientWidth + 1)
      )
        failures.push([
          element.id || element.className || element.tagName,
          element.scrollWidth,
          element.clientWidth,
        ]);
    }
    return failures;
  });
  assert.deepEqual(overflow, []);
}
for (const width of widths) {
  const { browser, page: p } = await openBrowser(width, { hasTouch: width <= 768 });
  const { errors, requests } = monitor(p);
  const $ = (selector) => p.locator(selector);
  const download = async (id) => {
    const [file] = await Promise.all([p.waitForEvent('download'), $(id).click()]);
    return readFileSync(await file.path());
  };
  const shot = (name) => p.screenshot({ path: out + '/en-' + name + '-' + width + '.png' });
  const waitText = (id, part) =>
    p.waitForFunction(
      ([id, part]) => document.getElementById(id).textContent.includes(part),
      [id, part],
    );
  const prepare = async () => {
    await $('#prepare').click();
    await p.waitForFunction(() => !document.getElementById('save-photo').disabled);
  };
  try {
    const response = await p.goto(base + 'en/');
    assert.match(response.headers()['content-security-policy'], /connect-src 'none'/);
    for (const [type, url] of requests) {
      assert.equal(new URL(url).origin, new URL(base).origin);
      assert.ok(['document', 'script', 'stylesheet', 'image'].includes(type));
    }
    requests.length = 0;
    assert.equal(await $('#en').getAttribute('aria-pressed'), 'true');
    assert.equal(await $('#count').textContent(), '0 / 12');
    assert.equal(await $('#category').inputValue(), '');
    assert.ok(await $('#draft-start').isVisible());
    assert.ok(await $('#save-json').isDisabled());
    assert.equal(await $('#condition-confirmed').isDisabled(), true);
    await fits(p);
    await shot('start');
    await $('#demo').click();
    await p.waitForFunction(() => !document.querySelector('#photo-tools').hidden && document.querySelector('#original').getAttribute('src'));
    await $('#original').evaluate((img) => img.decode());
    assert.match(await $('#mode').textContent(), /SYNTHETIC/);
    assert.match(await $('#review-count').textContent(), /1 to check · 2 omitted/);
    assert.equal(await $('#description').textContent(), createDraft(demo).listing.en.description);
    assert.doesNotMatch(
      await $('body')
        .innerText()
        .then((s) => s.replaceAll('中文', '')),
      /\p{Script=Han}/u,
    );
    await fits(p);
    await shot('demo');
    if (width <= 768) {
      for (const key of ['facts', 'draft', 'photos']) {
        const a = $('.steps [href="#' + key + '"]');
        await a.tap();
        const top = (await $('#' + key).boundingBox()).y,
          bar = await $('.steps').boundingBox();
        assert.ok(top >= bar.y + bar.height - 1 && top < 450, key + ' top ' + top);
        assert.equal(await a.getAttribute('aria-current'), 'location');
        await shot(key);
      }
    }
    await $('#open-original').click();
    await $('#zoom').click();
    assert.ok(await $('#viewer img.actual').isVisible());
    await p.keyboard.press('Escape');
    assert.ok(await $('#open-original').evaluate((el) => document.activeElement === el));
    await $('#review summary').click();
    await $('#review-list [href="#functions"]').click();
    assert.ok(await $('#functions select').isVisible());
    await $('#functions select').selectOption('failed');
    const confirmed = $('#functions input[type=checkbox]');
    assert.ok(!(await confirmed.isChecked()));
    assert.doesNotMatch(await $('#description').textContent(), /seller test failed/);
    await confirmed.check();
    assert.match(await $('#description').textContent(), /seller test failed/);
    assert.match(await $('#review-list').textContent(), /failed tests/);
    await $('#reviewed').check();
    await $('#shot').selectOption('wear');
    assert.equal(await $('[data-shot=wear]').textContent(), 'Photo 1');
    assert.ok(!(await $('#reviewed').isChecked()));
    await $('#rotate').selectOption('90');
    await $('#brightness').press('ArrowRight');
    await $('#format').selectOption('png');
    await $('#crop-options summary').click();
    await $('#crop').check();
    await $('#prepare').click();
    await waitText('photo-status', 'Confirm that');
    await $('#width').fill('801');
    await $('#height').fill('1200');
    await $('#crop-confirmed').check();
    await $('#prepare').click();
    await waitText('photo-status', 'within the rotated image');
    await $('#width').fill('400');
    assert.ok(!(await $('#crop-confirmed').isChecked()));
    await $('#crop-confirmed').check();
    await $('#prepare').click();
    await waitText('photo-status', '60%');
    await $('#width').fill('760');
    assert.match(
      await $('#crop-size').textContent(),
      /800 × 1200 px after rotation · 95% retained/,
    );
    await $('#crop-confirmed').check();
    await prepare();
    await $('#prepared').evaluate((img) => img.decode());
    await fits(p);
    await $('#open-prepared').click();
    await $('#zoom').click();
    await $('#viewer button:last-child').click();
    const original = await download('#save-original'),
      copy = await download('#save-photo');
    const log = JSON.parse(await download('#save-manifest'));
    assert.equal(log.synthetic, true);
    assert.equal(log.original.format, 'image/jpeg');
    assert.deepEqual(original, jpeg);
    assert.equal(hash(original), log.originalSha256);
    assert.equal(hash(copy), log.outputSha256);
    assert.deepEqual(
      [log.output.width, log.output.height, log.adjustments.brightness],
      [760, 1200, 1.01],
    );
    assert.equal(log.adjustments.cropKeepsDefectsVisible, true);
    const meta = await sharp(copy).metadata();
    assert.deepEqual([meta.width, meta.height, meta.format], [760, 1200, 'png']);
    await $('#photo-file').setInputFiles([png, webp]);
    await waitText('count', '3 / 12');
    assert.equal(await $('#shot').inputValue(), '');
    assert.ok(await $('#save-manifest').isDisabled());
    await $('#rotate').selectOption('180');
    await $('#tray button').nth(1).click();
    await prepare();
    assert.ok((await sharp(png.buffer).metadata()).exif);
    assert.deepEqual(await download('#save-original'), png.buffer);
    assert.equal((await sharp(await download('#save-photo')).metadata()).exif, undefined);
    await $('#tray button').nth(2).click();
    assert.equal(await $('#rotate').inputValue(), '180');
    await prepare();
    await $('#remove-photo').click();
    await $('#tray button').first().click();
    assert.equal(await $('#shot').inputValue(), 'wear');
    assert.equal(await $('#width').inputValue(), '760');
    assert.equal(hash(await download('#save-photo')), log.outputSha256);
    await $('#rotate').selectOption('0');
    assert.ok(await $('#save-photo').isDisabled());
    assert.ok(!(await $('#crop-confirmed').isChecked()));
    assert.ok(!(await $('#prepared').isVisible()));
    // Exercise the clipboard UI without touching the host clipboard.
    await p.evaluate(() =>
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (value) => {
            window.testCopy = value;
          },
        },
      }),
    );
    const exported = JSON.parse(await download('#save-json'));
    assert.equal(exported.status, 'draft_requires_user_review');
    assert.deepEqual(exported.listing, createDraft(exported.facts).listing);
    assert.ok(!exported.review.photoNotes.some((x) => x.includes('Cropped')));
    assert.equal((await download('#save-md')).toString(), markdown(exported));
    for (const lang of ['zh', 'en']) {
      await $('#' + lang).click();
      for (const key of ['title', 'description']) {
        assert.equal(await $('#' + key).textContent(), exported.listing[lang][key]);
        await $('#copy-' + key).click();
        assert.equal(await p.evaluate(() => window.testCopy), exported.listing[lang][key]);
      }
      assert.match(await $('#review-list').textContent(), /failed tests/);
    }
    await p.evaluate(() => {
      navigator.clipboard.writeText = async () => {
        throw Error('Denied');
      };
    });
    await $('#copy-title').click();
    assert.match(await $('#draft-status').textContent(), /Select the text/);
    p.once('dialog', dialog => dialog.accept());
    await $('#reset').click();
    assert.ok(await $('#empty').isVisible());
    assert.equal(await $('#currency').inputValue(), 'USD');
    await $('#photo-file').setInputFiles({
      name: 'invalid.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('synthetic'),
    });
    await waitText('file-error', 'JPEG');
    await $('#photo-file').setInputFiles({
      name: 'broken.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from('broken'),
    });
    await waitText('file-error', 'Cannot read');
    await $('#photo-file').setInputFiles(Array(13).fill(png));
    await waitText('count', '12 / 12');
    assert.match(await $('#file-error').textContent(), /12 photos/);
    await fits(p);
    p.once('dialog', dialog => dialog.accept());
    await $('#reset').click();
    await $('#category').selectOption('phone');
    assert.match(await $('#review-count').textContent(), /6 to check/);
    const brand = $('#identity>.fact').first();
    await brand.locator('input[type=text]').first().fill('<img src=x onerror=alert(1)>');
    await brand.locator('[type=checkbox]').check();
    assert.match(await $('#title').textContent(), /<img/);
    assert.equal(await $('#title img').count(), 0);
    await brand.locator('summary').click();
    await brand.getByLabel('English').fill('Synthetic');
    assert.ok(!(await brand.locator('[type=checkbox]').isChecked()));
    await brand.locator('[type=checkbox]').check();
    assert.match(await $('#title').textContent(), /Synthetic/);
    await $('#defects summary').click();
    await $('#assessment').selectOption('known');
    assert.ok(await $('#save-json').isDisabled());
    assert.match(await $('#input-error').textContent(), /confirm at least one/);
    await $('#assessment').selectOption('unknown');
    await $('#inspected').check();
    await $('#assessment').selectOption('none_seen');
    assert.ok(await $('#save-json').isDisabled());
    await $('#defect-confirmed').check();
    assert.match(await $('#description').textContent(), /No visible defects observed/);
    await $('#defects .add').click();
    await $('#defects .fact input[type=text]').first().fill('Synthetic scuff');
    assert.doesNotMatch(await $('#description').textContent(), /No visible defects observed/);
    await $('#defects .fact input[type=checkbox]').check();
    assert.equal(await $('#assessment').inputValue(), 'unknown');
    assert.match(await $('#description').textContent(), /Synthetic scuff/);
    await $('#specs summary').click();
    await $('#specs .add').click();
    const spec = $('#specs .fact > .fact');
    for (const [index, text] of ['Finish', 'Synthetic blue'].entries()) {
      await spec.nth(index).locator('input[type=text]').first().fill(text);
      assert.doesNotMatch(await $('#description').textContent(), /Finish/);
      await spec.nth(index).locator('[type=checkbox]').check();
    }
    assert.match(await $('#description').textContent(), /Finish: Synthetic blue/);
    await $('#accessories summary').click();
    await $('#accessories .add').click();
    await $('#accessories input[type=text]').first().fill('Illustrated strap');
    await $('#accessories [type=checkbox]').check();
    assert.match(await $('#description').textContent(), /Illustrated strap/);
    await $('#pricing summary').click();
    await $('#price').fill('-5');
    assert.ok(await $('#save-md').isDisabled());
    await $('#price').fill('19');
    await $('#price-confirmed').check();
    assert.match(await $('#description').textContent(), /\$19.00/);
    await $('#currency').selectOption('EUR');
    assert.ok(!(await $('#price-confirmed').isChecked()));
    assert.doesNotMatch(await $('#description').textContent(), /Seller asking price/);
    await $('[data-add=market]').click();
    assert.deepEqual(JSON.parse(await download('#save-json')).facts.market, []);
    await $('#market [type=number]').fill('15.5');
    assert.ok(await $('#save-json').isDisabled());
    assert.match(await $('#draft-error').textContent(), /date/);
    await $('#market [type=date]').fill('2025-01-01');
    assert.match(await $('#draft-error').textContent(), /source/);
    await $('#market [type=text]').fill('Synthetic source');
    await $('#market [type=checkbox]').first().check();
    await $('#market [type=checkbox]').last().check();
    assert.match(await $('#market-summary').textContent(), /USD.*Median 15.5/);
    await $('#market [type=text]').fill('Changed source');
    assert.equal(await $('#market-summary').textContent(), '');
    await fits(p);
    assert.deepEqual(
      await p.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie]),
      [0, 0, ''],
    );
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    console.log('PASS English workflow, integrity, no app requests', width);
  } finally {
    await browser.close();
  }
}
