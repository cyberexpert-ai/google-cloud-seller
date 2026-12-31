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
const arr = (v) => (Array.isArray(v) ? v : []);
const extraShape = (r) => ({ intro: r.intro || null, responsibilities: arr(r.responsibilities), skills: arr(r.skills), achievements: arr(r.achievements), projects: arr(r.projects), experience: arr(r.experience),
  photo_alt: r.photo_alt || null, cover_url: r.cover_path ? media.urlFor(r.cover_path) : null, cover_w: r.cover_w || null, cover_h: r.cover_h || null, cover_alt: r.cover_alt || null,
  featured: !!r.featured, is_demo: !!r.is_demo, joined_on: r.joined_on ? new Date(r.joined_on).toISOString().slice(0, 10) : null, public_email: r.public_email || null, updated_at: r.updated_at });
const shape = (r) => ({ ...extraShape(r), id: r.id, slug: r.slug, name: r.name, title: r.title, department: r.department, bio: r.bio, is_founder: r.is_founder, published: r.published, sort_order: r.sort_order, links: r.links || {}, photo_url: photoUrl(r), photo_w: r.photo_w, photo_h: r.photo_h });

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
  links: ['linkedin', 'x', 'github', 'instagram', 'facebook', 'youtube', 'website', 'email'].reduce((o, k) => { const v = String((b.links && b.links[k]) || '').trim().slice(0, 200); if (v && (k === 'email' ? /^[^\s@]+@[^\s@]+$/.test(v) : /^https:\/\//.test(v))) o[k] = v; return o; }, {}),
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
const list2 = (v, max, len) => (Array.isArray(v) ? v : String(v || '').split('\n')).map((x) => String(x).trim().slice(0, len)).filter(Boolean).slice(0, max);
const objs = (v, keys, max) => (Array.isArray(v) ? v : []).slice(0, max).map((o) => Object.fromEntries(keys.map((k) => [k, String((o && o[k]) || '').trim().slice(0, 300)]))).filter((o) => Object.values(o).some(Boolean));
/** Second step of a save: the 2.2 profile fields (kept separate so older callers keep working). */
async function saveExtra(id, b) {
  const d = b.joined_on && /^\d{4}-\d{2}-\d{2}$/.test(b.joined_on) ? b.joined_on : null;
  const em = String(b.public_email || '').trim(); const email = /^[^\s@]+@[^\s@]+$/.test(em) ? em.slice(0, 120) : null;
  await db.query(`UPDATE team_members SET intro=$2, responsibilities=$3, skills=$4, achievements=$5, projects=$6, experience=$7, photo_alt=$8, cover_alt=$9, featured=$10, is_demo=$11, joined_on=$12, public_email=$13 WHERE id=$1`,
    [id, String(b.intro || '').trim().slice(0, 600) || null, JSON.stringify(list2(b.responsibilities, 12, 200)), JSON.stringify(list2(b.skills, 20, 40)), JSON.stringify(list2(b.achievements, 12, 200)),
      JSON.stringify(objs(b.projects, ['name', 'text', 'url'], 8)), JSON.stringify(objs(b.experience, ['role', 'org', 'period'], 8)),
      String(b.photo_alt || '').trim().slice(0, 160) || null, String(b.cover_alt || '').trim().slice(0, 160) || null, b.featured === true || b.featured === 'true', b.is_demo === true || b.is_demo === 'true', d, email]);
  return get((await db.query('SELECT slug FROM team_members WHERE id=$1', [id])).rows[0].slug, false);
}
async function setCover(id, file) {
  const row = (await db.query('SELECT cover_path FROM team_members WHERE id=$1', [id])).rows[0];
  if (!row) { media.discard(file); throw new AppError('Not found', 404); }
  const d = file && file.path ? dims(file.path) : null;
  if (!d || !d.w || !d.h) { media.discard(file); throw new AppError('Could not read the image size. Use PNG, JPEG or WEBP.', 400); }
  const f = media.acceptUpload(file, media.IMAGES, 6 * 1024 * 1024);
  await db.query('UPDATE team_members SET cover_path=$2, cover_w=$3, cover_h=$4, updated_at=now() WHERE id=$1', [id, f.name, d.w, d.h]);
  if (row.cover_path) media.removeMedia(row.cover_path);
  return { url: media.urlFor(f.name), w: d.w, h: d.h };
}
async function clearCover(id) {
  const old = (await db.query('SELECT cover_path FROM team_members WHERE id=$1', [id])).rows[0]; if (!old) throw new AppError('Not found', 404);
  await db.query('UPDATE team_members SET cover_path=NULL, cover_w=NULL, cover_h=NULL, updated_at=now() WHERE id=$1', [id]); if (old.cover_path) media.removeMedia(old.cover_path); return true;
}
async function departmentsList() { return (await db.query('SELECT d.*, (SELECT count(*)::int FROM team_members t WHERE t.department=d.name) members FROM team_departments d ORDER BY sort_order, name')).rows; }
async function saveDepartment(id, b) {
  const name = String(b.name || '').trim().slice(0, 80); if (name.length < 2) throw new AppError('Department name is required', 400);
  const slug = slugify(name); const desc = String(b.description || '').trim().slice(0, 300) || null; const so = Math.max(0, Math.min(100000, parseInt(b.sort_order, 10) || 1000));
  try {
    if (id) { const r = (await db.query('UPDATE team_departments SET name=$2,slug=$3,description=$4,sort_order=$5 WHERE id=$1 RETURNING *', [id, name, slug, desc, so])).rows[0]; if (!r) throw new AppError('Not found', 404); return r; }
    return (await db.query('INSERT INTO team_departments(slug,name,description,sort_order) VALUES ($1,$2,$3,$4) RETURNING *', [slug, name, desc, so])).rows[0];
  } catch (e) { if (e.code === '23505') throw new AppError('That department already exists', 409); throw e; }
}
async function removeDepartment(id) { const r = await db.query('DELETE FROM team_departments WHERE id=$1', [id]); return r.rowCount > 0; }

/**
 * 2.2 starter profiles. Only the founder is real. Every other person below is a FICTIONAL demo profile (is_demo = true):
 * it shows no label on the site (2.3), but never gets Person schema, is noindex, and can be replaced or hidden in
 * Admin > Company > Team (bulk Unpublish demo). Runs once.
 */
async function seedProfiles() {
  if (await db.getSetting('team_profiles_22', false)) return 0;
  const rows = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'database', 'seed', 'team22.json'), 'utf8')); let n = 0;
  for (const r of rows) {
    const demo = !r.founder;
    const dep = r.department;
    await db.query(`INSERT INTO team_departments(slug,name,sort_order) VALUES ($1,$2,1000) ON CONFLICT DO NOTHING`, [slugify(dep), dep]);
    const up = await db.query(`UPDATE team_members SET title=$2, department=$3, bio=$4, intro=$5, responsibilities=$6, skills=$7, achievements=$8, is_demo=$9, featured=$10, published=true, sort_order=$11, photo_alt=COALESCE(photo_alt,$12), updated_at=now() WHERE slug=$1 RETURNING id`,
      [r.slug, r.title, dep, r.bio, r.intro, JSON.stringify(r.responsibilities || []), JSON.stringify(r.skills || []), JSON.stringify(r.achievements || []), demo, !!r.featured, r.order, `Portrait of ${r.name}`]);
    if (!up.rowCount) { await db.query(`INSERT INTO team_members(slug,name,title,department,bio,intro,responsibilities,skills,achievements,is_demo,featured,published,sort_order,is_founder,photo_alt) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true,$12,$13,$14) ON CONFLICT (slug) DO NOTHING`,
      [r.slug, r.name, r.title, dep, r.bio, r.intro, JSON.stringify(r.responsibilities || []), JSON.stringify(r.skills || []), JSON.stringify(r.achievements || []), demo, !!r.featured, r.order, !!r.founder, `Portrait of ${r.name}`]); }
    n++;
  }
  await db.setSetting('team_profiles_22', true); return n;
}
/** 2.3: remove the "(demo content)" wording from stored intros (databases seeded by 2.2). */
async function cleanDemoText() {
  const rows = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'database', 'seed', 'team22.json'), 'utf8'));
  for (const r of rows) if (!r.founder) await db.query(`UPDATE team_members SET intro=$2 WHERE slug=$1 AND intro LIKE '%(demo content)%'`, [r.slug, r.intro]);
}
async function bulkDemo(published) { return (await db.query('UPDATE team_members SET published=$1, updated_at=now() WHERE is_demo RETURNING id', [!!published])).rowCount; }
module.exports = { cleanDemoText, saveExtra, setCover, clearCover, departmentsList, saveDepartment, removeDepartment, seedProfiles, bulkDemo, seed, list, get, save, remove, bulkPublish, setPhoto, clearPhoto, dims, slugify };
