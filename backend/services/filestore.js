'use strict';
// Write-through copy of uploaded files in PostgreSQL. Files still live on disk (fast); if the disk is wiped by a restart,
// restoreMissing() rebuilds them from the database at startup. Failures are logged and never break an upload.
const fs = require('fs');
const path = require('path');
const config = require('../../config');
const db = require('../db');

const rel = (abs) => path.relative(config.storageDir, abs).split(path.sep).join('/');
const MIMES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', ico: 'image/x-icon' };

/** abs = absolute path of a file already written under storageDir. Fire-and-forget. */
function persist(abs) {
  try {
    const p = rel(abs);
    if (p.startsWith('..') || p.startsWith('tmp/')) return;
    const data = fs.readFileSync(abs);
    const mime = MIMES[path.extname(p).slice(1)] || null;
    db.query('INSERT INTO file_store(path,mime,data) VALUES ($1,$2,$3) ON CONFLICT (path) DO UPDATE SET data=EXCLUDED.data, mime=EXCLUDED.mime', [p, mime, data])
      .catch((e) => console.error('[filestore] persist failed:', e.message));
  } catch (e) { console.error('[filestore] persist failed:', e.message); }
}
function forget(abs) {
  try { db.query('DELETE FROM file_store WHERE path=$1', [rel(abs)]).catch(() => {}); } catch { /* ignore */ }
}
async function restoreMissing() {
  const { rows } = await db.query('SELECT path FROM file_store');
  let n = 0;
  for (const { path: p } of rows) {
    const abs = path.join(config.storageDir, p);
    if (path.resolve(abs).indexOf(path.resolve(config.storageDir)) !== 0 || fs.existsSync(abs)) continue;
    const r = (await db.query('SELECT data FROM file_store WHERE path=$1', [p])).rows[0];
    if (!r) continue;
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, r.data); n += 1;
  }
  return n;
}
module.exports = { persist, forget, restoreMissing };
