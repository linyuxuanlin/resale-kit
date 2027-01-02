import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { base, openBrowser } from './browser-context.mjs';

const domain = 'https://resale-kit.wiki-power.com';
const built = (name) => readFileSync('dist/' + name);
for (const name of readdirSync('public')) {
  assert.deepEqual(built(name), readFileSync('public/' + name), name);
}
assert.deepEqual(built('resale-kit-offline.js'), readFileSync('dist-core/resale-kit-offline.js'));
const policy = built('_headers')
  .toString()
  .match(/Content-Security-Policy: (.*)/)[1];
for (const rule of [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "connect-src 'none'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'none'",
  "base-uri 'self'",
]) {
  assert.ok(policy.split('; ').includes(rule), rule);
}
assert.doesNotMatch(policy, /unsafe|https?:|\*/);
assert.ok(
  built('robots.txt')
    .toString()
    .includes(domain + '/sitemap.xml'),
);
const { browser, page: p } = await openBrowser(320, { javaScriptEnabled: false });
p.setDefaultTimeout(5000);
const requests = [];
p.on('request', (r) => requests.push(r.url()));
try {
  const sitemap = await p.evaluate((xml) => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror')) throw Error('Invalid sitemap XML');
    return [
      ...doc.getElementsByTagNameNS('http://www.sitemaps.org/schemas/sitemap/0.9', 'url'),
    ].map((entry) => [
      entry.querySelector('loc').textContent,
      [...entry.getElementsByTagNameNS('http://www.w3.org/1999/xhtml', 'link')].map((link) => [
        link.getAttribute('hreflang'),
        link.getAttribute('href'),
      ]),
    ]);
  }, built('sitemap.xml').toString());
  assert.equal(sitemap.length, 4);
  for (const path of ['/', '/en/', '/guide/', '/en/guide/']) {
    const english = path.startsWith('/en/');
    const guide = path.endsWith('guide/');
    const zh = guide ? '/guide/' : '/',
      en = '/en' + zh;
    const response = await p.goto(new URL(path, base).href);
    assert.equal(response.status(), 200);
    assert.equal(response.headers()['content-security-policy'], policy);
    assert.equal(await p.locator('html').getAttribute('lang'), english ? 'en' : 'zh-CN');
    assert.equal(await p.locator('link[rel=canonical]').getAttribute('href'), domain + path);
    const expected = [
      ['zh-CN', domain + zh],
      ['en', domain + en],
      ['x-default', domain + zh],
    ];
    assert.deepEqual(
      await p
        .locator('link[rel=alternate]')
        .evaluateAll((links) => links.map((l) => [l.hreflang, l.href])),
      expected,
    );
    assert.deepEqual(new Map(sitemap).get(domain + path), expected);
    if (guide) {
      assert.match(await p.locator('article').innerText(), /SHA-256/);
      assert.match(await p.locator('article').innerText(), /MCP/);
      assert.equal(await p.locator('.brand').getAttribute('href'), english ? '/en/' : '/');
    } else {
      assert.match(await p.locator('body').innerText(), /JavaScript/);
      assert.equal(
        await p
          .locator('button:visible,input:visible,select:visible,.workspace:visible,.steps:visible')
          .count(),
        0,
      );
      assert.equal(
        await p.locator('noscript a').getAttribute('href'),
        english ? '/en/guide/' : '/guide/',
      );
    }
    const link = p.locator('.mast a[hreflang]');
    for (const width of [1440, 768, 390, 320]) {
      await p.setViewportSize({ width, height: 800 });
      assert.ok(await link.isVisible());
      assert.ok(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        path + ' ' + width,
      );
    }
    await link.click();
    await p.waitForURL(new URL(english ? zh : en, base).href);
    console.log('PASS no-JS, language link, CSP, canonical and sitemap', path);
  }
  assert.ok(requests.every((url) => new URL(url).origin === new URL(base).origin));
} finally {
  await browser.close();
}
