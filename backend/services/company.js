'use strict';
// Company pages (mission, vision, history, careers, press, achievements, leadership intro). Original text, editable in
// Admin > Company > Company pages. Nothing here claims legal incorporation, awards, customers or press coverage.
const db = require('../db');
const { AppError } = require('./wallet');

const DEFAULTS = {
  'our-mission': { title: 'Our mission', meta: 'Why ZOVO Seller exists: fast, safe and transparent payouts for people who sell authorised services.',
    body: '## What we are here to do\nOur mission is to make selling authorised services simple, and to make getting paid fast, safe and easy to follow.\n\n## How we try to do it\n- Show the price before anything is submitted.\n- Confirm every payout before it is shown as successful.\n- Keep codes and payout details encrypted, and never ask for passwords, OTPs or private keys.\n- Explain fees before the seller confirms.\n\n## What we will not do\nWe will not promise earnings, guarantee outcomes or hide fees. If something goes wrong, the amount is returned to the wallet and the seller is told what happened.' },
  'our-vision': { title: 'Our vision', meta: 'The long-term direction of ZOVO Seller: a trusted, transparent seller platform built in India.',
    body: '## Where we want to go\nWe want {{SITE}} to be a platform sellers trust because it is clear: clear prices, clear steps and clear records of every payout.\n\n## What that means in practice\n- More payout choices, each one verified before it is called successful.\n- Simple, step-by-step screens that work on a phone.\n- Support that answers quickly, by chat, ticket or Telegram.\n- Open, readable policies.\n\nThis is a direction, not a promise of dates. New features are announced on the What is new page once they are live.' },
  'company-history': { title: 'Company history', meta: 'How ZOVO Seller grew from a seller payout tool into a platform with UPI, bank and gift card withdrawals.',
    body: '## Where it started\n{{SITE}} began as a project by Tanay Sardar at Clickdev Inc. under the earlier name FINZO CLOUD: a place to submit a screenshot of an authorised service and get a clear price.\n\n## How it has grown\n- Wallet and bank or UPI withdrawals with admin confirmation.\n- Gift card withdrawals as a third payout method, with a growing brand list.\n- A Telegram bot and mini app, a support bot and live chat.\n- Sign-in with email, Google and optional phone, GitHub or Facebook through Firebase.\n- Step-by-step flows, tools and an admin panel for review and payouts.\n\nThe full list of released changes is on the What is new page. We do not publish founding dates or company registration details on this page.' },
  careers: { title: 'Careers', meta: 'Work with ZOVO Seller. Current openings and how to get in touch.',
    body: '## Open positions\nThere are no open positions listed at the moment. This page is updated when roles open.\n\n## Introduce yourself\nIf you build web products, design interfaces, support customers or run operations, you are welcome to write to us through the Contact page with a short note about your work. Please do not send identity documents, passwords or bank details.\n\n## How we work\n- Small releases, tested before they go live.\n- Honest communication with sellers and with each other.\n- Safety of money and data comes before speed.' },
  press: { title: 'Press and media', meta: 'Press information for ZOVO Seller: brand name, description and contact.',
    body: '## About in one paragraph\n{{SITE}} is a marketplace where people sell authorised cloud-related services and withdraw their earnings to a bank account, a UPI ID or a gift card. It is made in India and presented by Clickdev Inc.\n\n## Brand name\nPlease write the name as ZOVO Seller. The company behind it is Clickdev Inc.\n\n## Media contact\nUse the Contact page. We reply to press questions by email.\n\n## Coverage\nNo press coverage is listed here yet. We only list articles that exist.' },
  'company-achievements': { title: 'Company achievements', meta: 'Platform milestones of ZOVO Seller, from live product features and published numbers.',
    body: '## Platform milestones\nThese are product milestones, not awards. Numbers on this page come from the live platform.\n\n## What is live today\n- Three payout methods: bank, UPI and gift card.\n- Encrypted storage for gift codes and payout details.\n- Website, Telegram mini app, two Telegram bots and live chat.\n- A public team directory and a blog.\n\nAwards, certifications and partner statements will be added here only after they are real and can be shown.' },
  leadership: { title: 'Leadership', meta: 'The founder and leadership team of ZOVO Seller.',
    body: '{{SITE}} is founded and run by Tanay Sardar. Meet the leadership team below.' }
};

async function ensure() {
  for (const [slug, d] of Object.entries(DEFAULTS)) await db.query('INSERT INTO company_pages(slug,title,meta_description,body) VALUES ($1,$2,$3,$4) ON CONFLICT (slug) DO NOTHING', [slug, d.title, d.meta, d.body]);
}
/** 2.3: one-time cleanup of the old "Demo label" wording in stored text. */
async function cleanDemoText() {
  await db.query(`UPDATE company_pages SET body=$1 WHERE slug='leadership' AND body LIKE '%Demo label%'`, [DEFAULTS.leadership.body]);
}
async function get(slug) { return (await db.query('SELECT * FROM company_pages WHERE slug=$1', [slug])).rows[0] || null; }
async function list() { return (await db.query('SELECT slug,title,meta_description,published,updated_at FROM company_pages ORDER BY slug')).rows; }
async function save(slug, b) {
  if (!DEFAULTS[slug]) throw new AppError('Unknown page', 404);
  const title = String(b.title || '').trim().slice(0, 120); if (title.length < 3) throw new AppError('Title is required', 400);
  const r = (await db.query('UPDATE company_pages SET title=$2, meta_description=$3, body=$4, published=$5, updated_at=now() WHERE slug=$1 RETURNING *',
    [slug, title, String(b.meta_description || '').trim().slice(0, 170) || null, String(b.body || '').slice(0, 60000), b.published !== false && b.published !== 'false']
  )).rows[0];
  if (!r) throw new AppError('Not found', 404); return r;
}
async function reset(slug) { const d = DEFAULTS[slug]; if (!d) throw new AppError('Unknown page', 404); await db.query('UPDATE company_pages SET title=$2, meta_description=$3, body=$4, updated_at=now() WHERE slug=$1', [slug, d.title, d.meta, d.body]); return true; }
module.exports = { DEFAULTS, ensure, cleanDemoText, get, list, save, reset };
