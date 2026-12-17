const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { query } = require('../db');
const cfg = require('../../config');
const { AppError } = require('../errors');

const MAX_BYTES = 5 * 1024 * 1024;

function sniff(buf) {
  if (buf.length > 12 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { mime: 'image/png', ext: 'png' };
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.length > 12 && buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}

// The real file type is decided from the bytes, never from the client-supplied MIME type or name.
async function saveBuffer(userId, buf) {
  if (!buf || !buf.length) throw new AppError('Empty file');
  if (buf.length > MAX_BYTES) throw new AppError('File is too large (max 5 MB)', 413);
  const t = sniff(buf);
  if (!t) throw new AppError('Only PNG, JPEG or WEBP screenshots are allowed');
  fs.mkdirSync(cfg.uploadDir, { recursive: true });
  const name = crypto.randomUUID() + '.' + t.ext;
  fs.writeFileSync(path.join(cfg.uploadDir, name), buf, { mode: 0o640 });
  const { rows: [a] } = await query(
    `INSERT INTO listing_attachments(user_id, file_path, mime_type, size_bytes, is_temporary, expires_at)
     VALUES($1,$2,$3,$4,true, now() + interval '24 hours') RETURNING id, mime_type, size_bytes`,
    [userId, name, t.mime, buf.length]
  );
  return a;
}

const fullPath = (a) => path.join(cfg.uploadDir, path.basename(a.file_path));

async function cleanupExpired() {
  const { rows } = await query('DELETE FROM listing_attachments WHERE is_temporary AND listing_id IS NULL AND expires_at < now() RETURNING file_path');
  rows.forEach((r) => fs.promises.unlink(path.join(cfg.uploadDir, path.basename(r.file_path))).catch(() => {}));
  await query('DELETE FROM user_sessions WHERE expires_at < now()');
  await query("DELETE FROM login_codes WHERE expires_at < now() - interval '1 day'");
  return rows.length;
}

module.exports = { saveBuffer, fullPath, cleanupExpired, sniff, MAX_BYTES };
