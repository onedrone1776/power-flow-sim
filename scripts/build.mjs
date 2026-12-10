// Bundle the ES modules into one self-contained HTML file that works offline.
// No dependencies: modules are concatenated in dependency order with their
// import lines and export keywords removed, then wrapped in one scope.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const ORDER = ['src/solver.js', 'src/cases/stagg5.js', 'src/analysis.js', 'src/ui/app.js'];
const OUT = 'dist/power-flow-simulator.html';

const strip = src => src
  .replace(/^import\s[^;]+;\s*$/gm, '')
  .replace(/^export\s+(?=(const|let|function|class)\b)/gm, '');

const code = ORDER.map(f => `// ---- ${f} ----\n${strip(readFileSync(f, 'utf8'))}`).join('\n');
if (/^\s*(import|export)\s/m.test(code)) throw new Error('Unhandled import/export left in bundle');

const html = readFileSync('src/ui/index.html', 'utf8');
const tag = '<script type="module" src="./app.js"></script>';
if (!html.includes(tag)) throw new Error('Module script tag not found in src/ui/index.html');

mkdirSync('dist', { recursive: true });
writeFileSync(OUT, html.replace(tag, () => `<script>\n(() => {\n${code}\n})();\n</script>`));
console.log(`Built ${OUT} (${(readFileSync(OUT).length / 1024).toFixed(1)} KB)`);
