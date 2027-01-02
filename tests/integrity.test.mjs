import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { build } from 'vite';
import sharp from 'sharp';
import { createDraft, markdown, validateAmount, hasVisibleText } from '../src/core.mjs';
import { processPhoto } from '../src/photo-node.mjs';
import { detectPhotoType, processBrowserPhoto } from '../src/offline.mjs';

const phone = { category: 'phone' };
const inspected = {
  ...phone,
  inspected: true,
  defectConfirmed: true,
  defectAssessment: 'none_seen',
};
const blank = { value: ' ', confirmed: false };
const failed = { ...blank, confirmed: true, result: 'failed' };
const damage = { ...inspected, defects: [{ zh: '屏幕裂纹', confirmed: false }] };
const cents = { ...phone, price: { amount: 0.001, currency: 'USD', confirmed: true } };
const invisible = '\u200b\u3164\u115f\u0301\u2800';
const untranslatedDamage = {
  ...phone, inspected: true, defectAssessment: 'known', defectConfirmed: true,
  defects: [{value: 'Shattered screen', en: '\u200b', zh: '\u3164', confirmed: true}]
};
const invalid = [
  [{...phone, functions:[{value:'\u3164',result:'failed',confirmed:true}]}, /needs a name/],
  [{...phone, defects:[{value:'\u200b',confirmed:true}]}, /Confirmed defect needs a description/],
  [damage, /reported defects/],
  [{ ...phone, functions: [failed] }, /needs a name/],
  [cents, /two decimal places/],
  [{ category: '' }, /category/],
];

test('no reported issues are silently dropped, including hidden or whitespace-only labels', () => {
  for (const [input, reason] of invalid) assert.throws(() => createDraft(input), reason);
  for (const key of ['zh', 'en', 'value']) {
    for (const confirmed of [false, true]) {
      assert.throws(
        () => createDraft({ ...inspected, defects: [{ [key]: 'crack', confirmed }] }),
        /reported defects/,
      );
    }
    const result = createDraft({ ...phone, functions: [{ ...failed, [key]: '触屏' }] });
    assert.match(result.listing.en.description, /触屏: seller test failed/);
    assert.match(result.listing.zh.description, /触屏: 卖家测试未通过/);
  }
  for (const label of ['\u200b', '...', '\t']) {
    assert.throws(
      () => createDraft({ ...phone, functions: [{ ...failed, en: label }] }),
      /needs a name/,
    );
  }
  assert.throws(() => createDraft({ category: ['phone'] }), /category/);
});

test('invisible translations fall back to disclosure; meaningful Unicode is preserved', () => {
  assert.equal(hasVisibleText(invisible), false);
  const r = createDraft(untranslatedDamage);
  for (const lang of ['zh','en']) {
    assert.match(r.listing[lang].description, /Shattered screen/);
    assert.ok(r.listing[lang].translationNote);
  }
  assert.match(markdown(r), /Shattered screen/);
  assert.equal(r.facts.defects[0].value, 'Shattered screen');
  assert.equal(r.facts.defects[0].zh, '');
  assert.equal(r.facts.defects[0].en, '');
  const text = 'مشكلة اتصال 👩‍💻 / écran fissuré';
  assert.equal(createDraft({...phone, defects:[{value:text,confirmed:true}]}).facts.defects[0].value, text);
  const failedTest = createDraft({...phone,functions:[{value:'Power',en:invisible,zh:invisible,confirmed:true,result:'failed'}]});
  assert.match(failedTest.listing.en.description, /Power: seller test failed/);
  assert.match(failedTest.listing.zh.description, /Power: 卖家测试未通过/);
});

test('empty rows vanish, populated unconfirmed rows and confirmed inspections round-trip', () => {
  const first = createDraft({
    ...inspected,
    defects: [blank],
    functions: [{ ...blank, result: 'not_tested' }],
    accessories: [blank, { value: 'strap' }],
    specs: [{ name: blank, value: blank }],
  });
  assert.match(first.listing.en.description, /No visible defects observed/);
  assert.deepEqual(
    first.facts.accessories.map((a) => a.value),
    ['strap'],
  );
  for (const field of ['defects', 'functions', 'specs']) assert.deepEqual(first.facts[field], []);
  const again = createDraft(JSON.parse(JSON.stringify(first.facts)));
  for (const key of ['facts', 'listing', 'review']) assert.deepEqual(again[key], first[key]);
});

test('each supported currency validates price and comparison precision before formatting', () => {
  for (const currency of [
    'CNY',
    'USD',
    'HKD',
    'EUR',
    'GBP',
    'JPY',
    'SGD',
    'VND',
    'AUD',
    'CAD',
    'KRW',
  ]) {
    const whole = ['JPY', 'VND', 'KRW'].includes(currency);
    const price = { currency, amount: whole ? 1.5 : 0.001, confirmed: true };
    assert.throws(() => createDraft({ ...phone, price }), /Price/);
    assert.throws(
      () =>
        createDraft({ ...phone, market: [{ ...price, source: 'fixture', date: '2026-01-01' }] }),
      /Price/,
    );
    price.amount = whole ? 29 : 0.29;
    const { listing } = createDraft({ ...phone, price });
    for (const item of Object.values(listing))
      assert.match(item.description, whole ? /29/ : /0\.29/);
  }
  assert.throws(() => validateAmount(1, 'USD', '1.00000000000000001'), /two decimal/);
  assert.equal(validateAmount(0.01, 'USD', '100e-4'), 0.01);
});

