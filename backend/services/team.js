'use strict';
// Founder / team pages. Photos are optional and are shown at their own size (never cropped or resized).
const fs = require('fs');
const path = require('path');
const db = require('../db');
const media = require('./media');
const { AppError } = require('./wallet');

const FOUNDER_BIO = 'Tanay Sardar is the founder of ZOVO Seller and of Clickdev Inc. He builds and runs the platform, and every product decision starts with one rule: sellers must be paid fast and safely.';
const slugify = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);

/** Width and height from the file header (PNG, JPEG, WEBP). Returns null when unreadable. */
function dims(file) {
  let fd; try {
    fd = fs.openSync(file, 'r'); const b = Buffer.alloc(65536); const n = fs.readSync(fd, b, 0, b.length, 0); const h = b.subarray(0, n);
    if (h.subarray(0, 4).toString('hex') === '89504e47') return { w: h.readUInt32BE(16), h: h.readUInt32BE(20) };
    if (h.subarray(0, 4).toString() === 'RIFF' && h.subarray(8, 12).toString() === 'WEBP') {
      const t = h.subarray(12, 16).toString();
      if (t === 'VP8 ') return { w: h.readUInt16LE(26) & 0x3fff, h: h.readUInt16LE(28) & 0x3fff };
      if (t === 'VP8L') { const v = h.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
      if (t === 'VP8X') return { w: 1 + h.readUIntLE(24, 3), h: 1 + h.readUIntLE(27, 3) };
    }
    if (h[0] === 0xff && h[1] === 0xd8) {
      let i = 2;
      while (i + 9 < h.length) {
        if (h[i] !== 0xff) { i++; continue; }
        const m = h[i + 1]; if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
        const len = h.readUInt16BE(i + 2);
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: h.readUInt16BE(i + 5), w: h.readUInt16BE(i + 7) };
        i += 2 + len;
      }
    }
  } catch { /* unreadable */ } finally { if (fd !== undefined) fs.closeSync(fd); }
  return null;
}

const photoUrl = (r) => (r.photo_path ? media.urlFor(r.photo_path) : null);
const shape = (r) => ({ id: r.id, slug: r.slug, name: r.name, title: r.title, department: r.department, bio: r.bio, is_founder: r.is_founder, published: r.published, sort_order: r.sort_order, links: r.links || {}, photo_url: photoUrl(r), photo_w: r.photo_w, photo_h: r.photo_h });

async function seed() {
  if (await db.getSetting('team_seeded', false)) return 0;
  const rows = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'database', 'seed', 'team.json'), 'utf8'));
  // Only the founder is public by default: every other name in the planning directory is a fictional placeholder
  // and must not appear as a real employee until the admin edits it and publishes it.
  await db.query(
    `INSERT INTO team_members(slug,name,title,department,bio,is_founder,published,sort_order)
     SELECT * FROM unnest($1::text[],$2::text[],$3::text[],$4::text[],$5::text[],$6::boolean[],$7::boolean[],$8::int[]) ON CONFLICT (slug) DO NOTHING`,
    [rows.map((r) => r.slug), rows.map((r) => r.name), rows.map((r) => r.title), rows.map((r) => r.department), rows.map((r) => (r.founder ? FOUNDER_BIO : null)), rows.map((r) => !!r.founder), rows.map((r) => !!r.founder), rows.map((r) => r.n)]);
  await db.setSetting('team_seeded', true);
  return rows.length;
}

