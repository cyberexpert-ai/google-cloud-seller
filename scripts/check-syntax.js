'use strict';
// Runs `node --check` on every project .js file (no dependencies needed).
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let bad = 0; let n = 0;
(function walk(d) {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    if (['node_modules', '.git', 'storage'].includes(f.name)) continue;
    const p = path.join(d, f.name);
    if (f.isDirectory()) walk(p);
    else if (f.name.endsWith('.js')) { n++; try { execFileSync(process.execPath, ['--check', p], { stdio: 'pipe' }); } catch (e) { bad++; console.error('SYNTAX ERROR', p, e.stderr.toString()); } }
  }
})(root);
console.log(`${n} files checked, ${bad} errors`);
process.exit(bad ? 1 : 0);
