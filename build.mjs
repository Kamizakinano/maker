import { build } from 'esbuild'; import fs from 'node:fs';
const r = await build({ entryPoints: ['src/app.ts'], bundle: true, minify: !process.argv.includes('--dev'), format: 'iife', target: 'es2022', write: false, legalComments: 'none' });
const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script'), css = fs.readFileSync('src/style.css', 'utf8');
fs.writeFileSync('maker.html', fs.readFileSync('src/index.html', 'utf8').replace('/*CSS*/', () => css).replace('/*JS*/', () => js));
console.log('maker.html', (fs.statSync('maker.html').size / 1024).toFixed(0), 'KB');
