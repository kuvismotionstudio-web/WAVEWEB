// ===== WAVEWEB — a single page in its own window =====
// Opened by dragging a tab out of the tab strip (or from the tab's menu). The
// window shows one page with back, forward, reload and its address; "Back to
// tabs" puts the page into the main window again.
(async function () {
  const $ = id => document.getElementById(id);
  const page = $('page');
  const init = await window.popout.init();
  if (!init) return;

  // look and words of the main window
  const root = document.documentElement;
  const look = init.look || {};
  [['--bg', look.bg], ['--bar', look.bar], ['--field', look.field], ['--text', look.text], ['--dim', look.dim], ['--accent', look.accent]]
    .forEach(([name, value]) => { if (value) root.style.setProperty(name, value); });
  root.classList.toggle('light', !!look.light);
  // the window of a site installed as an app: the page alone, no bar
  root.classList.toggle('app', !!init.app);
  const L = init.labels || {};
  $('back').title = L.back || 'Wstecz';
  $('forward').title = L.forward || 'Dalej';
  $('reload').title = L.reload || 'Odśwież';
  $('address').title = L.copy || 'Kopiuj adres';
  $('copied').textContent = L.copied || 'Skopiowano';
  $('return-text').textContent = L.ret || 'Wróć do kart';
  $('return').title = L.retTip || L.ret || '';

  let url = init.url, title = init.title || '', zoom = 1, visited = '';

  function showAddress(address) {
    let host = address, rest = '', scheme = '';
    try {
      const u = new URL(address);
      host = u.host;
      rest = u.pathname + u.search + u.hash;
      if (rest === '/') rest = '';
      scheme = u.protocol;
    } catch (_) {}
    $('host').textContent = host;
    $('rest').textContent = rest;
    $('lock').className = scheme === 'https:' ? 'secure' : scheme === 'http:' ? 'plain' : '';
  }
  function buttons() {
    try {
      $('back').disabled = !page.canGoBack();
      $('forward').disabled = !page.canGoForward();
    } catch (_) {}
  }
  function report() {
    document.title = title || url;
    window.popout.state({ url, title });
  }

  page.addEventListener('did-start-loading', () => { $('progress').hidden = false; });
  page.addEventListener('did-stop-loading', () => {
    $('progress').hidden = true;
    buttons();
    try { const got = page.getTitle(); if (got) title = got; } catch (_) {}
    report();
    // one history entry per page shown
    if (/^https?:/i.test(url) && url !== visited) { visited = url; window.popout.visit({ url, title }); }
  });
  const moved = e => {
    if (e.isMainFrame === false || !e.url) return;
    url = e.url;
    showAddress(url);
    buttons();
    report();
  };
  page.addEventListener('did-navigate', e => {
    $('favicon').hidden = true;
    title = '';
    moved(e);
    try { if (Math.abs(page.getZoomFactor() - zoom) > 0.005) page.setZoomFactor(zoom); } catch (_) {}
  });
  page.addEventListener('did-navigate-in-page', moved);
  page.addEventListener('page-title-updated', e => { title = e.title || ''; report(); });
  page.addEventListener('page-favicon-updated', e => {
    const icon = e.favicons && e.favicons[0];
    if (icon && /^(https?:|data:image\/)/i.test(icon)) { $('favicon').src = icon; $('favicon').hidden = false; }
  });
  $('favicon').addEventListener('error', () => { $('favicon').hidden = true; });
  // mouse back/forward buttons and Ctrl+wheel arrive from the page helper
  page.addEventListener('ipc-message', e => {
    if (e.channel === 'mouse-nav') {
      if (e.args[0] === 3 && page.canGoBack()) page.goBack();
      if (e.args[0] === 4 && page.canGoForward()) page.goForward();
    }
    if (e.channel === 'zoom') {
      zoom = Math.min(3, Math.max(0.25, zoom + (Number(e.args[0]) || 0)));
      page.setZoomFactor(zoom);
    }
  });

  $('back').addEventListener('click', () => { if (page.canGoBack()) page.goBack(); });
  $('forward').addEventListener('click', () => { if (page.canGoForward()) page.goForward(); });
  $('reload').addEventListener('click', () => page.reload());
  let copiedTimer = 0;
  $('address').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(url); } catch (_) { return; }
    $('copied').hidden = false;
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => { $('copied').hidden = true; }, 1400);
  });
  $('return').addEventListener('click', () => { report(); window.popout.back(); });

  showAddress(url);
  document.title = title || url;
  page.src = url;
})();
