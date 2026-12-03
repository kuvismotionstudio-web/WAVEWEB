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

  document.getElementById('year').textContent = new Date().getFullYear();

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

      const exe = (latest.assets || []).find(isExe);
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
    if (!list.length) return;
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
  $('.nav-cta')?.addEventListener('click', e => {
    e.preventDefault();
    $('#pobierz').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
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
  const sections = links.map(a => $(a.getAttribute('href'))).filter(Boolean);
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
