// Tests every outside link in the pages and saves the broken ones to broken-links.json.
// A page that says "not found" counts as broken right away. A site that is down counts after two days in a row.
// Sites that refuse automated visits (403, 429 and so on) are left alone, because the link usually works for people.
import { readFile, readdir, writeFile } from 'node:fs/promises';

const SKIP = /^https?:\/\/(fonts\.|www\.w3\.org|schema\.org|horsegirly\.com|quarterish\.com|www\.youtube-nocookie\.com|i\.ytimg\.com\/vi\/$)/;
const FILE = 'broken-links.json';
const html = (await Promise.all((await readdir('.')).filter((f) => f.endsWith('.html')).map((f) => readFile(f, 'utf8')))).join('\n');
const urls = [...new Set([...html.matchAll(/https?:\/\/[^\s"'<>\\`)]+/g)].map((m) => m[0].replace(/&quot;.*$/, '').replace(/&amp;/g, '&')))].filter((u) => !SKIP.test(u));

const old = await readFile(FILE, 'utf8').then(JSON.parse).catch(() => ({}));
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// YouTube shows a normal page for removed videos, so ask its public video lookup instead.
const target = (u) => /youtube\.com\/(watch|shorts)/.test(u) ? 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(u) : u;

const visit = async (u) => {
  try {
    const r = await fetch(target(u), { redirect: 'follow', signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; link-check)' } });
    await r.body?.cancel();
    if (r.status === 404 || r.status === 410 || (target(u) !== u && r.status === 400)) return 'gone';
    return r.status >= 500 ? 'down' : 'ok';
  } catch { return 'down'; }
};

const broken = [], down = {};
for (const u of urls) {
  let state = await visit(u);
  if (state !== 'ok') { await wait(Number(process.env.RETRY_MS ?? 5000)); state = await visit(u); }
  if (state === 'down') down[u] = (old.down?.[u] || 0) + 1;
  if (state === 'gone' || down[u] >= 2) broken.push(u);
  console.log(state.padEnd(5), u);
}

// If nearly everything looks down, the problem is this computer's connection, not the links.
if (Object.keys(down).length > urls.length / 2) {
  console.error('Most links failed at once. Keeping the old list.');
  process.exit(1);
}
await writeFile(FILE, JSON.stringify({ broken, down: Object.fromEntries(Object.entries(down).map(([u, n]) => [u, Math.min(n, 2)])) }, null, 2) + '\n');
console.log(urls.length + ' links checked, ' + broken.length + ' broken');
