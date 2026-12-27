import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { version } from './package.json';

/** Every Phosphor icon file holds six drawings, and TuneBox uses two of them: leaving out the rest makes the download much smaller */
const onlyUsedWeights = (): Plugin => ({
  name: 'only-used-icon-weights',
  apply: 'build',
  transform(code, id) {
    if (!/@phosphor-icons\/react\/dist\/defs\//.test(id)) return null;
    const lean = code.replace(/\[\s*"(thin|light|regular|duotone)",[\s\S]*?\n {2}\](,?)/g, '');
    return { code: lean, map: null };
  },
});

export default defineConfig(({ mode }) => ({
  // Works at any address, also in a folder like /tunebox/app/
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version) },
  // `npm run build:public` never reads .env files, so a private key can't end up in what others download
  envDir: mode === 'public' ? './docs/no-env' : undefined,
  plugins: [react(), onlyUsedWeights()],
  server: {
    port: 5173,
    host: true,
    // Without this, a file read in the moment it is being saved stays empty and the page goes blank
    // The Windows and Android apps are built inside this folder, and its files are locked for a moment: watching them stops the server
    watch: { awaitWriteFinish: { stabilityThreshold: 150, pollInterval: 30 }, ignored: ['**/desktop/**', '**/android/**', '**/dist/**'] },
  },
}));