test('CLI writes nothing and MCP reports the same validation failures', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'resale-invariants-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const input = join(dir, 'facts.json'),
    output = join(dir, 'out.md');
  for (const [facts, reason] of invalid) {
    writeFileSync(input, JSON.stringify(facts));
    const cli = spawnSync(
      process.execPath,
      ['bin/resale-kit.mjs', 'draft', input, '--output', output],
      { encoding: 'utf8' },
    );
    assert.equal(cli.status, 1);
    assert.match(cli.stderr, reason);
    assert.equal(existsSync(output), false);
    const request = {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'create_listing_draft', arguments: { facts } },
    };
    const mcp = spawnSync(process.execPath, ['bin/mcp.mjs'], {
      input: JSON.stringify(request) + '\n',
      encoding: 'utf8',
    });
    assert.equal(mcp.status, 0);
    const { result } = JSON.parse(mcp.stdout);
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, reason);
  }
  writeFileSync(input, JSON.stringify(untranslatedDamage));
  const cli = spawnSync(process.execPath,['bin/resale-kit.mjs','draft',input,'--format','md','--output',output],{encoding:'utf8'});
  assert.equal(cli.status,0,cli.stderr);
  assert.match(readFileSync(output,'utf8'),/Shattered screen/);
  const mcp = spawnSync(process.execPath,['bin/mcp.mjs'],{input:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'create_listing_draft',arguments:{facts:untranslatedDamage}}})+'\n',encoding:'utf8'});
  const result = JSON.parse(mcp.stdout).result;
  assert.ok(!result.isError);
  for (const value of Object.values(JSON.parse(result.content[0].text).listing))
    assert.match(value.description,/Shattered screen/);
});

const jpeg = readFileSync('public/demo-camera.jpg');
test('browser adapter checks signatures before decoding or recording the original MIME', async () => {
  for (const format of ['jpeg', 'png', 'webp']) {
    const bytes = await sharp(jpeg).resize(60).toFormat(format).toBuffer();
    const type = 'image/' + format;
    assert.equal(await detectPhotoType(new Blob([bytes], { type })), type);
    const wrong = new Blob([bytes], { type: format === 'png' ? 'image/jpeg' : 'image/png' });
    await assert.rejects(processBrowserPhoto(wrong), /signature/);
  }
  await assert.rejects(
    detectPhotoType(new Blob(['RIFF0000nope'], { type: 'image/webp' })),
    /signature/,
  );
});

test('cropping off the original disclaimer adds a visible label to the final synthetic pixels', async () => {
  for (const format of ['jpeg', 'png']) {
    const { data, manifest } = await processPhoto(jpeg, {
      crop: { left: 0, top: 0, width: 1200, height: 690 },
      cropKeepsDefectsVisible: true,
      brightness: 0.85,
      format,
    });
    assert.equal(manifest.synthetic, true);
    assert.match(manifest.disclosure.join(' '), /Synthetic demo/);
    const strip = await sharp(data)
      .extract({ left: 0, top: 642, width: 1200, height: 48 })
      .greyscale()
      .raw()
      .toBuffer();
    assert.ok(strip.filter((x) => x > 220).length > 500, 'white lettering');
    assert.ok(strip.filter((x) => x < 70).length > 50000, 'dark background');
  }
  const other = await sharp({
    create: { width: 100, height: 80, channels: 3, background: 'white' },
  })
    .png()
    .toBuffer();
  const { data, manifest } = await processPhoto(other, { format: 'png' });
  assert.ok(!manifest.synthetic);
  assert.ok((await sharp(data).raw().toBuffer()).every((x) => x === 255));
});

test('both distributions carry MIT, including the standalone module, which enforces the same guards', async () => {
  const notice = readFileSync('LICENSE', 'utf8');
  for (const mode of ['production', 'core']) {
    const result = await build({ mode, logLevel: 'error', build: { write: false } });
    const files = [result].flat().flatMap((r) => r.output);
    assert.equal(files.find((f) => f.fileName === 'LICENSE').source, notice);
    const scripts = files.filter((f) => f.type === 'chunk');
    assert.ok(scripts.length);
    for (const script of scripts) assert.ok(script.code.includes(notice), script.fileName);
    if (mode === 'core') {
      const js = scripts.find((f) => f.fileName === 'resale-kit-offline.js');
      const offline = await import(
        'data:text/javascript;base64,' + Buffer.from(js.code).toString('base64')
      );
      for (const [input, reason] of invalid)
        assert.throws(() => offline.createDraft(input), reason);
      assert.deepEqual(offline.createDraft(inspected).listing, createDraft(inspected).listing);
      assert.deepEqual(offline.createDraft(untranslatedDamage).listing, createDraft(untranslatedDamage).listing);
    }
  }
});
