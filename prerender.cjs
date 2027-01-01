// Puts a plain copy of the finished page into every page that build.py made, for search engines and link previews that don't run scripts.
// The live page takes its place as soon as it starts. Needs Playwright: PLAYWRIGHT=/path/to/playwright node prerender.cjs
const fs = require('fs'), http = require('http'), path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
(async () => {
  const server = http.createServer((q, r) => {
    const f = path.join(__dirname, path.basename(q.url.split('?')[0]) || 'index.html');
    fs.readFile(f, (e, d) => { r.statusCode = e ? 404 : 200; r.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : 'text/html'); r.end(d); });
  }).listen(0, '127.0.0.1');
  await new Promise((ok) => server.on('listening', ok));
  const browser = await chromium.launch();
  await Promise.all(fs.readdirSync(__dirname).filter((f) => f.endsWith('.html') && fs.readFileSync(path.join(__dirname, f), 'utf8').includes('data-page=')).map(async (file) => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto('http://127.0.0.1:' + server.address().port + '/' + file);
  await page.waitForFunction(() => document.querySelectorAll('#dc-root h1').length === 1);
  await page.waitForTimeout(500);
  const copy = await page.evaluate(() => {
    const live = document.getElementById('dc-root'), root = live.cloneNode(true);
    // Where the design separates two pieces of text by layout alone, add a space, so readers that ignore styles don't run the words together.
    const texts = (r) => { const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT), l = []; while (w.nextNode()) l.push(w.currentNode); return l; };
    const block = (n) => { let e = n.parentElement; while (e !== live && getComputedStyle(e).display === 'inline') e = e.parentElement; return e; };
    const seen = texts(live), copied = texts(root);
    for (let i = 1; i < seen.length; i++) {
      if (seen[i].parentElement.closest('.logo') || !/\S$/.test(seen[i - 1].data) || !/^\S/.test(seen[i].data) || block(seen[i - 1]) === block(seen[i])) continue;
      let e = copied[i];
      while (e.parentNode.firstChild === e && !e.parentNode.contains(copied[i - 1])) e = e.parentNode;
      e.parentNode.insertBefore(document.createTextNode(' '), e);
    }
    // Countdowns and counts go stale, so leave them to the live page.
    root.querySelectorAll('span').forEach((e) => { if (!e.children.length && /^in (about )?\d+ days?$/.test(e.textContent)) e.textContent = '\u00a0'; });
    const today = root.querySelector('#today');
    if (today) { today.textContent = '\u00a0'; today.removeAttribute('datetime'); }
    root.querySelectorAll('[data-dc-tpl]').forEach((e) => e.removeAttribute('data-dc-tpl'));
    root.querySelectorAll('[data-broken]').forEach((e) => { e.removeAttribute('data-broken'); e.removeAttribute('aria-disabled'); e.removeAttribute('aria-label'); });
    // Video players load only on the live page.
    root.querySelectorAll('iframe, #bee > *, .qalert').forEach((e) => e.remove());
    root.querySelectorAll('[data-old]').forEach((e) => e.removeAttribute('data-old'));
    root.querySelectorAll('.fav[id]').forEach((e) => e.removeAttribute('id'));
    return root.innerHTML;
  });
  if (copy.includes('{{')) throw new Error('The page did not finish loading.');
  const unfiled = (copy.match(/data-unfiled="([^"]+)"/) || [])[1];
  if (unfiled) throw new Error('These stories have no category yet. Add each name to CATS in the design file: ' + unfiled);
  const swap = "<script>new MutationObserver(function(m,o){if(document.querySelector('#dc-root h1')){document.getElementById('plain').remove();o.disconnect()}}).observe(document.body,{childList:true,subtree:true})</script>";
  const html = fs.readFileSync(file, 'utf8');
  if (html.split('<body>\n').length !== 2) throw new Error('Unexpected page layout.');
  fs.writeFileSync(file, html.replace('<body>\n', () => '<body>\n<div id="plain">' + copy + '</div>\n' + swap + '\n'));
  console.log(file + ': added a plain copy, ' + copy.length + ' characters');
  }));
  // Each script's address carries a short code made from its contents, so browsers fetch the new one right after a publish and never mix it with an old page.
  const code = (f) => require('crypto').createHash('sha256').update(fs.readFileSync(path.join(__dirname, f))).digest('hex').slice(0, 8);
  for (const file of fs.readdirSync(__dirname).filter((f) => f.endsWith('.html'))) {
    const page = fs.readFileSync(path.join(__dirname, file), 'utf8');
    const stamped = page.replace(/(<script [^>]*src="\.\/)([\w-]+\.js)(?:\?v=\w+)?"/g, (m, a, f) => a + f + '?v=' + code(f) + '"');
    if (stamped !== page) fs.writeFileSync(path.join(__dirname, file), stamped);
  }
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
