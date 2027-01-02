'use strict';
// Fallback for /gift-card-images/<slug>.<ext> when express.static found nothing: try the other extensions, otherwise draw a clean brand card (SVG).
const fs = require('fs'); const path = require('path');
const DIR = path.join(__dirname, '..', '..', 'gift-card-images');
const EXTS = ['png', 'jpg', 'jpeg', 'webp', 'svg'];
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml' };
const esc = (t) => String(t).replace(/[<>&"']/g, '');
module.exports = (req, res) => {
  const m = /^([a-z0-9][a-z0-9-]{0,80})\.(png|jpe?g|webp|svg)$/i.exec(req.params.file || '');
  if (!m) return res.status(404).end();
  const slug = m[1].toLowerCase();
  for (const e of EXTS) {
    const f = path.join(DIR, `${slug}.${e}`);
    if (fs.existsSync(f)) { res.set('Content-Type', TYPES[e]); res.set('Cache-Control', 'public, max-age=3600'); return fs.createReadStream(f).pipe(res); }
  }
  const name = esc(slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()));
  const size = name.length > 22 ? 44 : 60;
  res.set('Content-Type', 'image/svg+xml'); res.set('Cache-Control', 'public, max-age=300');
  res.send(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#047857"/><stop offset="1" stop-color="#0ea5a4"/></linearGradient></defs><rect width="1200" height="400" rx="36" fill="url(#g)"/><circle cx="1040" cy="60" r="190" fill="#fff" opacity=".08"/><circle cx="1110" cy="340" r="130" fill="#fff" opacity=".08"/><text x="70" y="215" font-family="Arial,Helvetica,sans-serif" font-size="${size}" font-weight="700" fill="#fff">${name}</text><text x="70" y="275" font-family="Arial,Helvetica,sans-serif" font-size="28" fill="#fff" opacity=".85">Gift Card</text></svg>`);
};
