'use strict';
// Landing page behaviour: icons, reveal animations, live numbers, live categories/FAQ/legal links, bot links, cookie notice, announcement popups.
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } } };
  const ss = { get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* ignore */ } } };
  const getJson = (u) => fetch(u, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));

  // ---- inline SVG icons (no emojis on the website) ----
  const P = (d) => `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC = {
    arrow: P('<path d="M5 12h14M13 6l6 6-6 6"/>'), bank: P('<path d="M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18"/>'),
    bell: P('<path d="M6 9a6 6 0 0112 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 004 0"/>'), bolt: P('<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'),
    bot: P('<rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M9 16h6"/>'), chat: P('<path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"/>'),
    check: P('<path d="M5 12l5 5 9-10"/>'), gift: P('<rect x="3" y="8" width="18" height="4"/><path d="M12 8v13M5 12v9h14v-9M8 8a2.5 2.5 0 110-5c3 0 4 5 4 5s1-5 4-5a2.5 2.5 0 110 5"/>'),
    lock: P('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>'), phone: P('<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>'),
    play: P('<path d="M8 5l11 7-11 7z"/>'), receipt: P('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>'), shield: P('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>'),
    spark: P('<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>'), upload: P('<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>'), user: P('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>'),
    users: P('<circle cx="9" cy="8" r="3.5"/><path d="M2 20c1-4 3.5-6 7-6s6 2 7 6M16 4.5a3.5 3.5 0 010 7M18 14c2 .7 3.5 2.5 4 6"/>'),
    wallet: P('<path d="M3 7a2 2 0 012-2h13v4M3 7v11a2 2 0 002 2h15V9H5a2 2 0 01-2-2z"/><circle cx="16.5" cy="14.5" r="1"/>'), x: P('<path d="M6 6l12 12M18 6L6 18"/>'),
  };
  $$('[data-ic]').forEach((el) => { el.innerHTML = IC[el.dataset.ic] || ''; });

  // ---- header, progress, burger ----
  const nav = $('#nav'); const prog = $('#progress');
  const onScroll = () => {
    const y = window.scrollY; const h = document.documentElement.scrollHeight - window.innerHeight;
    if (nav) nav.classList.toggle('scrolled', y > 24);
    if (prog) prog.style.width = h > 0 ? `${Math.min(100, (y / h) * 100)}%` : '0';
  };
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  const burger = $('#burger'); const links = $('#navlinks');
  if (burger && links) {
    burger.addEventListener('click', () => { const open = links.classList.toggle('open'); burger.setAttribute('aria-expanded', open ? 'true' : 'false'); });
    $$('a', links).forEach((a) => a.addEventListener('click', () => links.classList.remove('open')));
  }

  // ---- reveal on scroll ----
  const VARIANTS = ['fade-up', 'zoom-in', 'fade-left', 'blur-up', 'fade-right', 'zoom-up', 'rotate-up', 'fade-up']; let vi = 0;
  const reveal = (root = document) => {
    const els = $$('.reveal:not(.in)', root);
    if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
    const io = new IntersectionObserver((en) => en.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); if (e.target.dataset.anim !== 'none' && !e.target.classList.contains('state')) e.target.classList.add('a-' + (e.target.dataset.anim || VARIANTS[(vi++) % VARIANTS.length])); io.unobserve(e.target); } }), { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    els.forEach((e) => io.observe(e));
  };
  reveal();

  // ---- ambient animations from the library ----
  $$('.hero .btn:not(.ghost)').forEach((b) => b.classList.add('a-glow'));
  $$('.hero img, .hero .phone').forEach((i) => i.classList.add('a-float'));
  $$('.eyebrow').forEach((e) => e.classList.add('a-breathe'));
  $$('.blob').forEach((b, i) => b.classList.add(i % 2 ? 'a-drift' : 'a-float'));
  $$('.card3, .feat, .step').forEach((c) => c.classList.add('h-lift'));

  // ---- demo video plays only while visible ----
  const vid = $('#demovid');
  if (vid && 'IntersectionObserver' in window) new IntersectionObserver((en) => en.forEach((e) => { if (e.isIntersecting) vid.play().catch(() => {}); else vid.pause(); }), { threshold: 0.4 }).observe(vid);

  $$('video[data-auto]').forEach((v) => { if ('IntersectionObserver' in window) new IntersectionObserver((en) => en.forEach((e) => { if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }), { threshold: 0.4 }).observe(v); });
  // ---- video tabs ----
  $$('.vid-tabs button').forEach((b) => b.addEventListener('click', () => {
    if (!vid) return; $$('.vid-tabs button').forEach((x) => x.classList.toggle('on', x === b));
    const v = b.dataset.v; vid.poster = `/assets/${v}-poster.jpg`; vid.innerHTML = `<source src="/assets/${v}.webm" type="video/webm"><source src="/assets/${v}.mp4" type="video/mp4">`; vid.load(); vid.play().catch(() => {});
    const cap = $('#vidcap'); if (cap) cap.textContent = b.dataset.c || '';
  }));

  // ---- rotating word ----
  const rot = $('#rot');
  if (rot) {
    const words = (rot.dataset.words || 'listings,payouts,gift cards,referrals').split(',').map((s) => s.trim()).filter(Boolean); let i = 0;
    if (words.length > 1) setInterval(() => { rot.classList.add('out'); setTimeout(() => { i = (i + 1) % words.length; rot.textContent = words[i]; rot.classList.remove('out'); }, 250); }, 2400);
  }

  // ---- desktop / mobile tabs ----
  $$('.tab').forEach((t) => t.addEventListener('click', () => {
    $$('.tab').forEach((x) => x.classList.toggle('on', x === t));
    $('#shot-desk')?.classList.toggle('on', t.dataset.tab === 'desk');
    $('#shot-mob')?.classList.toggle('on', t.dataset.tab === 'mob');
  }));

  // ---- 3D tilt (desktop pointers only) ----
  if (window.matchMedia && window.matchMedia('(hover:hover)').matches && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    $$('.tilt').forEach((el) => {
      el.addEventListener('mousemove', (e) => { const r = el.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width - 0.5; const y = (e.clientY - r.top) / r.height - 0.5; el.style.transform = `perspective(900px) rotateY(${x * 8}deg) rotateX(${-y * 8}deg)`; });
      el.addEventListener('mouseleave', () => { el.style.transform = ''; });
    });
  }

  // ---- year + cookie notice ----
  const yr = $('#yr'); if (yr) yr.textContent = String(new Date().getFullYear());
  // cookie notice: see /js/cookie-consent.js

  // ---- counters ----
  const fmt = (n, money) => (money ? 'Rs ' : '') + Number(n).toLocaleString('en-IN');
  function count(el, to, money) {
    const t0 = performance.now(); const dur = 1400;
    const step = (t) => { const p = Math.min(1, (t - t0) / dur); el.textContent = fmt(Math.round(to * (1 - Math.pow(1 - p, 3))), money); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  // ---- config: brand, bot links ----
  getJson('/api/public/config').then((c) => {
    const tg = (u) => (u ? `https://t.me/${String(u).replace(/^@/, '')}` : null);
    $$('[data-tg]').forEach((a) => { const url = tg(c.telegram && c.telegram[a.dataset.tg]); if (url) { a.href = url; a.target = '_blank'; a.rel = 'noopener'; } });
    const name = c.brand && c.brand.name;
    if (name && name !== 'FINZO CLOUD') {
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const nodes = [];
      while (w.nextNode()) { const n = w.currentNode; if (n.nodeValue.includes('FINZO CLOUD') && !/SCRIPT|STYLE/.test(n.parentNode.nodeName)) nodes.push(n); }
      nodes.forEach((n) => { n.nodeValue = n.nodeValue.split('FINZO CLOUD').join(name); });
    }
    if (c.brand && c.brand.logo) $$('img[src="/assets/logo.svg"]').forEach((i) => { i.src = c.brand.logo; });
    if (c.brand && c.brand.favicon) { const l = $('link[rel="icon"]'); if (l) l.href = c.brand.favicon; }
  }).catch(() => {});

  // ---- live categories ----
  const catBox = $('#catcards');
  getJson('/api/public/categories').then((rows) => {
    if (!catBox || !rows.length) return;
    catBox.innerHTML = rows.map((r) => `<article class="card3 reveal"><i data-ic="receipt"></i><h3>${esc(r.category_name)}</h3><p class="price">Rs ${Number(r.base_price).toLocaleString('en-IN')}</p>${r.eligibility_notes ? `<p>${esc(r.eligibility_notes)}</p>` : ''}<a href="/app#/register">Start selling</a></article>`).join('');
    $$('[data-ic]', catBox).forEach((el) => { el.innerHTML = IC[el.dataset.ic] || ''; }); reveal(catBox);
  }).catch(() => {});

  // ---- FAQ (static + live) ----
  const faqBox = $('#faqlist');
  const bindFaq = (root) => $$('details', root).forEach((d) => d.addEventListener('toggle', () => { if (d.open) $$('details', root).forEach((o) => { if (o !== d) o.open = false; }); }));
  if (faqBox) bindFaq(faqBox);
  getJson('/api/public/faqs').then((rows) => {
    if (!faqBox || !rows.length) return;
    faqBox.insertAdjacentHTML('beforeend', rows.map((f) => `<details class="faq reveal"><summary>${esc(f.question)}</summary><p>${esc(f.answer).replace(/\n/g, '<br>')}</p></details>`).join(''));
    bindFaq(faqBox); reveal(faqBox);
  }).catch(() => {});

  // ---- legal links ----
  getJson('/api/public/legal').then((rows) => {
    if (!rows.length) return;
    const foot = $('#footlegal'); const chips = $('#legalchips');
    if (foot) foot.innerHTML = rows.slice(0, 8).map((p) => `<a href="/legal/${esc(p.slug)}">${esc(p.title)}</a>`).join('') + '<a href="/legal">All policies</a>';
    if (chips) chips.innerHTML = rows.map((p) => `<a class="chip" href="/legal/${esc(p.slug)}">${esc(p.title)}</a>`).join('');
  }).catch(() => {});

  // ---- announcement popups: once per fresh website open (shared flag with the app) ----
  function popup(b) {
    return new Promise((resolve) => {
      const el = document.createElement('div'); el.className = 'bn-wrap'; let left = b.seconds || 60; const total = left; let timer = null;
      const link = b.link_url && (/^https?:\/\//i.test(b.link_url) || b.link_url.startsWith('/')) ? b.link_url : null;
      el.innerHTML = `<div class="bn" role="dialog" aria-modal="true"><span class="cnt"></span>${b.image_url ? `<img src="${esc(b.image_url)}" alt="">` : ''}<div class="bar"><i></i></div><div class="bd"><h2>${esc(b.title)}</h2>${b.body ? `<p>${esc(b.body).replace(/\n/g, '<br>')}</p>` : ''}${b.audio_url ? '<audio id="bnaud" preload="auto"></audio><button type="button" class="sec" id="bnplay" style="display:none">Play voice</button>' : ''}<div class="acts">${link ? `<a class="btn" id="bngo" target="_blank" rel="noopener" href="${esc(link)}">${esc(b.button_text || 'Open')}</a>` : ''}${b.skippable !== false ? '<button type="button" class="sec" id="bnskip">Skip</button>' : ''}</div></div></div>`;
      document.body.appendChild(el);
      const close = () => { clearInterval(timer); const a = el.querySelector('audio'); if (a) a.pause(); el.remove(); resolve(); };
      const tick = () => { el.querySelector('.cnt').textContent = `${left}s`; el.querySelector('.bar i').style.width = `${(left / total) * 100}%`; if (left <= 0) close(); left -= 1; };
      tick(); timer = setInterval(tick, 1000);
      el.querySelector('#bnskip')?.addEventListener('click', close);
      el.querySelector('#bngo')?.addEventListener('click', () => setTimeout(close, 50));
      if (b.audio_url) { const a = el.querySelector('#bnaud'); a.src = b.audio_url; const btn = el.querySelector('#bnplay'); btn.onclick = () => { a.play(); btn.style.display = 'none'; }; a.play().catch(() => { btn.style.display = ''; }); }
    });
  }
  if (!ss.get('bn_done')) {
    ss.set('bn_done', '1');
    getJson('/api/public/banners').then(async (list) => { for (const b of list) await popup(b); }).catch(() => {});
  }
})();
