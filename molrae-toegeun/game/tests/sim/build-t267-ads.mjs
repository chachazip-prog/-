import { build } from 'esbuild';
import { readdirSync } from 'node:fs';
const files = readdirSync('data').filter((f) => f.endsWith('.json'));
const glob = { name: 'glob', setup(b) { b.onLoad({ filter: /src[\\/]data[\\/]loader\.ts$/ }, async (a) => {
  const fs = await import('node:fs'); let s = fs.readFileSync(a.path, 'utf8');
  const imp = files.map((f, i) => `import d${i} from '../../data/${f}';`).join('\n');
  s = imp + '\n' + s.replace(/const modules = import\.meta\.glob[^\n]*/, `const modules = {${files.map((f, i) => `'../../data/${f}': d${i}`).join(',')}} as any;`);
  return { contents: s, loader: 'ts', resolveDir: 'src/data' }; }); } };
await build({ entryPoints: ['tests/sim/t267-ads.ts'], bundle: true, platform: 'node', format: 'esm', outfile: 'tests/.out/t267/ads.mjs', plugins: [glob], logLevel: 'warning', define: { 'import.meta.env': '{"DEV":false,"PROD":true}' } });
