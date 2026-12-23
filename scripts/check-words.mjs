import fs from 'node:fs';
import path from 'node:path';

const TERMS = /\b(emotion(?:s|al)?|mood(?:s)?|feeling(?:s)?|sentiment(?:s)?)\b/gi;

const NEGATION_ALLOWLIST = [
  /no\s+emotion\s+(?:or\s+identity\s+)?inference/i,
  /no\s+emotion\s+labels/i,
  /does\s+not\s+infer\s+emotion/i,
  /doesn['’]t\s+infer\s+emotion/i,
  /without\s+inferring\s+emotion/i,
  /not\s+(?:an?\s+)?(?:clinical\s+or\s+)?emotion\s+(?:assessment|inference|recognition|detection)/i,
  /does\s+tsutaeai\s+infer\s+emotions\?/i,
  /never\s+infers?\s+(?:internal\s+)?(?:feelings|emotions|mood)/i,
  /no\s+(?:emotion|mood|feelings|sentiment)\s+(?:inference|labels|scoring|tracking)/i,
  /not\s+emotion(?:s)?\s+or\s+identity/i,
  /never\s+emotion\s+inference/i,
  /without\s+emotion\s+inference\s+claims/i
];

function collectFiles() {
  const files = [];
  if (fs.existsSync('public')) {
    for (const entry of fs.readdirSync('public', { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.html')) {
        files.push(path.join('public', entry.name));
      }
    }
  }
  const walk = dir => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) files.push(full);
    }
  };
  walk('src');
  return files;
}

let hitCount = 0;
for (const file of collectFiles()) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, idx) => {
    const matches = line.match(TERMS);
    if (!matches) return;
    const isAllowlisted = NEGATION_ALLOWLIST.some(rx => rx.test(line));
    if (!isAllowlisted) {
      hitCount++;
      console.log(`${file.replace(/\\/g, '/')}:${idx + 1}: ${line.trim()}`);
    }
  });
}

console.log(`Total non-allowlisted hits: ${hitCount}`);
if (hitCount > 0) process.exitCode = 1;
