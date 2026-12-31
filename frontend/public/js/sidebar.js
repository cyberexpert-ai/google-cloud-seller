'use strict';
// Accordion sidebar for the user app and the admin panel. Each group header opens its sub-options; opening one closes the others.
// The group that contains the current page opens automatically. Works by enhancing the rendered <nav> (also after every re-render).
(function () {
  function enhance(nav) {
    if (!nav || nav.dataset.acc === '1') return;
    var heads = Array.prototype.slice.call(nav.querySelectorAll(':scope > .grp'));
    if (!heads.length) return;
    nav.dataset.acc = '1';
    var groups = [];
    heads.forEach(function (h) {
      var box = document.createElement('div'); box.className = 'grp-items';
      var n = h.nextSibling; var links = [];
      while (n && !(n.nodeType === 1 && n.classList.contains('grp'))) { var nx = n.nextSibling; if (n.nodeType === 1) links.push(n); n = nx; }
      links.forEach(function (l) { box.appendChild(l); });
      h.parentNode.insertBefore(box, h.nextSibling);
      var label = h.textContent.trim();
      h.innerHTML = '<span>' + label.replace(/[<>&]/g, '') + '</span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
      h.setAttribute('role', 'button'); h.setAttribute('tabindex', '0'); h.setAttribute('aria-expanded', 'false');
      groups.push({ head: h, box: box, count: links.length });
    });
    function setOpen(g, open) { g.head.classList.toggle('open', open); g.head.setAttribute('aria-expanded', open ? 'true' : 'false'); g.box.style.display = open ? '' : 'none'; }
    function toggle(g) { var willOpen = !g.head.classList.contains('open'); groups.forEach(function (x) { setOpen(x, false); }); if (willOpen) setOpen(g, true); }
    var active = groups.filter(function (g) { return g.box.querySelector('a.on'); })[0] || groups[0];
    groups.forEach(function (g) {
      setOpen(g, g === active);
      g.head.addEventListener('click', function () { toggle(g); });
      g.head.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(g); } });
    });
  }
  function scan() { var navs = document.querySelectorAll('nav.side, .side nav'); for (var i = 0; i < navs.length; i++) enhance(navs[i]); }
  // dark mode toggle for the admin panel (the user app already has one)
  var isAdmin = location.pathname.indexOf('/superadmin') === 0;
  if (isAdmin) { try { var th = localStorage.getItem('admin_theme'); if (th) document.documentElement.dataset.theme = th; } catch (e) { /* ignore */ } }
  function addTheme() {
    if (!isAdmin) return; var top = document.querySelector('.top'); if (!top || top.querySelector('.theme-btn')) return;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'sec theme-btn'; b.setAttribute('aria-label', 'Toggle dark mode');
    var sync = function () { b.textContent = document.documentElement.dataset.theme === 'dark' ? 'Light mode' : 'Dark mode'; }; sync();
    b.addEventListener('click', function () { var d = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = d; try { localStorage.setItem('admin_theme', d); } catch (e) { /* ignore */ } sync(); });
    var out = top.querySelector('#out'); (out ? out.parentNode : top).insertBefore(b, out || null);
  }
  // 2.3: close button inside the sidebar (phone: slides it away; desktop: hides it, the menu button brings it back),
  // a dim backdrop on phones, and the menu closes after a link is tapped on phones.
  var narrow = function () { return window.matchMedia('(max-width:800px)').matches; };
  function app() { return document.querySelector('.app'); }
  function closeSide() {
    var sd = document.querySelector('.side'); if (!sd) return;
    if (narrow()) sd.classList.remove('open'); else { var a = app(); if (a) { a.classList.add('side-hidden'); try { localStorage.setItem(isAdmin ? 'admin_side_hidden' : 'side_hidden', '1'); } catch (e) { /* ignore */ } } }
    syncBackdrop();
  }
  function syncBackdrop() {
    var sd = document.querySelector('.side'); var bd = document.getElementById('side-backdrop');
    var on = !!(sd && narrow() && sd.classList.contains('open'));
    if (on && !bd) { bd = document.createElement('div'); bd.id = 'side-backdrop'; bd.addEventListener('click', closeSide); document.body.appendChild(bd); }
    if (!on && bd) bd.remove();
  }
  function addClose() {
    var sd = document.querySelector('.side'); if (!sd || sd.querySelector('.side-x')) return;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'side-x'; b.setAttribute('aria-label', 'Close menu'); b.title = 'Close menu';
    b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    b.addEventListener('click', closeSide); sd.insertBefore(b, sd.firstChild);
    sd.addEventListener('click', function (e) { if (narrow() && e.target.closest && e.target.closest('a')) setTimeout(closeSide, 0); });
    try { if (!narrow() && localStorage.getItem(isAdmin ? 'admin_side_hidden' : 'side_hidden') === '1' && app()) app().classList.add('side-hidden'); } catch (e) { /* ignore */ }
    new MutationObserver(syncBackdrop).observe(sd, { attributes: true, attributeFilter: ['class'] });
  }
  document.addEventListener('click', function (e) {
    var bg = e.target.closest && e.target.closest('#burger'); if (!bg || narrow()) return;
    var a = app(); if (!a) return; var h = a.classList.toggle('side-hidden'); try { localStorage.setItem(isAdmin ? 'admin_side_hidden' : 'side_hidden', h ? '1' : '0'); } catch (x) { /* ignore */ }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && narrow()) closeSide(); });
  window.addEventListener('resize', syncBackdrop);
  new MutationObserver(function () { addTheme(); scan(); addClose(); }).observe(document.documentElement, { childList: true, subtree: true });
  addTheme(); addClose();
  void 0 && new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
  scan();
})();
