// Copy the static site into _site/ for GitHub Pages. No bundling is needed:
// the app is plain ES modules.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, process.argv[2] ?? '_site');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const item of ['index.html', 'css', 'src', 'assets', 'LICENSE']) {
  cpSync(join(root, item), join(out, item), { recursive: true });
}
writeFileSync(join(out, '.nojekyll'), '');
console.log(`Site written to ${out}`);
