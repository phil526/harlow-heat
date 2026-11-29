import * as esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
// every png/jpg is converted to WebP (cached) and inlined as a data URL
const webp = {
  name: 'webp', setup(b) {
    b.onLoad({ filter: /\.(png|jpg)$/ }, (a) => {
      // stage packs (assets/ext/): written next to the page as ext/NAME.webp and fetched when that stage starts,
      // so the page itself stays under the 16 MB artifact limit
      const ext = a.path.includes('/assets/ext/');
      const st = fs.statSync(a.path); fs.mkdirSync('.cache', { recursive: true });
      const q = a.path.includes('/bg/') || a.path.endsWith('.jpg') ? 65 : 80;
      const out = path.join('.cache', path.basename(a.path) + '.' + Math.round(st.mtimeMs) + '.q' + q + '.webp');
      if (!fs.existsSync(out)) execFileSync('python3', ['tools/towebp.py', a.path, out, String(q)]);
      if (ext) {
        const name = path.basename(a.path).replace(/\.(png|jpg)$/, '.webp');
        for (const d of ['dist/ext', 'ext']) { fs.mkdirSync(d, { recursive: true }); fs.copyFileSync(out, path.join(d, name)); }
        return { contents: 'export default "ext/' + name + '";', loader: 'js' };
      }
      return { contents: 'export default "data:image/webp;base64,' + fs.readFileSync(out).toString('base64') + '";', loader: 'js' };
    });
  },
};
const r = await esbuild.build({ entryPoints: ['src/main.ts'], bundle: true, minify: true, format: 'iife', write: false, plugins: [webp], target: 'es2020' });
const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const html = fs.readFileSync('index.template.html', 'utf8').replace('/*BUNDLE*/', () => js);
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/harlow-heat.html', html);
console.log('dist/harlow-heat.html', (html.length / 1024).toFixed(0) + ' KB');
// artifact copy: the host adds its own doctype/html/head/body skeleton
const art = html.replace(/<!doctype html>\s*/i, '').replace(/<html[^>]*>\s*/i, '').replace(/<\/?head>\s*/gi, '').replace(/<body[^>]*>\s*/i, '').replace(/<\/body>\s*<\/html>\s*$/i, '').replace(/<meta charset="utf-8">\s*/i, '').replace(/<meta name="viewport"[^>]*>\s*/i, '');
fs.writeFileSync('dist/harlow-heat-artifact.html', art);
// recorded audio (Higgsfield) sits next to the page in audio/
if (fs.existsSync('audio/out')) { fs.rmSync('dist/audio', { recursive: true, force: true }); fs.cpSync('audio/out', 'dist/audio', { recursive: true }); }
// GitHub Pages copy at the repo root: same page, reading the processed audio straight from audio/out/
fs.writeFileSync('index.html', html.replace('<script>', () => "<script>window.__AUDIO_BASE='audio/out/';</script>\n<script>"));
