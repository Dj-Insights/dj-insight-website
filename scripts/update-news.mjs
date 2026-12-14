import { writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const QUERIES = [
  '"DJ Insight" TsutaeAI',
  '"DJ Insight" startup',
  '"DJ Insight" Japan',
  'TsutaeAI',
  'site:prtimes.jp "DJ Insight"',
];

const OWNED_DOMAINS = [
  'dj-insight.jp',
  'dj-insights.github.io',
  'github.com/dj-insights',
];

const decodeXml = value => value
  .replace(/&nbsp;/g, ' ')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'")
  .replace(/&amp;/g, '&')
  .replace(/\u00c2/g, '')
  .replace(/\u00a5/g, '¥');

const stripHtml = value => decodeXml(value)
  .replace(/<[^>]*>/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const getTag = (item, tag) => {
  const match = item.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'));
  return match ? decodeXml(match[1].trim()) : '';
};

const getSource = item => {
  const match = item.match(/<source\s+url="([^"]*)"[^>]*>([\s\S]*?)<\/source>/i);
  return match ? { url: match[1], name: decodeXml(match[2].trim()) } : { url: '', name: 'News source' };
};

const isOwned = url => {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();
    if (host === 'github.com' && path.startsWith('/dj-insights')) return true;
    return OWNED_DOMAINS.some(domain => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return true;
  }
};

const isRelevant = item => {
  const text = `${item.title} ${item.summary}`.toLowerCase();
  return text.includes('dj insight') || text.includes('tsutaeai');
};

async function fetchQuery(query) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
  const curl = process.platform === 'win32' ? 'curl.exe' : 'curl';
  const execFileAsync = promisify(execFile);
  const { stdout } = await execFileAsync(curl, [
    '-fL',
    '-s',
    '--max-time', '30',
    '-A', 'DJ-Insight-NewsCollector/1.0',
    url,
  ], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
  return stdout;
}

function parseFeed(xml) {
  const items = [];
  const itemPattern = /<item>([\s\S]*?)<\/item>/gi;
  let match;
  while ((match = itemPattern.exec(xml))) {
    const itemXml = match[1];
    const source = getSource(itemXml);
    const title = stripHtml(getTag(itemXml, 'title'))
      .replace(new RegExp(`\\s+-\\s+${source.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i'), '');
    const url = getTag(itemXml, 'link');
    const summary = stripHtml(getTag(itemXml, 'description'));
    const publishedAt = getTag(itemXml, 'pubDate');
    const item = {
      title,
      url,
      summary,
      publishedAt,
      source: source.name,
      sourceUrl: source.url,
    };
    if (url && isRelevant(item) && !isOwned(url) && !isOwned(source.url)) items.push(item);
  }
  return items;
}

const all = [];
for (const query of QUERIES) {
  try {
    const xml = await fetchQuery(query);
    all.push(...parseFeed(xml));
  } catch (error) {
    console.error(`News query failed (${query}):`, error.message);
  }
}

const seen = new Set();
const items = all
  .filter(item => {
    const key = `${item.title.toLowerCase()}|${item.source.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  })
  .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
  .slice(0, 12);

const feed = {
  updatedAt: new Date().toISOString(),
  items,
};

await writeFile('news.json', `${JSON.stringify(feed, null, 2)}\n`, 'utf8');
console.log(`Wrote ${items.length} external DJ Insight news items.`);
