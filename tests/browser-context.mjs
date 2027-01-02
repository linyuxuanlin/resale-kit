import { readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';

const { chromium } = await import(process.env.PW_PATH || 'playwright');
export const base = process.env.TEST_URL || 'http://127.0.0.1:18768/';

// Chromium may fetch the static site icon after the document load event.
// Only exempt its exact, body-less GET. Continue rejecting every app request.
export function isStaticFavicon(request) {
  return request.method() === 'GET'
    && request.postData() === null
    && request.url() === new URL('/favicon.svg', base).href;
}


// Exercise real documents and response headers even where a loopback server is unavailable.
async function serveDist(context) {
  const root = resolve('dist');
  const headers = Object.fromEntries(
    readFileSync(resolve(root, '_headers'), 'utf8')
      .trim()
      .split('\n')
      .slice(1)
      .map((line) => {
        const separator = line.indexOf(':');
        return [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
      }),
  );
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    const file = resolve(
      root,
      '.' + url.pathname + (url.pathname.endsWith('/') ? 'index.html' : ''),
    );
    if (url.origin !== new URL(base).origin || !file.startsWith(root + sep)) return route.abort();
    await route.fulfill({ path: file, headers });
  });
}

export async function openBrowser(width, options = {}) {
  const mac = process.platform === 'darwin';
  if (mac && process.env.PW_SINGLE_PROCESS) throw new Error('Single-process Chromium is disabled for unattended macOS QA; use installed Chrome.');
  const browser = await chromium.launch({
    headless: true,
    args: [
      ...(process.env.TEST_PROXY ? ['--proxy-server=' + process.env.TEST_PROXY] : []),
      ...(process.env.PW_SINGLE_PROCESS ? ['--single-process', '--no-zygote'] : []),
    ],
    ...(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : mac ? {channel: 'chrome'} : {}),
  });
  try {
    const ctx = await browser.newContext({
      viewport: { width, height: 900 },
      acceptDownloads: true,
      ...options,
    });
    if (process.env.PW_DIST) await serveDist(ctx);
    return { browser, ctx, page: await ctx.newPage() };
  } catch (error) {
    await browser.close();
    throw error;
  }
}
