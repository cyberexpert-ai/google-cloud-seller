'use strict';
// Admin-uploaded media (example screenshots, tutorial videos, thumbnails). Validated by MIME AND file signature.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../../config');

const SIG = {
  'image/png': (b) => b.subarray(0, 4).toString('hex') === '89504e47',
  'image/jpeg': (b) => b.subarray(0, 3).toString('hex') === 'ffd8ff',
  'image/webp': (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP',
  'video/mp4': (b) => b.subarray(4, 8).toString() === 'ftyp',
  'video/webm': (b) => b.subarray(0, 4).toString('hex') === '1a45dfa3',
  'audio/mpeg': (b) => b.subarray(0, 3).toString() === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0),
  'audio/ogg': (b) => b.subarray(0, 4).toString() === 'OggS',
  'audio/wav': (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WAVE',
  'audio/x-wav': (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WAVE',
  'image/x-icon': (b) => b.subarray(0, 4).toString('hex') === '00000100',
  'image/vnd.microsoft.icon': (b) => b.subarray(0, 4).toString('hex') === '00000100',
};
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/webm': 'webm', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico' };
const IMAGES = ['image/png', 'image/jpeg', 'image/webp'];
const VIDEOS = ['video/mp4', 'video/webm'];
const AUDIO = ['audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/x-wav'];
const ICONS = ['image/x-icon', 'image/vnd.microsoft.icon'];

const mediaDir = () => { const d = path.join(config.storageDir, 'media'); fs.mkdirSync(d, { recursive: true }); return d; };
const tmpDir = () => { const d = path.join(config.storageDir, 'tmp'); fs.mkdirSync(d, { recursive: true }); return d; };

function headOf(filePath) {
  const fd = fs.openSync(filePath, 'r');
  try { const b = Buffer.alloc(16); fs.readSync(fd, b, 0, 16, 0); return b; } finally { fs.closeSync(fd); }
}

/** file = multer disk file. Returns {name, mime}. Deletes the temp file on any failure. */
function acceptUpload(file, allowedMimes, maxBytes) {
  try {
    if (!allowedMimes.includes(file.mimetype) || !SIG[file.mimetype]) throw Object.assign(new Error(`Unsupported file type. Allowed: ${allowedMimes.map((m) => EXT[m]).join(', ')}`), { status: 400 });
    if (file.size > maxBytes) throw Object.assign(new Error(`File too large (max ${Math.round(maxBytes / 1048576)} MB)`), { status: 413 });
    if (!SIG[file.mimetype](headOf(file.path))) throw Object.assign(new Error('File content does not match its type'), { status: 400 });
    const name = `${crypto.randomUUID()}.${EXT[file.mimetype]}`;
    fs.renameSync(file.path, path.join(mediaDir(), name));
    require('./filestore').persist(path.join(mediaDir(), name));
    return { name, mime: file.mimetype };
  } catch (e) { discard(file); throw e; }
}
function discard(file) { try { if (file && file.path) fs.unlinkSync(file.path); } catch { /* already gone */ } }
function removeMedia(name) {
  if (!name) return;
  try { fs.unlinkSync(path.join(mediaDir(), path.basename(name))); } catch { /* already gone */ }
  require('./filestore').forget(path.join(mediaDir(), path.basename(name)));
}
const urlFor = (name) => (name ? `/media/${path.basename(name)}` : null);
const fileFor = (name) => path.join(mediaDir(), path.basename(name));

module.exports = { acceptUpload, discard, removeMedia, urlFor, fileFor, tmpDir, mediaDir, IMAGES, VIDEOS, AUDIO, ICONS, SIG };
