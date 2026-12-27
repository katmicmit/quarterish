# Quarterish

The website at quarterish.com, a quarter horse news page. Its sister site, the HorseGirly fantasy league, is at horsegirly.com.

- `index.html` is the whole site. It is built from the same design file as horsegirly.com: in the horsegirly repository run `python3 build.py path/to/ArrivalsBoard.dc.html ../quarterish`, then `node prerender.cjs` here. Change the design, not this file.
- `support.js` runs the page. `links.js` shows "We're fixing this link. Stay tuned!" in place of a broken link.
- `check-links.mjs` tests every outside link each morning and lists broken ones in `broken-links.json`.
- `robots.txt`, `sitemap.xml`, the icons and `preview-quarterish.png` are for search engines, browser tabs and shared links.
- `.github/workflows/site.yml` runs the link check and publishes the site.
