// Swaps broken outside links for a short note. The daily check keeps the list in broken-links.json.
(function () {
  var NOTE = "We're fixing this link. Stay tuned!";
  var css = document.createElement('style');
  css.textContent = 'a[data-broken]{font-size:0 !important;text-decoration:none !important;cursor:default}' +
    'a[data-broken]::after{content:"' + NOTE + '";font-size:14px;font-style:italic;font-weight:400;color:#6B645A}';
  document.head.appendChild(css);
  fetch('broken-links.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (data) {
    var broken = new Set(data.broken || []);
    if (!broken.size) return;
    var mark = function () {
      document.querySelectorAll('a[href^="http"]').forEach(function (a) {
        var bad = broken.has(a.getAttribute('href'));
        if (bad === a.hasAttribute('data-broken')) return;
        if (bad) { a.setAttribute('data-broken', ''); a.setAttribute('aria-disabled', 'true'); a.setAttribute('aria-label', NOTE); }
        else { a.removeAttribute('data-broken'); a.removeAttribute('aria-disabled'); a.removeAttribute('aria-label'); }
      });
    };
    mark();
    // The page redraws its lists when someone sorts or opens them.
    new MutationObserver(mark).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
    document.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('a[data-broken]')) e.preventDefault();
    }, true);
  }).catch(function () { /* No list, so every link stays as it is. */ });
})();

// "What's an aggregator?" on Quarterish: a tap elsewhere, a tap on its link, or Escape closes it.
(function () {
  var shut = function (keep) { document.querySelectorAll('details.qwhat[open], details.addcal[open]').forEach(function (d) { if (d !== keep) d.open = false; }); };
  document.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('details.qwhat a, details.addcal a'); shut(a ? null : e.target.closest && e.target.closest('details.qwhat, details.addcal')); });
  document.addEventListener('keydown', function (e) { if (e.key !== 'Escape') return; var d = document.querySelector('details.qwhat[open], details.addcal[open]'); if (d) { shut(); d.querySelector('summary').focus(); } });
})();
