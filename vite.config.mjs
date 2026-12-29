import {defineConfig} from 'vite';import {resolve} from 'node:path';
export default defineConfig(({mode})=>mode==='core'?{build:{outDir:'dist-core',lib:{entry:'src/offline.mjs',formats:['es'],fileName:'resale-kit-offline'}}}:{build:{rollupOptions:{input:{main:resolve('index.html'),guide:resolve('guide/index.html')}}}});
