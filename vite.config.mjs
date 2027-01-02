import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const asset = (name) => readFileSync(resolve('public', name));
const license = readFileSync(resolve('LICENSE'), 'utf8');
const notice = {
  name: 'resale-kit-license',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'LICENSE', source: license });
  },
};
const output = { banner: '/*!\n' + license + '*/' };
const headers = Object.fromEntries(
  asset('_headers')
    .toString()
    .trim()
    .split('\n')
    .slice(1)
    .map((line) => {
      const separator = line.indexOf(':');
      return [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
    }),
);

export default defineConfig(({ mode }) =>
  mode === 'core'
    ? {
        plugins: [notice],
        esbuild: { legalComments: 'inline' },
        build: {
          outDir: 'dist-core',
          rollupOptions: { output },
          lib: { entry: 'src/offline.mjs', formats: ['es'], fileName: 'resale-kit-offline' },
        },
      }
    : {
        plugins: [notice],
        esbuild: { legalComments: 'inline' },
        preview: { headers },
        // Embed the same public fixtures so even the demo works with connections disabled.
        define: {
          __DEMO_FACTS__: asset('demo-facts.json').toString(),
          __DEMO_JPEG__: JSON.stringify(asset('demo-camera.jpg').toString('base64')),
        },
        build: {
          modulePreload: { polyfill: false },
          rollupOptions: {
            output,
            input: {
              main: resolve('index.html'),
              guide: resolve('guide/index.html'),
              english: resolve('en/index.html'),
              englishGuide: resolve('en/guide/index.html'),
            },
          },
        },
      },
);
