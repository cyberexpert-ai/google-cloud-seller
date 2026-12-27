'use strict';
// One place for the website/bot name. Change "site_name" in the admin panel and every page, bot message and email follows.
const db = require('../db');

const DEFAULT = 'ZOVO Seller';
const LEGACY = ['FINZO CLOUD', 'Finzo Cloud'];
let cache = { at: 0, v: null };

const titleCase = (s) => String(s).toLowerCase().replace(/(^|\s)(\S)/g, (_m, a, b) => a + b.toUpperCase());

async function get() {
  if (cache.v && Date.now() - cache.at < 30000) return cache.v;
  let name = DEFAULT; let company = null; let assets = {};
  try {
    name = String(await db.getSetting('site_name', DEFAULT) || DEFAULT).trim() || DEFAULT;
    company = await db.getSetting('company_name', null);
    assets = Object.fromEntries((await db.query(`SELECT key,file_path FROM site_assets`)).rows.map((r) => [r.key, r.file_path]));
  } catch { /* database not reachable yet: fall back to defaults */ }
  const team = String(company || (name === name.toUpperCase() ? titleCase(name) : name)).trim();
  const u = (p) => (p ? `/media/${p}` : null);
  cache = { at: Date.now(), v: { name, team: `${team} Team`, logo: u(assets.logo) || '/assets/logo.svg', favicon: u(assets.favicon) || '/assets/favicon.svg', ogImage: u(assets.og_image) || '/assets/og-image.jpg', botIcon: u(assets.bot_icon) || null } };
  return cache.v;
}
const invalidate = () => { cache = { at: 0, v: null }; };

/** Replace the built-in brand text with the configured name (case-insensitive: FINZO CLOUD / Finzo Cloud). */
function apply(text, name) {
  if (text == null || !name) return text;
  let t = String(text); for (const l of LEGACY) t = t.split(l).join(name);
  return name === DEFAULT ? t : t.split(DEFAULT).join(name);
}
async function applyAsync(text) { return apply(text, (await get()).name); }

module.exports = { get, apply, applyAsync, invalidate, DEFAULT, titleCase };
