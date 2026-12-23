const baseArg = process.argv[2] || 'https://dj-insights.github.io/dj-insight-website/';
const baseUrl = baseArg.endsWith('/') ? baseArg : baseArg + '/';

const PAGES = [
  'index.html',
  'legacy.html',
  'case-studies.html',
  'demo.html',
  'partners.html',
  'product.html',
  'trust.html',
  'use-cases.html',
  'live-crowd-demo.html',
  'assets/tailwind.css'
];

const failures = [];

for (const page of PAGES) {
  const url = baseUrl + page;
  try {
    const res = await fetch(url);
    if (res.status !== 200) {
      failures.push(`${page}: HTTP ${res.status}`);
      console.log(`FAIL ${page}: HTTP ${res.status}`);
      continue;
    }
    const text = await res.text();
    console.log(`OK   ${page}: HTTP 200 (${text.length} bytes)`);

    if (page === 'live-crowd-demo.html') {
      const compliance = 'Aggregate non-verbal attention, engagement and vocal/interaction signals. No emotion or identity inference.';
      if (!text.includes(compliance)) failures.push('live-crowd-demo.html: missing compliance line');
      if (!text.includes('Simulated data')) failures.push('live-crowd-demo.html: missing "Simulated data" chip');
      if (/C07 pending/i.test(text)) failures.push('live-crowd-demo.html: still contains "C07 pending"');
    }
    if (page.endsWith('.html')) {
      if (/\bTBD\b/.test(text)) failures.push(`${page}: contains "TBD"`);
      if (/Placeholder UI/i.test(text)) failures.push(`${page}: contains "Placeholder UI"`);
    }
  } catch (err) {
    failures.push(`${page}: fetch error (${err.message})`);
    console.log(`FAIL ${page}: ${err.message}`);
  }
}

if (failures.length > 0) {
  console.error('\nLive-site check failures:');
  for (const f of failures) console.error(`- ${f}`);
  process.exitCode = 1;
} else {
  console.log('\nLive-site check passed.');
}
