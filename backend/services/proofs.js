'use strict';
// Payment-proof screenshots. Stored OUTSIDE the public /media folder; only the owner and admins can fetch them through authenticated routes.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../../config');
const { validateScreenshot } = require('./listings');

const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
function save(buffer, mime) {
  validateScreenshot(buffer, mime, 5);
  const dir = path.join(config.storageDir, 'proofs'); fs.mkdirSync(dir, { recursive: true });
  const name = `${crypto.randomUUID()}.${EXT[mime]}`;
  fs.writeFileSync(path.join(dir, name), buffer);
  require('./filestore').persist(path.join(dir, name));
  return `proofs/${name}`;
}
const fileFor = (rel) => path.join(config.storageDir, 'proofs', path.basename(String(rel)));
module.exports = { save, fileFor };
