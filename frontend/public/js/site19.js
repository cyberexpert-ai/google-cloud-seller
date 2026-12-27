(() => {
  const b = document.getElementById('sburger'); const n = document.getElementById('snav');
  if (b && n) b.onclick = () => { const o = n.classList.toggle('open'); b.setAttribute('aria-expanded', o ? 'true' : 'false'); b.classList.toggle('x', o); };
  document.querySelectorAll('[data-filter]').forEach((inp) => {
    const sel = inp.getAttribute('data-filter'); const items = [...document.querySelectorAll(sel)];
    inp.addEventListener('input', () => { const q = inp.value.trim().toLowerCase(); items.forEach((el) => { el.hidden = q && !el.textContent.toLowerCase().includes(q); }); });
  });
  document.querySelectorAll('[data-open-chat]').forEach((el) => el.addEventListener('click', (e) => { e.preventDefault(); if (window.zovoChat) window.zovoChat.open(el.getAttribute('data-open-chat') || 'live'); }));
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .08 }) : null;
  document.querySelectorAll('.s-rise').forEach((el) => (io ? io.observe(el) : el.classList.add('in')));
})();
