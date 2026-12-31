// Asks two security services whether any site we link to is known to be dangerous (malware or phishing).
// Both are free and need no key: Quad9, and Cloudflare's malware-blocking resolver. They only see the site's name, such as aqha.com.
// A service counts only if it passes a test first: it must flag its own test site and clear a normal one.
// So a check that failed or never ran is reported as "not checked", never as safe.
// By hand: node safety.mjs aqha.com nrha.com
import http2 from 'node:http2';
import { fileURLToPath } from 'node:url';

const PLAIN = 'https://cloudflare-dns.com/dns-query';
export const SERVICES = {
  Quad9: { url: 'https://dns.quad9.net/dns-query', test: 'isitblocked.org' },
  Cloudflare: { url: 'https://security.cloudflare-dns.com/dns-query', test: 'malware.testcategory.com' }
};

// Quad9 answers only over HTTP/2, which fetch does not use.
const post = (url, body) => new Promise((done, fail) => {
  const u = new URL(url), c = http2.connect(u.origin), stop = (e) => { c.destroy(); fail(e); };
  c.setTimeout(10000, () => stop(new Error('timeout')));
  c.on('error', stop);
  const s = c.request({ ':method': 'POST', ':path': u.pathname, 'content-type': 'application/dns-message', accept: 'application/dns-message' }), got = [];
  let code = 0;
  s.on('response', (h) => { code = h[':status']; });
  s.on('data', (d) => got.push(d));
  s.on('error', stop);
  s.on('end', () => { c.close(); if (code === 200) done(Buffer.concat(got)); else fail(new Error('HTTP ' + code)); });
  s.end(body);
});

// A DNS question for a site's address, and the parts of the answer we need.
const ask = async (url, host) => {
  const q = Buffer.concat([Buffer.from([0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0]), ...host.split('.').map((l) => Buffer.concat([Buffer.from([l.length]), Buffer.from(l)])), Buffer.from([0, 0, 1, 0, 1])]);
  const b = await post(url, q), ips = [];
  if (b.length < 12) throw new Error('short answer');
  const skip = (i) => { while (b[i]) { if (b[i] >= 192) return i + 2; i += b[i] + 1; } return i + 1; };
  let i = skip(12) + 4;
  for (let n = b.readUInt16BE(6); n > 0; n--) { i = skip(i); const type = b.readUInt16BE(i), len = b.readUInt16BE(i + 8); if (type === 1) ips.push([...b.subarray(i + 10, i + 14)].join('.')); i += 10 + len; }
  return { code: b[3] & 15, ips, authority: b.readUInt16BE(8) };
};

// 'ok', 'flagged' or 'unknown'
const verdict = async (name, host) => {
  for (let go = 0; go < 2; go++) {
    try {
      const a = await ask(SERVICES[name].url, host);
      if (a.ips.includes('0.0.0.0')) return 'flagged';
      if (a.code === 0 && a.ips.length) return 'ok';
      // Quad9 answers "no such site", with no authority named, for a site it blocks. The plain service says if the site is real.
      if (name === 'Quad9' && a.code === 3 && a.authority === 0) return host === SERVICES.Quad9.test || (await ask(PLAIN, host)).ips.length ? 'flagged' : 'unknown';
    } catch { /* try once more */ }
    await new Promise((done) => setTimeout(done, 1000));
  }
  return 'unknown';
};

export const checkHosts = async (list) => {
  const hosts = [...new Set(list.map((h) => h.toLowerCase()))].filter((h) => /^[a-z0-9.-]+\.[a-z0-9-]+$/.test(h));
  const flagged = {}, seen = {}, services = {};
  for (const name of Object.keys(SERVICES)) {
    services[name] = await verdict(name, SERVICES[name].test) === 'flagged' && await verdict(name, 'example.com') === 'ok' ? 'working' : 'not working';
    if (services[name] !== 'working') continue;
    const said = {};
    for (const h of hosts) said[h] = await verdict(name, h);
    const bad = hosts.filter((h) => said[h] === 'flagged');
    // If a service flags a large share of well-known sites, the fault is the service's.
    if (bad.length > 3 && bad.length > hosts.length / 4) { services[name] = 'not working'; continue; }
    for (const h of hosts) { if (said[h] !== 'unknown') (seen[h] ||= []).push(name); if (said[h] === 'flagged') (flagged[h] ||= []).push(name); }
  }
  return { services, flagged, seen, notChecked: hosts.filter((h) => !seen[h]), hosts };
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = await checkHosts(process.argv.slice(2).flatMap((a) => a.split(/[\s,]+/)).filter(Boolean).map((a) => a.replace(/^https?:\/\//, '').split('/')[0]));
  console.log('Services: ' + Object.entries(r.services).map(([n, s]) => n + ' ' + s).join(', '));
  for (const h of r.hosts) console.log((r.flagged[h] ? 'FLAGGED by ' + r.flagged[h].join(' and ') : r.seen[h] ? 'not flagged by ' + r.seen[h].join(' or ') : 'NOT CHECKED').padEnd(38), h);
}