async function list({ publishedOnly = true, q = '', department = '', page = 1, per = 60 } = {}) {
  const w = []; const p = [];
  if (publishedOnly) w.push('published');
  if (q) { p.push(`%${String(q).toLowerCase().slice(0, 60)}%`); w.push(`(lower(name) LIKE $${p.length} OR lower(title) LIKE $${p.length})`); }
  if (department) { p.push(department); w.push(`department=$${p.length}`); }
  const where = w.length ? 'WHERE ' + w.join(' AND ') : '';
  const total = Number((await db.query(`SELECT count(*) FROM team_members ${where}`, p)).rows[0].count);
  const off = (Math.max(1, +page || 1) - 1) * per;
  const rows = (await db.query(`SELECT * FROM team_members ${where} ORDER BY is_founder DESC, sort_order, id LIMIT ${per} OFFSET ${off}`, p)).rows.map(shape);
  const departments = (await db.query(`SELECT department, count(*)::int n FROM team_members ${publishedOnly ? 'WHERE published' : ''} GROUP BY department ORDER BY min(sort_order)`)).rows;
  return { rows, total, page: Math.max(1, +page || 1), per, departments };
}
async function get(slug, publishedOnly = true) {
  const r = (await db.query(`SELECT * FROM team_members WHERE slug=$1 ${publishedOnly ? 'AND published' : ''}`, [slug])).rows[0];
  return r ? shape(r) : null;
}
const clean = (b) => ({
  name: String(b.name || '').trim().slice(0, 80), title: String(b.title || '').trim().slice(0, 120), department: String(b.department || '').trim().slice(0, 80) || null,
  bio: String(b.bio || '').trim().slice(0, 2000) || null, published: b.published === true || b.published === 'true',
  is_founder: b.is_founder === true || b.is_founder === 'true', sort_order: Math.max(0, Math.min(100000, parseInt(b.sort_order, 10) || 1000)),
  links: ['linkedin', 'x', 'website', 'email'].reduce((o, k) => { const v = String((b.links && b.links[k]) || '').trim().slice(0, 200); if (v && (k === 'email' ? /^[^\s@]+@[^\s@]+$/.test(v) : /^https:\/\//.test(v))) o[k] = v; return o; }, {}),
});
async function save(id, body) {
  const c = clean(body); if (!c.name || !c.title) throw new AppError('Name and designation are required', 400);
  if (id) {
    const r = (await db.query(`UPDATE team_members SET name=$2,title=$3,department=$4,bio=$5,published=$6,is_founder=$7,sort_order=$8,links=$9,updated_at=now() WHERE id=$1 RETURNING *`, [id, c.name, c.title, c.department, c.bio, c.published, c.is_founder, c.sort_order, JSON.stringify(c.links)])).rows[0];
    if (!r) throw new AppError('Not found', 404); return shape(r);
  }
  let slug = slugify(c.name) || 'member'; let n = 1;
  while ((await db.query('SELECT 1 FROM team_members WHERE slug=$1', [slug])).rowCount) slug = `${slugify(c.name)}-${++n}`;
  return shape((await db.query(`INSERT INTO team_members(slug,name,title,department,bio,published,is_founder,sort_order,links) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`, [slug, c.name, c.title, c.department, c.bio, c.published, c.is_founder, c.sort_order, JSON.stringify(c.links)])).rows[0]);
}
async function remove(id) { const r = (await db.query('DELETE FROM team_members WHERE id=$1 RETURNING photo_path', [id])).rows[0]; if (r && r.photo_path) media.removeMedia(r.photo_path); return !!r; }
async function bulkPublish(ids, published) {
  const clean_ids = (Array.isArray(ids) ? ids : []).map((x) => parseInt(x, 10)).filter(Number.isInteger).slice(0, 1000);
  if (!clean_ids.length) return 0;
  return (await db.query('UPDATE team_members SET published=$2, updated_at=now() WHERE id = ANY($1::bigint[]) RETURNING id', [clean_ids, !!published])).rows.length;
}
async function setPhoto(id, file) {
  const row = (await db.query('SELECT photo_path FROM team_members WHERE id=$1', [id])).rows[0];
  if (!row) { media.discard(file); throw new AppError('Not found', 404); }
  const d = file && file.path ? dims(file.path) : null;
  if (!d || !d.w || !d.h) { media.discard(file); throw new AppError('Could not read the photo size. Use PNG, JPEG or WEBP.', 400); }
  const f = media.acceptUpload(file, media.IMAGES, 5 * 1024 * 1024);
  await db.query('UPDATE team_members SET photo_path=$2, photo_w=$3, photo_h=$4, updated_at=now() WHERE id=$1', [id, f.name, d.w, d.h]);
  if (row.photo_path) media.removeMedia(row.photo_path);
  return { url: media.urlFor(f.name), w: d.w, h: d.h };
}
async function clearPhoto(id) {
  const old = (await db.query('SELECT photo_path FROM team_members WHERE id=$1', [id])).rows[0];
  if (!old) throw new AppError('Not found', 404);
  await db.query('UPDATE team_members SET photo_path=NULL, photo_w=NULL, photo_h=NULL, updated_at=now() WHERE id=$1', [id]);
  if (old.photo_path) media.removeMedia(old.photo_path);
  return true;
}
module.exports = { seed, list, get, save, remove, bulkPublish, setPhoto, clearPhoto, dims, slugify };
