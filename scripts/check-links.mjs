import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve('dist');
const base = '/dj-insight-website/';
if (!fs.existsSync(dist)) {
  console.error('dist/ not found. Run npm run build first.');
  process.exit(1);
}

const htmlFiles = [];
const walk = dir => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile() && entry.name.endsWith('.html')) htmlFiles.push(full);
  }
};
walk(dist);

const failures = [];
const isInternal = value => value && !/^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(value);
for (const file of htmlFiles) {
  const html = fs.readFileSync(file, 'utf8');
  const attrs = [...html.matchAll(/\b(?:href|src|poster)=["']([^"']+)["']/gi), ...html.matchAll(/\bfetch\(["']([^"']+)["']/gi)];
  for (const match of attrs) {
    let value = match[1].trim();
    if (!isInternal(value) || value.startsWith('#')) continue;
    if (value.startsWith(base)) value = value.slice(base.length);
    else if (value.startsWith('/')) {
      failures.push(`${path.relative(dist, file)}: root-relative internal path ${value}`);
      continue;
    }
    const clean = value.split(/[?#]/)[0];
    if (!clean) continue;
    const resolved = path.resolve(path.dirname(file), clean);
    if (!resolved.startsWith(dist + path.sep) && resolved !== dist) {
      failures.push(`${path.relative(dist, file)}: ${value} escapes dist`);
      continue;
    }
    if (!fs.existsSync(resolved)) failures.push(`${path.relative(dist, file)}: missing ${value}`);
  }
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(`Link check passed for ${htmlFiles.length} HTML files.`);
