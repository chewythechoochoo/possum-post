// Bundles the game to dist/ so index.html runs from any static server and from file://.
import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const fontPackage = 'node_modules/@fontsource-variable/grandstander/';

await mkdir(`${root}dist/fonts`, { recursive: true });
await copyFile(`${root}${fontPackage}files/grandstander-latin-wght-normal.woff2`, `${root}dist/fonts/grandstander.woff2`);
// The font's licence has to be shipped next to it.
await copyFile(`${root}${fontPackage}LICENSE`, `${root}dist/fonts/LICENSE.txt`);

await build({
  absWorkingDir: root,
  entryPoints: { game: 'src/main.js' },
  outdir: 'dist',
  bundle: true,
  format: 'iife',
  target: ['es2022', 'safari16'],
  minify: true,
  logLevel: 'info',
});

await build({
  absWorkingDir: root,
  entryPoints: { game: 'css/main.css' },
  outdir: 'dist',
  bundle: true,
  minify: true,
  target: ['chrome110', 'safari16', 'firefox110'],
  // Kept as written: both css/ and dist/ sit one level below the root, so the paths stay valid.
  external: ['./fonts/*', '../assets/*'],
  logLevel: 'info',
});
