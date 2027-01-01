// Tests every outside link in the pages and saves the broken ones to broken-links.json.
// A page that says "not found" counts as broken right away. A site that is down counts after two days in a row.
// A site that a security service flags as dangerous is hidden the same day (see safety.mjs), and comes back once it is cleared.
// Sites that refuse automated visits (403, 429 and so on) are left alone, because the link usually works for people.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { checkHosts } from './safety.mjs';

const SKIP = /^https?:\/\/(fonts\.|www\.w3\.org|schema\.org|horsegirly\.com|quarterish\.com|www\.youtube-nocookie\.com|i\.ytimg\.com\/vi\/$)/;
const FILE = 'broken-links.json';
const html = (await Promise.all((await readdir('.')).filter((f) => f.endsWith('.html')).map((f) => readFile(f, 'utf8')))).join('\n');
const urls = [...new Set([...html.matchAll(/https?:\/\/[^\s"'<>\\`)]+/g)].map((m) => m[0].replace(/&quot;.*$/, '').replace(/&amp;/g, '&')))].filter((u) => !SKIP.test(u));

const old = await readFile(FILE, 'utf8').then(JSON.parse).catch(() => ({}));
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// YouTube shows a normal page for removed videos, so ask its public video lookup instead.
const target = (u) => /youtube\.com\/(watch|shorts)/.test(u) ? 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(u) : u;

// Where each link ends up, because a site can forward to another one.
const hostOf = (u) => { try { return new URL(u).hostname; } catch { return ''; } };
const ends = {};
const hostsOf = (u) => [...new Set([hostOf(u), ends[u]].filter(Boolean))];

const visit = async (u) => {
  try {
    const r = await fetch(target(u), { redirect: 'follow', signal: AbortSignal.timeout(40000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; link-check)' } });
    await r.body?.cancel();
    if (target(u) === u) ends[u] = hostOf(r.url);
    if (r.status === 404 || r.status === 410 || (target(u) !== u && r.status === 400)) return 'gone';
    return r.status >= 500 ? 'down' : 'ok';
  } catch { return 'down'; }
};

// A second check on the same day doesn't count as a second day.
const again = old.safety?.on === new Date().toISOString().slice(0, 10);
const broken = [], down = {};
for (const u of urls) {
  let state = await visit(u);
  if (state !== 'ok') { await wait(Number(process.env.RETRY_MS ?? 5000)); state = await visit(u); }
  if (state === 'down') down[u] = old.down?.[u] ? old.down[u] + (again ? 0 : 1) : 1;
  if (state === 'gone' || down[u] >= 2) broken.push(u);
  console.log(state.padEnd(5), u);
}

// If nearly everything looks down, the problem is this computer's connection, not the links, so the old list stays.
const offline = Object.keys(down).length > urls.length / 2;
if (offline) console.error('Most links failed at once. Keeping the old list of broken links.');
const list = offline ? { broken: (old.broken || []).filter((u) => urls.includes(u) && !old.unsafe?.includes(u)), down: old.down || {} } : { broken, down: Object.fromEntries(Object.entries(down).map(([u, n]) => [u, Math.min(n, 2)])) };

const safe = await checkHosts(urls.flatMap(hostsOf));
// A site flagged before stays hidden until every service that flagged it has looked again and cleared it.
for (const [h, by] of Object.entries(old.safety?.flagged || {})) for (const name of by) if (safe.hosts.includes(h) && !safe.seen[h]?.includes(name) && !safe.flagged[h]?.includes(name)) (safe.flagged[h] ||= []).push(name);
const unsafe = urls.filter((u) => hostsOf(u).some((h) => safe.flagged[h]));
for (const [h, by] of Object.entries(safe.flagged)) console.log('FLAGGED', h, 'by', by.join(' and '));
const insecure = urls.filter((u) => u.startsWith('http:'));

await writeFile(FILE, JSON.stringify({ broken: [...new Set([...list.broken, ...unsafe])], unsafe, down: list.down, safety: { on: new Date().toISOString().slice(0, 10), services: safe.services, sites: safe.hosts.length, flagged: safe.flagged, notChecked: safe.notChecked }, insecure }, null, 2) + '\n');
console.log(urls.length + ' links checked, ' + list.broken.length + ' broken, ' + unsafe.length + ' unsafe, ' + safe.notChecked.length + ' sites not checked for safety, ' + insecure.length + ' without https');
