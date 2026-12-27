import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Собирает sw.js: ему нужен полный список файлов этой сборки. */
function serviceWorker(): Plugin {
  let out = '';
  return {
    name: 'photoframe-sw',
    apply: 'build',
    configResolved(c) { out = join(c.root, c.build.outDir); },
    closeBundle() {
      const files = readdirSync(out, { recursive: true, withFileTypes: true }).filter(f => f.isFile() && f.name !== 'sw.js' && !f.name.startsWith('.'))
        .map(f => join(f.parentPath, f.name).slice(out.length + 1).replaceAll('\\', '/')).sort();
      const code = readFileSync('src/sw.js', 'utf8');
      const hash = createHash('sha256').update(code);
      for (const f of files) hash.update(f).update(readFileSync(join(out, f)));
      writeFileSync(join(out, 'sw.js'), code.replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(files)));
    },
  };
}

export default defineConfig({
  // Сайт может лежать в подпапке, например на GitHub Pages: BASE_PATH=/open-photoframe/
  base: process.env.BASE_PATH ?? '/',
  plugins: [react(), serviceWorker()],
  test: { environment: 'jsdom', setupFiles: './src/test/setup.ts', include: ['src/**/*.test.{ts,tsx}', 'server/**/*.test.ts'] },
});
