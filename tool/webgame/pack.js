// Usage: pack.js OUT_DIR SW_TEMPLATE|- SRC=DEST...
// Copies files and folders into OUT_DIR, and adds an offline service worker if given a template.
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

// Bazel's sandbox is made of symlinks. This follows them, so the output has only real files.
function copy(src, dest) {
  if (statSync(src).isDirectory()) {
    for (const name of readdirSync(src)) copy(join(src, name), join(dest, name));
  } else {
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(src, dest);
  }
}

const [out, template, ...entries] = process.argv.slice(2);
const pairs = entries.map((e) => {
  const cut = e.lastIndexOf('=');
  return { src: e.slice(0, cut), dest: e.slice(cut + 1) };
}).sort((a, b) => (a.dest < b.dest ? -1 : 1));

mkdirSync(out, { recursive: true });
for (const { src, dest } of pairs) copy(src, join(out, dest));

if (template !== '-') {
  const text = readFileSync(template, 'utf8');
  const hash = createHash('sha256').update(text);
  for (const { src, dest } of pairs) hash.update(dest).update(readFileSync(src));
  writeFileSync(join(out, 'sw.js'), text
    .replace("'__VERSION__'", JSON.stringify(hash.digest('hex').slice(0, 12)))
    .replace("['__FILES__']", JSON.stringify(pairs.map((p) => './' + p.dest))));
}
