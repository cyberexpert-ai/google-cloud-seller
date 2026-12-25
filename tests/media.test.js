'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.STORAGE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'finzo-media-'));
const media = require('../backend/services/media');

function tmpFile(bytes, mimetype) {
  const p = path.join(media.tmpDir(), Math.random().toString(36).slice(2));
  fs.writeFileSync(p, bytes);
  return { path: p, mimetype, size: bytes.length };
}
const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(64)]);
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(64)]);

test('valid mp4 video and png thumbnail are accepted and stored', () => {
  const v = media.acceptUpload(tmpFile(mp4, 'video/mp4'), media.VIDEOS, 1e6);
  assert.match(v.name, /\.mp4$/); assert.ok(fs.existsSync(media.fileFor(v.name)));
  const t = media.acceptUpload(tmpFile(png, 'image/png'), media.IMAGES, 1e6);
  assert.match(t.name, /\.png$/);
  media.removeMedia(v.name); assert.ok(!fs.existsSync(media.fileFor(v.name)));
});
test('disguised files (wrong content for the claimed type) are rejected and cleaned up', () => {
  const f = tmpFile(Buffer.from('<script>alert(1)</script>'), 'video/mp4');
  assert.throws(() => media.acceptUpload(f, media.VIDEOS, 1e6), /does not match/);
  assert.ok(!fs.existsSync(f.path));
});
test('wrong kind and oversize files are rejected', () => {
  assert.throws(() => media.acceptUpload(tmpFile(png, 'image/png'), media.VIDEOS, 1e6), /Unsupported/);
  assert.throws(() => media.acceptUpload(tmpFile(mp4, 'video/mp4'), media.VIDEOS, 10), /too large/);
});
test('urlFor never leaks directories', () => {
  assert.strictEqual(media.urlFor('../../etc/passwd'), '/media/passwd');
});
