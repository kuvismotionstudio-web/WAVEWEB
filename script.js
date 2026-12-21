// WAVEWEB download site: download link from the latest GitHub release,
// scroll reveals, product-shot tilt, cursor light, star field, theme picker.
(() => {
  const REPO = 'kuvismotionstudio-web/WAVEWEB';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  // Texts the script writes itself; the rest of the page is plain HTML per language.
  const EN = document.documentElement.lang === 'en';
  const LOCALE = EN ? 'en-US' : 'pl-PL';
  const L = EN ? {
    version: v => 'Version ' + v,
    downloads: n => n.toLocaleString(LOCALE) + (n === 1 ? ' download' : ' downloads'),
    more: n => n + ' more ' + (n === 1 ? 'change' : 'changes') + ' and details →',
    details: 'Release details →',
    latest: 'Latest',
  } : {
    version: v => 'Wersja ' + v,
    downloads: n => n.toLocaleString(LOCALE) + ' ' + plural(n, 'pobranie', 'pobrania', 'pobrań'),
    more: n => 'Jeszcze ' + n + ' ' + plural(n, 'zmiana', 'zmiany', 'zmian') + ' i szczegóły →',
    details: 'Szczegóły wydania →',
    latest: 'Najnowsza',
  };

  const yearEl = document.getElementById('year');
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  // ---------- Releases: installer link, version, size, changelog, downloads ----------
  // One request feeds everything. Without it the page keeps the links to the
  // releases page that are already in the HTML, and the changelog stays hidden.
  fetch('https://api.github.com/repos/' + REPO + '/releases?per_page=100', { headers: { Accept: 'application/vnd.github+json' } })
    .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
    .then(all => {
      const releases = all.filter(r => !r.draft && !r.prerelease);
      const isExe = a => /\.exe$/i.test(a.name);
      const latest = releases[0];
      if (!latest) return;

      // the installer with its own window when the release has one (2.4.0 and later),
      // otherwise the regular one, which is also the file automatic updates use
      const exes = (latest.assets || []).filter(isExe);
      const exe = exes.find(a => /-Installer-/i.test(a.name)) || exes[0];
      const version = String(latest.tag_name || '').replace(/^v/, '');
      if (exe) $$('[data-download]').forEach(a => { a.href = exe.browser_download_url; });
      if (version) {
        $$('[data-version]').forEach(el => { el.textContent = L.version(version); });
        $$('[data-version-short]').forEach(el => { el.textContent = version; });
      }
      if (exe?.size) {
        const mb = Math.round(exe.size / 1024 / 1024);
        $$('[data-size]').forEach(el => { el.textContent = mb + ' MB'; });
      }

      // installer downloads across every release (each asset counted once)
      const seen = new Set();
      let downloads = 0;
      releases.forEach(r => (r.assets || []).filter(isExe).forEach(a => {
        if (seen.has(a.id)) return;
        seen.add(a.id);
        downloads += a.download_count || 0;
      }));
      if (downloads > 0) {
        const label = L.downloads(downloads);
        $$('[data-downloads]').forEach(el => { el.textContent = label; });
        $$('.dl-count').forEach(el => { el.hidden = false; });
      }

      renderChangelog(releases.filter(r => (r.body || '').trim()).slice(0, 3), latest);
    })
    .catch(() => {});

  function plural(n, one, few, many) {
    if (n === 1) return one;
    const d = n % 10, h = n % 100;
    return d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
  }

  function renderChangelog(list, latest) {
    if (!list.length || !$('#releases')) return;
    const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const inline = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\x60(.+?)\x60/g, '<code>$1</code>');
    const MAX = 4;
    $('#releases').innerHTML = list.map((r, i) => {
      const lines = r.body.replace(/\r/g, '').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
      const bullets = lines.filter(l => /^[-*] /.test(l)).map(l => l.slice(2));
      const paras = lines.filter(l => !/^[-*] /.test(l));
      const body = bullets.length
        ? '<ul>' + bullets.slice(0, MAX).map(b => '<li>' + inline(b) + '</li>').join('') + '</ul>'
        : paras.slice(0, 2).map(p => '<p>' + inline(p) + '</p>').join('');
      const more = bullets.length > MAX ? L.more(bullets.length - MAX) : L.details;
      const date = new Date(r.published_at).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' });
      const isLatest = r.id === latest.id;
      return '<article class="rel reveal' + (isLatest ? ' latest' : '') + '" data-delay="' + i + '">' +
        '<div class="rel-head"><span class="rel-ver">' + esc(r.tag_name) + '</span>' +
        (isLatest ? '<span class="rel-tag">' + L.latest + '</span>' : '') +
        '<time datetime="' + esc(r.published_at) + '">' + date + '</time></div>' +
        body +
        '<a class="rel-link" href="' + esc(r.html_url) + '" target="_blank" rel="noopener">' + more + '</a>' +
        '</article>';
    }).join('');
    $('#nowosci').hidden = false;
    $$('.reveal', $('#nowosci')).forEach(revealObserve);
  }

  // Nav "Pobierz" scrolls to the download section; the big buttons download.
  // (Subpages have no download section: there the button downloads directly.)
  $('.nav-cta')?.addEventListener('click', e => {
    const target = $('#pobierz');
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  });

  // ---------- Nav state ----------
  const nav = $('#nav');
  const progress = $('.scroll-progress');
  const onScroll = () => {
    nav.classList.toggle('scrolled', scrollY > 24);
    const max = document.documentElement.scrollHeight - innerHeight;
    progress.style.setProperty('--p', max > 0 ? Math.min(1, scrollY / max).toFixed(4) : 0);
  };
  onScroll();
  addEventListener('scroll', onScroll, { passive: true });

  const links = $$('.nav-links a');
  // every section is watched, so a section without a link of its own clears the highlight
  const sections = links.some(a => /^#[\w-]+$/.test(a.getAttribute('href'))) ? $$('main section[id]') : [];
  const navObs = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (!en.isIntersecting) return;
      links.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + en.target.id));
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  sections.forEach(s => navObs.observe(s));

  // ---------- Reveal on scroll ----------
  const revObs = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (!en.isIntersecting) return;
      en.target.classList.add('in');
      revObs.unobserve(en.target);
    });
  }, { threshold: 0.14, rootMargin: '0px 0px -40px 0px' });
  function revealObserve(el) { if (!el.classList.contains('in')) revObs.observe(el); }
  // the hero is revealed below, on its own timing
  $$('.reveal').filter(el => !el.closest('.hero')).forEach(revealObserve);

  // ---------- Intro ----------
  // Plays from CSS; the hero starts its entrance as the intro fades out.
  const intro = document.documentElement.classList.contains('intro-on');
  if (intro) setTimeout(() => document.documentElement.classList.remove('intro-on'), 2100);
  // hero is visible at load: reveal it on the next frame so the transition runs
  setTimeout(() => requestAnimationFrame(() => $$('.hero .reveal').forEach(el => el.classList.add('in'))), intro ? 1450 : 0);

  // ---------- Counter ----------
  const countObs = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (!en.isIntersecting) return;
      countObs.unobserve(en.target);
      const end = +en.target.dataset.count;
      if (reduced) { en.target.textContent = end.toLocaleString(LOCALE); return; }
      const t0 = performance.now(), dur = 1800;
      const step = t => {
        const p = Math.min(1, (t - t0) / dur);
        en.target.textContent = Math.round(end * (1 - Math.pow(1 - p, 4))).toLocaleString(LOCALE);
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  });
  $$('[data-count]').forEach(el => countObs.observe(el));

  setupGallery();
  setupStepShots();
  setupFaqSearch();
  setupDockVideo();
  setupCatalogue();
  setupMarquee();

  if (reduced) {
    // no autoplaying video: show its poster frame
    const v = document.getElementById('hero-video');
    if (v) { v.removeAttribute('autoplay'); v.pause(); }
    setupThemes();
    return;
  }

  // ---------- Cursor light + card spotlights ----------
  const light = $('.cursor-light');
  let mx = -999, my = -999, lx = mx, ly = my;
  addEventListener('pointermove', e => { mx = e.clientX; my = e.clientY; }, { passive: true });
  const lightLoop = () => {
    lx += (mx - lx) * 0.12; ly += (my - ly) * 0.12;
    light.style.setProperty('--mx', lx + 'px');
    light.style.setProperty('--my', ly + 'px');
    requestAnimationFrame(lightLoop);
  };
  requestAnimationFrame(lightLoop);

  $$('.spot').forEach(card => {
    card.addEventListener('pointermove', e => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--cx', e.clientX - r.left + 'px');
      card.style.setProperty('--cy', e.clientY - r.top + 'px');
    });
  });

  // ---------- Magnetic buttons ----------
  if (matchMedia('(hover: hover)').matches) {
    $$('.btn-primary, .btn-ghost').forEach(btn => {
      btn.classList.add('magnetic');
      btn.addEventListener('pointermove', e => {
        const r = btn.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        btn.classList.add('pulling');
        btn.style.translate = (dx * 0.22).toFixed(1) + 'px ' + (dy * 0.36).toFixed(1) + 'px';
      });
      btn.addEventListener('pointerleave', () => {
        btn.classList.remove('pulling');
        btn.style.translate = '';
      });
    });
  }

  // ---------- Hero shot: flattens as you scroll, follows the mouse ----------
  const shot = $('#hero-shot');
  const stage = $('.shot-stage');
  let tiltX = 0, tiltY = 0, curY = 0, curX = 0;
  if (shot && stage) {
  stage.addEventListener('pointermove', e => {
    const r = stage.getBoundingClientRect();
    tiltY = ((e.clientX - r.left) / r.width - 0.5) * 6;
    tiltX = ((e.clientY - r.top) / r.height - 0.5) * -4;
    shot.style.setProperty('--sx', ((e.clientX - r.left) / r.width) * 100 + '%');
    shot.style.setProperty('--sy', ((e.clientY - r.top) / r.height) * 100 + '%');
  });
  stage.addEventListener('pointerleave', () => { tiltX = 0; tiltY = 0; });
  const shotLoop = () => {
    const r = stage.getBoundingClientRect();
    // 0 when the shot's top is low in the viewport, 1 once it reaches the upper third
    const p = Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight * 0.75)));
    curX += (tiltX - curX) * 0.08;
    curY += (tiltY - curY) * 0.08;
    shot.style.setProperty('--rx', (18 * (1 - p) + curX).toFixed(2) + 'deg');
    shot.style.setProperty('--ry', curY.toFixed(2) + 'deg');
    shot.style.setProperty('--s', (0.92 + 0.08 * p).toFixed(4));
    requestAnimationFrame(shotLoop);
  };
  requestAnimationFrame(shotLoop);
  }

  // ---------- Tilted screenshot frames ----------
  $$('.tilt').forEach(frame => {
    const media = frame.parentElement;
    media.addEventListener('pointermove', e => {
      const r = media.getBoundingClientRect();
      frame.style.setProperty('--ty', (((e.clientX - r.left) / r.width - 0.5) * 10).toFixed(2) + 'deg');
      frame.style.setProperty('--tx', (((e.clientY - r.top) / r.height - 0.5) * -8).toFixed(2) + 'deg');
    });
    media.addEventListener('pointerleave', () => {
      frame.style.removeProperty('--ty');
      frame.style.removeProperty('--tx');
    });
  });

  // ---------- Star field (like the browser's new tab) ----------
  const canvas = $('#stars');
  if (!canvas) { setupThemes(); return; }
  const ctx = canvas.getContext('2d');
  let stars = [], w = 0, h = 0, dpr = 1;
  const resize = () => {
    dpr = Math.min(2, devicePixelRatio || 1);
    w = canvas.width = innerWidth * dpr;
    h = canvas.height = innerHeight * dpr;
    const n = Math.round((innerWidth * innerHeight) / 9000);
    stars = Array.from({ length: n }, () => ({
      x: Math.random() * w, y: Math.random() * h,
      r: (Math.random() * 1.1 + 0.25) * dpr,
      a: Math.random() * Math.PI * 2, s: 0.004 + Math.random() * 0.012,
      d: 0.2 + Math.random() * 0.8, // depth for parallax
    }));
  };
  resize();
  addEventListener('resize', resize);
  const drawStars = () => {
    ctx.clearRect(0, 0, w, h);
    const sy = scrollY * dpr;
    for (const st of stars) {
      st.a += st.s;
      const y = ((st.y - sy * st.d * 0.25) % h + h) % h;
      ctx.globalAlpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(st.a));
      ctx.beginPath();
      ctx.arc(st.x, y, st.r, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
    }
    requestAnimationFrame(drawStars);
  };
  requestAnimationFrame(drawStars);

  setupThemes();

  // ---------- Gallery: tabs swap the big screenshot, a click opens it full size ----------
  function setupGallery() {
    const tabs = $$('.gal-tab');
    if (!tabs.length) return;
    const img = $('.gal-img'), cap = $('.gal-cap'), stageEl = $('#gal-stage');
    const box = $('.lightbox'), boxImg = box && $('img', box);
    let cur = 0, swapTimer = 0;
    const show = (i, focus) => {
      i = (i + tabs.length) % tabs.length;
      const tab = tabs[i];
      tabs.forEach((b, k) => {
        b.classList.toggle('active', k === i);
        b.setAttribute('aria-selected', k === i);
        b.tabIndex = k === i ? 0 : -1;
      });
      if (focus) tab.focus();
      stageEl.setAttribute('aria-labelledby', tab.id);
      cap.innerHTML = '';
      const b = document.createElement('b'); b.textContent = tab.textContent;
      const s = document.createElement('span'); s.textContent = tab.dataset.cap;
      cap.append(b, s);
      if (i === cur && img.getAttribute('src') === tab.dataset.img) return;
      cur = i;
      clearTimeout(swapTimer);
      img.classList.add('swap');
      swapTimer = setTimeout(() => {
        img.onload = () => img.classList.remove('swap');
        img.src = tab.dataset.img;
        img.alt = tab.dataset.alt;
        if (img.complete) img.classList.remove('swap');
      }, reduced ? 0 : 200);
    };
    tabs.forEach((b, i) => b.addEventListener('click', () => show(i)));
    // arrow keys move between tabs (ARIA tabs pattern)
    $('.gal-tabs').addEventListener('keydown', e => {
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); show(e.key === 'Home' ? 0 : tabs.length - 1, true); }
      else if (d) { e.preventDefault(); show(cur + d, true); }
    });
    $('.gal-prev').addEventListener('click', () => show(cur - 1));
    $('.gal-next').addEventListener('click', () => show(cur + 1));
    // swipe on touch screens
    let sx = null;
    stageEl.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
    stageEl.addEventListener('touchend', e => {
      if (sx === null) return;
      const dx = e.changedTouches[0].clientX - sx; sx = null;
      if (Math.abs(dx) > 50) show(cur + (dx < 0 ? 1 : -1));
    });
    // preload the rest once the gallery is near
    const pre = new IntersectionObserver(en => {
      if (!en[0].isIntersecting) return;
      pre.disconnect();
      tabs.forEach(b => { new Image().src = b.dataset.img; });
    }, { rootMargin: '400px' });
    pre.observe(stageEl);
    if (!box || !box.showModal) return;
    $('.gal-zoom').addEventListener('click', () => {
      boxImg.src = img.src; boxImg.alt = img.alt;
      box.showModal();
    });
    $('.lb-close', box).addEventListener('click', () => box.close());
    box.addEventListener('click', e => { if (e.target === box) box.close(); });
    box.addEventListener('keydown', e => {
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!d) return;
      show(cur + d);
      boxImg.src = tabs[cur].dataset.img; boxImg.alt = tabs[cur].dataset.alt;
    });
  }

  // ---------- Guide screenshots open full size ----------
  function setupStepShots() {
    const box = $('.lightbox'), shots = $$('.step-shot');
    if (!box || !box.showModal || !shots.length) return;
    const boxImg = $('img', box);
    shots.forEach(b => b.addEventListener('click', () => {
      const im = $('img', b);
      boxImg.src = im.currentSrc || im.src; boxImg.alt = im.alt;
      box.showModal();
    }));
    $('.lb-close', box).addEventListener('click', () => box.close());
    box.addEventListener('click', e => { if (e.target === box) box.close(); });
  }

  // ---------- FAQ search: filters questions as you type, marks the matches ----------
  function setupFaqSearch() {
    const input = $('#faq-q');
    if (!input) return;
    const items = $$('.faq details');
    const empty = $('.faq-empty');
    // same length as the input, so indexes in the folded text match the original
    const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').toLowerCase();
    const originals = items.map(d => d.innerHTML);
    const mark = (root, q) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      nodes.forEach(node => {
        const text = node.nodeValue.normalize('NFC');
        const f = fold(text);
        if (f.length !== text.length || !f.includes(q)) return;
        const frag = document.createDocumentFragment();
        let at = 0, i;
        while ((i = f.indexOf(q, at)) !== -1) {
          frag.append(text.slice(at, i));
          const m = document.createElement('mark'); m.textContent = text.slice(i, i + q.length);
          frag.append(m);
          at = i + q.length;
        }
        frag.append(text.slice(at));
        node.replaceWith(frag);
      });
    };
    let timer = 0;
    const run = () => {
      const q = fold(input.value.trim());
      let shown = 0;
      items.forEach((d, k) => {
        d.innerHTML = originals[k];
        if (!q) { d.hidden = false; return; }
        const hit = fold(d.textContent).includes(q);
        d.hidden = !hit;
        if (!hit) return;
        shown++;
        d.classList.add('in'); // never leave a match waiting for its scroll reveal
        d.open = q.length >= 3 && fold(d.querySelector('p')?.textContent || '').includes(q);
        mark(d, q);
      });
      if (empty) empty.hidden = !q || shown > 0;
    };
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 80); });
    input.addEventListener('keydown', e => { if (e.key === 'Escape' && input.value) { input.value = ''; run(); } });
  }

  // ---------- All features: search and category chips ----------
  function setupCatalogue() {
    const box = $('#cat');
    const input = $('#cat-q');
    if (!box || !input) return;
    const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').toLowerCase();
    const groupsBox = $('.cat-groups', box);
    const groups = $$('.cat-group', box).map(g => ({
      el: g,
      id: g.dataset.cat,
      items: $$('li', g).map(li => ({ el: li, html: li.innerHTML, text: fold(li.textContent) })),
    }));
    const chips = $$('.cat-chip', box);
    const count = $('.cat-count', box);
    const empty = $('.cat-empty', box);
    let cat = '';
    const mark = (root, q) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      nodes.forEach(node => {
        const text = node.nodeValue.normalize('NFC');
        const f = fold(text);
        if (f.length !== text.length || !f.includes(q)) return;
        const frag = document.createDocumentFragment();
        let at = 0, i;
        while ((i = f.indexOf(q, at)) !== -1) {
          frag.append(text.slice(at, i));
          const m = document.createElement('mark'); m.textContent = text.slice(i, i + q.length);
          frag.append(m);
          at = i + q.length;
        }
        frag.append(text.slice(at));
        node.replaceWith(frag);
      });
    };
    const run = () => {
      const q = fold(input.value.trim());
      let shown = 0;
      groups.forEach(g => {
        const inCat = !cat || g.id === cat;
        let n = 0;
        g.items.forEach(it => {
          it.el.innerHTML = it.html;
          const hit = inCat && (!q || it.text.includes(q));
          it.el.hidden = !hit;
          if (!hit) return;
          n++;
          if (q) mark(it.el, q);
        });
        g.el.hidden = n === 0;
        if (n) g.el.classList.add('in'); // never leave a match waiting for its scroll reveal
        shown += n;
      });
      count.textContent = shown;
      empty.hidden = shown > 0;
      groupsBox.classList.toggle('single', !!cat);
    };
    let timer = 0;
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 80); });
    input.addEventListener('keydown', e => { if (e.key === 'Escape' && input.value) { input.value = ''; run(); } });
    chips.forEach(chip => chip.addEventListener('click', () => {
      cat = chip.dataset.cat;
      chips.forEach(c => { c.classList.toggle('active', c === chip); c.setAttribute('aria-pressed', c === chip); });
      run();
    }));
  }

  // ---------- Marquee: each row is doubled so the loop has no seam; it rests while off screen ----------
  function setupMarquee() {
    const box = $('.marquee');
    if (!box) return;
    if (reduced) return; // one still row of names
    $$('.marquee-row', box).forEach(row => { row.innerHTML += row.innerHTML; });
    new IntersectionObserver(en => box.classList.toggle('off', !en[0].isIntersecting)).observe(box);
  }

  // ---------- Wave Dock video: plays only while on screen ----------
  function setupDockVideo() {
    const v = document.getElementById('dock-video');
    if (!v) return;
    if (reduced) { v.controls = true; return; }
    const obs = new IntersectionObserver(en => {
      if (en[0].isIntersecting) v.play().catch(() => { v.controls = true; });
      else v.pause();
    }, { threshold: 0.35 });
    obs.observe(v);
  }

  // ---------- Theme picker: recolours the page and swaps the screenshot ----------
  function setupThemes() {
    const img = $('#theme-img');
    const root = document.documentElement.style;
    $$('.swatch').forEach(sw => {
      new Image().src = sw.dataset.img; // preload
      sw.addEventListener('click', () => {
        if (sw.classList.contains('active')) return;
        $$('.swatch').forEach(s => { s.classList.toggle('active', s === sw); s.setAttribute('aria-checked', s === sw); });
        root.setProperty('--accent-rgb', sw.dataset.accent);
        root.setProperty('--accent2-rgb', sw.dataset.accent2);
        img.classList.add('swap');
        setTimeout(() => {
          img.onload = () => img.classList.remove('swap');
          img.src = sw.dataset.img;
        }, reduced ? 0 : 220);
      });
    });
  }
})();
