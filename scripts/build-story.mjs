import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';
await mkdir('public/vendor', { recursive: true });
await build({ entryPoints: ['src/story-encoder.js'], outfile: 'public/vendor/story-encoder.js', bundle: true, format: 'esm', minify: true, target: 'es2022', legalComments: 'linked' });
await copyFile('node_modules/mediabunny/LICENSE', 'licenses/Mediabunny-MPL-2.0.txt');
