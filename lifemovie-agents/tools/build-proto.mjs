import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
const slim = { name: 'slim', setup(b) { b.onResolve({ filter: /js\/catalog\.js$/ }, () => ({ path: '' + new URL('../catalog-slim.js', import.meta.url).pathname + '' })); } };
const raw = { name: 'raw', setup(b) {
  b.onResolve({ filter: /\?raw$/ }, (a) => ({ path: new URL(a.path.replace(/\?raw$/, ''), 'file://' + a.resolveDir + '/').pathname, namespace: 'raw' }));
  b.onLoad({ filter: /.*/, namespace: 'raw' }, (a) => ({ contents: readFileSync(a.path, 'utf8'), loader: 'text' }));
} };
await build({ entryPoints: [process.argv[2]], bundle: true, format: 'esm', platform: 'neutral', outfile: process.argv[3], loader: { '.html': 'text' }, plugins: [slim, raw], charset: 'utf8', minify: true, legalComments: 'none', logLevel: 'warning', mainFields: ['module', 'main'] });
