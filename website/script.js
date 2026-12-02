// WAVEWEB download site: download link from the latest GitHub release,
// scroll reveals, product-shot tilt, cursor light, star field, theme picker.
(() => {
  const REPO = 'kuvismotionstudio-web/WAVEWEB';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  document.getElementById('year').textContent = new Date().getFullYear();

  // ---------- Latest release: direct installer link, version, size ----------
  // Falls back to the releases page (already in the HTML) when the API is unreachable.
  fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } })
    .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
    .then(rel => {
      const exe = (rel.assets || []).find(a => /\.exe$/i.test(a.name));
      const version = String(rel.tag_name || '').replace(/^v/, '');
      if (exe) $$('[data-download]').forEach(a => { a.href = exe.browser_download_url; });
      if (version) {
        $$('[data-version]').forEach(el => { el.textContent = `Wersja ${version}`; });
        $$('[data-version-short]').forEach(el => { el.textContent = version; });
      }
      if (exe?.size) {
        const mb = Math.round(exe.size / 1024 / 1024);
        $$('[data-size]').forEach(el => { el.textContent = `${mb} MB`; });
      }
    })
    .catch(() => {});

  // Nav "Pobierz" scrolls to the download section; the big buttons download.
  $('.nav-cta')?.addEventListener('click', e => {
    e.preventDefault();
    $('#pobierz').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  });

  // ---------- Nav state ----------
  const nav = $('#nav');
  const onScroll = () => nav.classList.toggle('scrolled', scrollY > 24);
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
  $$('.reveal').forEach(el => revObs.observe(el));
  // hero is visible at load: reveal it on the next frame so the transition runs
  requestAnimationFrame(() => $$('.hero .reveal').forEach(el => el.classList.add('in')));

  // ---------- Counter ----------
  const countObs = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (!en.isIntersecting) return;
      countObs.unobserve(en.target);
      const end = +en.target.dataset.count;
      if (reduced) { en.target.textContent = end.toLocaleString('pl-PL'); return; }
      const t0 = performance.now(), dur = 1800;
      const step = t => {
        const p = Math.min(1, (t - t0) / dur);
        en.target.textContent = Math.round(end * (1 - Math.pow(1 - p, 4))).toLocaleString('pl-PL');
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  });
  $$('[data-count]').forEach(el => countObs.observe(el));

  if (reduced) { setupThemes(); return; }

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
