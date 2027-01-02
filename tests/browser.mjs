import { base, openBrowser, isStaticFavicon } from './browser-context.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const out = process.env.SCREENSHOT_DIR || 'playwright-output';
fs.mkdirSync(out, { recursive: true });
for (const w of [1440, 768, 390, 320]) {
  const { browser: b, page: p } = await openBrowser(w);
  try {
    let errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await p.goto(base);
    const requests = [];
    p.on('request', (r) => { if (!isStaticFavicon(r)) requests.push(r.url()); });
    const checkWidth = async () => {
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
    };
    await checkWidth();
    assert.equal(await p.locator('#category').inputValue(), '');
    assert.ok(await p.locator('#draft-start').isVisible());
    assert.ok(await p.locator('#save-md').isDisabled());
    assert.equal(await p.locator('#empty').isVisible(), true);
    assert.equal(await p.locator('#original').isVisible(), false);
    await p.screenshot({ path: path.join(out, `home-${w}.png`) });
    await p.locator('#demo').click();
    await p.waitForFunction(() =>
      document.querySelector('#mode').textContent.includes('SYNTHETIC'),
    );
    await p.waitForFunction(() => document.querySelector('#photo-tools').hidden === false);
    await p.locator('#original').evaluate((img) => img.decode());
    await checkWidth();
    assert.equal(await p.locator('#prepared').isVisible(), false);
    assert.match(await p.locator('#defects > summary').innerText(), /1 项瑕疵/);
    assert.match(await p.locator('#functions > summary').innerText(), /未测试/);
    assert.match(await p.locator('#review-count').innerText(), /1 项待核对 · 2 项未纳入/);
    assert.equal(await p.locator('#pending').textContent(), '1待核');
    assert.match(await p.locator('#grade-hint').textContent(), /使用痕迹/);
    assert.match(await p.locator('#description').innerText(), /划痕/);
    await p.screenshot({ path: path.join(out, `demo-${w}.png`) });
    await p.locator('#open-original').click();
    await p.locator('#zoom').click();
    assert.equal(await p.locator('#viewer img.actual').isVisible(), true);
    await p.keyboard.press('Escape');
    if (w <= 390) {
      for (const id of ['facts', 'draft', 'photos']) {
        await p.locator(`.steps a[href="#${id}"]`).click();
        await p.waitForFunction((id) => {
          const target = document.getElementById(id).getBoundingClientRect();
          return (
            target.top >= document.querySelector('.steps').getBoundingClientRect().bottom &&
            target.top < innerHeight / 2
          );
        }, id);
        await p.screenshot({ path: path.join(out, `${id}-${w}.png`) });
      }
    }
    await p.locator('#review > summary').click();
    await p.locator('#review-list a[href="#functions"]').click();
    assert.equal(await p.locator('#functions select').isVisible(), true);
    await p.locator('#functions select').selectOption('failed');
    const confirmation = p.locator('#functions input[type=checkbox]');
    assert.equal(await confirmation.isChecked(), false);
    await confirmation.check();
    assert.match(await p.locator('#functions > summary').innerText(), /未通过/);
    assert.match(await p.locator('#description').innerText(), /卖家测试未通过/);
    assert.match(await p.locator('#review-list').innerText(), /失败/);
    await checkWidth();
    await p.locator('#reviewed').check();
    await p.locator('#rotate').selectOption('90');
    await p.locator('#format').selectOption('png');
    await p.locator('#prepare').click();
    await p.waitForFunction(() => !document.querySelector('#save-photo').disabled);
    assert.equal(await p.locator('#reviewed').isChecked(), false);
    assert.equal(await p.locator('#prepared').isVisible(), true);
    await checkWidth();
    const download = async (id) => {
      let q = p.waitForEvent('download');
      await p.locator(id).click();
      return fs.readFileSync(await (await q).path());
    };
    const m = JSON.parse(await download('#save-manifest'));
    assert.equal(m.output.width, 800);
    assert.equal(m.output.height, 1200);
    assert.equal(
      crypto
        .createHash('sha256')
        .update(await download('#save-original'))
        .digest('hex'),
      m.originalSha256,
    );
    assert.equal(
      crypto
        .createHash('sha256')
        .update(await download('#save-photo'))
        .digest('hex'),
      m.outputSha256,
    );
    await p.locator('#en').click();
    assert.match(await p.locator('#description').innerText(), /scratch/);
    const exported = JSON.parse(await download('#save-json'));
    assert.equal(exported.status, 'draft_requires_user_review');
    assert.equal(await p.locator('#description').textContent(), exported.listing.en.description);
    await p.locator('#zh').click();
    assert.equal(await p.locator('#description').textContent(), exported.listing.zh.description);
    await p.locator('#en').click();
    assert.match((await download('#save-md')).toString(), /Review before posting/);
    await p.locator('#crop-options > summary').click();
    await p.locator('#crop').check();
    assert.equal(await p.locator('#prepared').isVisible(), false);
    await p.locator('#prepare').click();
    await p.waitForFunction(() =>
      document.querySelector('#photo-status').textContent === '请确认裁切后瑕疵及随附物品仍可见。',
    );
    assert.deepEqual(
      requests.filter((x) => !x.startsWith('blob:')),
      [],
    );
    p.once('dialog', dialog => dialog.accept());
    await p.locator('#reset').click();
    assert.equal(await p.locator('#photo-tools').isVisible(), false);
    assert.equal(await p.locator('#empty').isVisible(), true);
    assert.equal(await p.locator('#draft .synthetic').isVisible(), false);
    assert.doesNotMatch(await p.locator('#description').innerText(), /scratch/);
    await p.locator('#category').selectOption('camera');
    assert.match(await p.locator('#review-count').innerText(), /6 项待核对/);
    await p.locator('#photo-file').setInputFiles('public/demo-camera.jpg');
    await p.waitForFunction(() => !document.querySelector('#photo-tools').hidden);
    await p.locator('#prepare').click();
    await p.waitForFunction(() => !document.querySelector('#save-photo').disabled);
    await p
      .locator('#identity .fact input[type=text]')
      .first()
      .fill('<img src=x onerror=alert(1)>');
    await p.locator('#identity .fact input[type=checkbox]').first().check();
    assert.match(await p.locator('#title').innerText(), /<img/);
    assert.equal(await p.locator('#title img').count(), 0);
    await p.locator('#identity .fact input[type=text]').first().fill('Unconfirmed');
    assert.doesNotMatch(await p.locator('#title').innerText(), /Unconfirmed/);
    await p.locator('#pricing > summary').click();
    await p.locator('[data-add=market]').click();
    assert.deepEqual(JSON.parse(await download('#save-json')).facts.market, []);
    await p.locator('#market [type=number]').fill('10');
    assert.equal(await p.locator('#save-json').isDisabled(), true);
    await checkWidth();
    await p.locator('#market .row-head button').click();
    assert.equal(await p.locator('#save-json').isDisabled(), false);
    await checkWidth();
    assert.deepEqual(
      requests.filter((x) => !x.startsWith('blob:')),
      [],
    );
    assert.deepEqual(errors, []);
    console.log('PASS browser', w);
  } finally {
    await b.close();
  }
}
